// A7 Ultra images selected by the official M HUB update manifest.
const cdn = 'https://cdn.mchose.com.cn/configCenter/public/newBin/';
export const mouseImage = {
  name: 'A7 Ultra 本体', version: '5.0.7.4', file: 'A7Ultra_v5.0.7.4', length: 344736,
  offer: '7bf0076339582ac595284acc914ac9b5be4e155d6ca1b68db6408f50aa2a0167',
  payload: '1d269800dd5653c0a8c3e7dd751958a4673e21bff95aab747eb466a21365c84c'
};

export const receiverImages = new Map([
  [0x1021, {
    name: '1K 接收器', version: '5.5.6.0', file: '1k_v1_dongle_v5.5.6.0', length: 223155,
    offer: 'a4fb7399e00a9a90a3df4492087a4a675c80743cb1fbc17a016daaca2289b6e5',
    payload: 'a45e6fa51cf651b5740fd76eeb2d84e7e712d8c580facb1bce8a20a3df0283d2'
  }],
  [0x1020, {
    name: '8K 接收器', version: '5.7.6.0', file: '8k_v1_dongle_v5.7.6.0', length: 223155,
    offer: 'cf834a2816ca9b8e60c1cd2bfd6d52a1027d915d2061cfae520ac09a38b18c13',
    payload: 'bf7016da8f3644f69ddc6d6b0b0ca7c4d783bc47a8b0b32da1ab41c8ad56e517'
  }]
]);

export const receiverFilters = [...receiverImages.keys()].map(productId => ({
  vendorId: 0x5253, productId, usagePage: 0xff0b
}));

export function supportsUpdate(device) {
  return !!device?.collections.some(collection => collection.usagePage === 0xff0b &&
    collection.outputReports.some(report => report.reportId === 0x2d) &&
    collection.featureReports.some(report => report.reportId === 0x2a) &&
    [0x2c, 0x2d].every(id => collection.inputReports.some(report => report.reportId === id)));
}

export function compareVersion(current, target) {
  if (!/^v?\d+(\.\d+){3}$/i.test(current ?? '')) return undefined;
  const actual = current.replace(/^v/i, '').split('.').map(Number);
  const expected = target.split('.').map(Number);
  return Math.sign(actual.reduce((result, part, i) => result || part - expected[i], 0));
}

async function download(image, kind, length, signal) {
  const response = await fetch(cdn + image.file + '.' + kind + '.bin', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]), credentials: 'omit'
  });
  if (!response.ok) throw new Error(image.name + '固件下载失败（HTTP ' + response.status + '）');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (bytes.length !== length || hash !== image[kind]) throw new Error(image.name + '固件校验失败');
  return bytes;
}

export function validatePayloadRecords(payload) {
  if (!payload.length || payload.length % 57) throw new Error('固件记录长度不完整');
  const records = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  for (let offset = 0, address = 0; offset < payload.length; offset += 57, address += 52) {
    if (records.getUint32(offset, true) !== address || records.getUint8(offset + 4) !== 52) {
      throw new Error('固件记录的偏移或长度无效');
    }
  }
}

export function makePacket(payload, index) {
  const offset = index * 57;
  const record = payload.subarray(offset, offset + 57);
  if (record.length !== 57) throw new Error('固件记录长度不完整');
  const flags = index === 0 ? 0x80 : offset + 57 === payload.length ? 0x40 : 0;
  return Uint8Array.of(flags, record[4], index & 0xff, index >>> 8,
    ...record.subarray(0, 4), ...record.subarray(5));
}

function exchange(device, {id, send, signal}) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let received;
    let sent = false;
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      device.removeEventListener('inputreport', onReport);
    };
    const fail = error => { cleanup(); reject(error); };
    const settle = () => {
      if (sent && received) {
        cleanup();
        resolve(received);
      }
    };
    const onAbort = () => fail(signal.reason);
    const onReport = event => {
      if (event.reportId === id && !received) {
        received = event.data;
        settle();
      }
    };
    const timer = setTimeout(() => fail(new Error('等待升级确认超时')), 5000);
    signal.addEventListener('abort', onAbort, {once: true});
    device.addEventListener('inputreport', onReport);
    Promise.resolve().then(() => {
      signal.throwIfAborted();
      return send();
    }).then(() => { sent = true; settle(); }, fail);
  });
}

async function transfer(device, image, offer, payload, signal, onProgress) {
  try {
    let accepted = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const reply = await exchange(device, {id: 0x2d, signal, send: () => device.sendReport(0x2d, offer)});
      if (reply.byteLength < 13) throw new Error('升级握手回包不完整');
      if (reply.getUint8(12) === 1) { accepted = true; break; }
    }
    if (!accepted) throw new Error('设备未接受升级请求');
    const count = payload.length / 57;
    let lastPercent = -1;
    for (let index = 0; index < count; index++) {
      if (image === mouseImage && index > 0 && index <= 2000) {
        await new Promise(resolve => setTimeout(resolve, 1));
      }
      const packet = makePacket(payload, index);
      const reply = await exchange(device, {id: 0x2c, signal, send: () => device.sendFeatureReport(0x2a, packet)});
      if (reply.byteLength < 5 || reply.getUint8(4) !== 0) throw new Error('设备拒绝了第 ' + (index + 1) + ' 个数据包');
      const percent = Math.floor((index + 1) * 100 / count);
      if (percent !== lastPercent) { onProgress(percent); lastPercent = percent; }
    }
  } catch (error) {
    throw new Error(image.name + '：' + error.message, {cause: error});
  }
}

export async function updatePair(mouse, receiver, {signal, onProgress, onStage}) {
  const receiverImage = receiverImages.get(receiver?.productId);
  if (mouse?.vendorId !== 0x5253 || mouse.productId !== 0x0011 || !receiverImage ||
      receiver.vendorId !== 0x5253 || mouse.productName !== receiver.productName ||
      !mouse.opened || !receiver.opened || !supportsUpdate(mouse) || !supportsUpdate(receiver)) {
    throw new Error('请连接型号匹配的 A7 Ultra 本体和接收器');
  }
  const abort = new AbortController();
  const transferSignal = AbortSignal.any([signal, abort.signal]);
  const targets = [[receiver, receiverImage], [mouse, mouseImage]];
  const jobs = await Promise.all(targets.map(async ([device, image]) => {
    const [offer, payload] = await Promise.all([
      download(image, 'offer', 16, transferSignal), download(image, 'payload', image.length, transferSignal)
    ]);
    validatePayloadRecords(payload);
    return {device, image, offer, payload};
  })).catch(error => { abort.abort(error); throw error; });
  transferSignal.throwIfAborted();
  onStage();
  const tasks = jobs.map(({device, image, offer, payload}, index) =>
    transfer(device, image, offer, payload, transferSignal, percent => onProgress(index, percent))
      .catch(error => { abort.abort(error); throw error; }));
  const results = await Promise.allSettled(tasks);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
}

const manifestUrl = 'https://cdn.mchose.com.cn/configCenter/custom/mouseConfig.json';

async function unpackManifest(manifest) {
  const encoded = manifest?.__compressBase64__;
  if (!encoded) return manifest;
  if (typeof encoded !== 'string' || encoded.length > 128000) throw new Error('固件清单格式无效');
  const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
  const header = new DataView(bytes.buffer);
  if (bytes.length < 30 || header.getUint32(0, true) !== 0x04034b50 ||
      header.getUint16(6, true) & 9 || header.getUint16(8, true) !== 8) {
    throw new Error('固件清单压缩格式不受支持');
  }
  const nameLength = header.getUint16(26, true);
  const start = 30 + nameLength + header.getUint16(28, true);
  const compressed = header.getUint32(18, true);
  const length = header.getUint32(22, true);
  if (start + compressed > bytes.length || length > 128000 ||
      new TextDecoder().decode(bytes.subarray(30, 30 + nameLength)) !== 'data.json') {
    throw new Error('固件清单内容无效');
  }
  const stream = new Blob([bytes.subarray(start, start + compressed)]).stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const result = new Uint8Array(length);
  let offset = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (offset + value.length > length) throw new Error('固件清单解压长度无效');
      result.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel();
  }
  if (offset !== length) throw new Error('固件清单解压长度无效');
  return JSON.parse(new TextDecoder().decode(result));
}

export async function checkFirmwareVersions() {
  const response = await fetch(manifestUrl, {
    cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('官方清单返回 HTTP ' + response.status);
  const manifest = await unpackManifest(await response.json());
  const version = key => {
    const entry = manifest?.[key];
    const value = typeof entry === 'string' ? entry : entry?.lastVersion;
    const match = typeof value === 'string' && value.match(/(?:^|[_v])([0-9]+(?:\.[0-9]+){3})$/i);
    if (!match) throw new Error('官方清单缺少可识别的版本：' + key);
    return match[1];
  };
  return {
    mouse: version('MCHOSE A7 Ultra'),
    receivers: new Map([...receiverImages.keys()].map(id => [id, version(id)]))
  };
}
