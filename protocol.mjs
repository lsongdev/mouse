export const rates = [125, 500, 1000, 2000, 4000, 8000];
export const filter = {vendorId: 0x5253, productId: 0x0011, usagePage: 0xff01, usage: 1};

export function matches(device) {
  return device.vendorId === filter.vendorId && device.productId === filter.productId &&
    device.collections.some(c => c.usagePage === filter.usagePage && c.usage === filter.usage &&
      [0x11, 0x12].every(id => c.featureReports.some(r => r.reportId === id)));
}

export function frame(reportId, bytes) {
  const result = new Uint8Array(reportId === 0x12 ? 64 : 20).fill(0xff);
  result.set(bytes.map(byte => byte ^ 0xff));
  return result;
}

export function decode(view) {
  if (view.byteLength !== 65 || view.getUint8(0) !== 0x12 || view.getUint8(1) !== 0x98) {
    throw new Error('收到不同命令的回包');
  }
  const data = new Uint8Array(view.buffer, view.byteOffset + 2, 63).map(byte => byte ^ 0xff);
  const sensor = data[17];
  const words = offset => Array.from({length: 6}, (_, i) => data[offset + i * 2] | data[offset + i * 2 + 1] << 8);
  const x = words(4);
  const y = words(51);
  const buttons = {};
  for (let index = 0; index < 5; index++) {
    const offset = 20 + 4 * index;
    buttons['button' + index] = {type: data[offset] & 15, value: data[offset + 1] << 16 | data[offset + 2] << 8 | data[offset + 3]};
  }
  return {
    ...buttons,
    profile: data[0], active: data[2] & 15, wirelessDpi: data[1] & 15, rate: data[2] >> 4,
    wirelessRate: data[1] >> 4, dpiReserved: data[3],
    count: data[16], x, y, split: y.every(value => value >= 200 && value <= 42000) &&
      y.some((value, i) => value !== x[i]),
    rotation: data[49] < 128 ? data[49] : data[49] - 256,
    lod: sensor & 3, ripple: !!(sensor & 4), snap: !!(sensor & 8), sync: !!(sensor & 16),
    mode: sensor & 128 ? (sensor & 64 ? 2 : 1) : 0, debounce: data[18], sleep: data[19]
  };
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function readFeature(device, reportId, command, parse, parameters = []) {
  const wireCommand = command ^ 0xff;
  let timer;
  let listener;
  const ready = new Promise(resolve => {
    listener = e => {
      if (e.reportId === 0x13 && e.data.byteLength >= 2 &&
          e.data.getUint8(0) === 0x1a && e.data.getUint8(1) === wireCommand) resolve();
    };
    device.addEventListener('inputreport', listener);
    timer = setTimeout(resolve, 150);
  });
  try {
    await device.sendFeatureReport(reportId, frame(reportId, [command, ...parameters]));
    await ready;
    let error;
    for (let i = 0; i < 5; i++) {
      try {
        const view = await device.receiveFeatureReport(reportId);
        if (view.byteLength < 2 || view.getUint8(0) !== reportId || view.getUint8(1) !== wireCommand) {
          throw new Error('收到不同命令的回包');
        }
        return parse(view);
      } catch (e) {
        error = e;
        await delay(35);
      }
    }
    throw error;
  } finally {
    clearTimeout(timer);
    device.removeEventListener('inputreport', listener);
  }
}

export function readSettings(device) {
  return readFeature(device, 0x12, 0x67, view => {
    const settings = decode(view);
    if (settings.count < 1 || settings.count > 6 || settings.active >= settings.count ||
        settings.lod > 2 || settings.rate >= rates.length || settings.profile > 2 ||
        settings.x.some(value => value < 200 || value > 42000)) {
      throw new Error('配置字段超出 A7 Ultra 已知范围');
    }
    const hex = Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength),
      byte => byte.toString(16).padStart(2, '0')).join(' ');
    return {settings, hex};
  });
}

export function readFirmwareVersion(device, {receiver = false} = {}) {
  return readFeature(device, 0x11, 0x04, view => {
    const length = view.byteLength > 2 ? view.getUint8(2) ^ 0xff : 0;
    if (!length || length > view.byteLength - 3) throw new Error('固件版本回包长度无效');
    const bytes = new Uint8Array(view.buffer, view.byteOffset + 3, length);
    const version = String.fromCharCode(...bytes.map(byte => byte ^ 0xff));
    if (!/^V?\d+(\.\d+)+$/i.test(version)) throw new Error('未知的固件版本格式');
    return version;
  }, receiver ? [0xaa] : []);
}

export function readBatteryLevel(device) {
  return readFeature(device, 0x11, 0x06, view => {
    if (view.byteLength < 13 || (view.getUint16(2, true) ^ 0xffff) !== device.vendorId ||
        (view.getUint16(4, true) ^ 0xffff) !== device.productId) {
      throw new Error('设备信息回包的型号标识不匹配');
    }
    const level = view.getUint8(11) ^ 0xff;
    if (level > 100) throw new Error('设备未返回有效电量');
    return level;
  });
}

export function decodeStatusReport(reportId, view) {
  if (reportId !== 0x13 || view.byteLength < 9 || view.getUint8(0) !== 0x1d) return undefined;
  const battery = view.getUint8(4) ^ 0xff;
  const rate = rates[view.getUint8(6) ^ 0xff];
  if (battery > 100) return undefined;
  return {battery, rate};
}

export function isPrimaryClick({type, value}, index) {
  return (index === 0 && type === 0) || (type === 1 && value === 0x010000);
}

export function buildWrites(current, next) {
  const writes = [];
  const changed = key => JSON.stringify(current[key]) !== JSON.stringify(next[key]);
  if (['count', 'active', 'x', 'y', 'split'].some(changed)) {
    const words = values => values.flatMap(value => [value & 255, value >> 8]);
    const wirelessDpi = Math.min(changed('active') ? next.active : current.wirelessDpi, next.count - 1);
    writes.push([0x12, [0x40, next.active, wirelessDpi, current.dpiReserved, ...words(next.x),
      next.count, 0xff, ...words(next.y)], ['count', 'active', 'x', 'y']]);
  }
  if (changed('rate')) writes.push([0x11, [0x41, next.rate, current.wirelessRate], ['rate']]);
  if (changed('debounce')) writes.push([0x11, [0x43, next.debounce], ['debounce']]);
  if (changed('sleep')) writes.push([0x11, [0x0a, Number(next.sleep > 0), next.sleep], ['sleep']]);
  const rotate = Number.isInteger(next.rotation) && Math.abs(next.rotation) <= 30 && changed('rotation');
  if (rotate || ['lod', 'ripple', 'snap', 'sync', 'mode'].some(changed)) {
    const toggle = key => changed(key) ? next[key] ? 1 : 2 : 0;
    writes.push([0x11, [0x42, next.lod, toggle('ripple'), toggle('snap'),
      toggle('sync'), 0, 0, changed('mode') ? next.mode + 1 : 0, Number(rotate), rotate ? next.rotation & 255 : 0],
    ['lod', 'ripple', 'snap', 'sync', 'mode', ...(rotate ? ['rotation'] : [])]]);
  }
  const remaps = [];
  for (let index = 0; index < 5; index++) {
    const key = 'button' + index;
    if (!next[key] || !changed(key)) continue;
    const {type, value} = next[key];
    const report = [0x12, [0x52, index, 0, type, value >>> 16, value >>> 8 & 255, value & 255], [key]];
    // Install a replacement primary click before removing an existing one.
    if (isPrimaryClick(next[key], index)) remaps.unshift(report);
    else remaps.push(report);
  }
  return writes.concat(remaps);
}

export async function writeSettings(device, id, bytes, {profile, expected, keys}) {
  await device.sendFeatureReport(id, frame(id, bytes));
  let latest;
  let error;
  for (let attempt = 0; attempt < 3 && device.opened; attempt++) {
    await delay(attempt === 0 ? 180 : 80);
    try {
      latest = await readSettings(device);
    } catch (cause) {
      error = cause;
      continue;
    }
    if (latest.settings.profile !== profile) return {result: latest, verified: false};
    if (keys.every(key => JSON.stringify(latest.settings[key]) === JSON.stringify(expected[key]))) {
      return {result: latest, verified: true};
    }
  }
  if (latest) return {result: latest, verified: false};
  throw new Error('写入后未能读到有效配置，请重新读取。', {cause: error});
}

export async function switchProfile(device, slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) throw new RangeError('板载配置槽必须是 1 至 3');
  await device.sendFeatureReport(0x11, frame(0x11, [0x58, slot]));
  let error;
  for (let attempt = 0; attempt < 3 && device.opened; attempt++) {
    await delay(180);
    try {
      const result = await readSettings(device);
      if (result.settings.profile === slot) return result;
    } catch (cause) {
      error = cause;
    }
  }
  throw new Error('未能确认板载配置 ' + (slot + 1) + ' 已启用，请重新读取。', {cause: error});
}
