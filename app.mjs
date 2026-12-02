import {mouseImage, receiverImages, receiverFilters, supportsUpdate, compareVersion, updatePair, checkFirmwareVersions} from './firmware.mjs?v=readback-1';
import {MappingEditor} from './mapping.mjs?v=keyboard-action-1';
import {html, render} from 'https://lsong.org/scripts/react/index.js';
import {SettingsPanel, DeviceInformation, Diagnostics} from './settings.mjs?v=profiles-rotation-4';
import {rates, filter, matches, readSettings, readFirmwareVersion, readBatteryLevel, decodeStatusReport, buildWrites, writeSettings, switchProfile, isPrimaryClick} from './protocol.mjs?v=readback-1';

const byId = id => document.getElementById(id);
const manualDisconnectKey = 'mouse.manualDisconnect';
render(html`<${SettingsPanel} />`, byId('settings-panel'));
const form = byId('settings');
const field = name => form.elements.namedItem(name);
const status = byId('status');
const connect = byId('connect');
const apply = byId('apply');
const discard = byId('discard');
const levels = Array.from({length: 6}, (_, i) => i);
const tabs = [...document.querySelectorAll('[data-panel]')];

function selectPanel(id) {
  for (const tab of tabs) {
    const selected = tab.dataset.panel === id;
    tab.classList.toggle('active', selected);
    if (selected) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
    byId(tab.dataset.panel).hidden = !selected;
  }
  const settings = id === 'settings-panel';
  byId('device-info').hidden = !settings;
  byId('diagnostics').hidden = !settings;
}

function renderRoute() {
  const tab = tabs.find(item => item.hash === location.hash);
  const current = tab ?? tabs[0];
  if (!tab) history.replaceState(history.state, '', current.hash);
  selectPanel(current.dataset.panel);
}

window.addEventListener('hashchange', renderRoute);
renderRoute();
form.addEventListener('invalid', event => {
  const panel = event.target.closest('#dpi, #mapping, #settings-panel');
  if (!panel?.hidden) return;
  const tab = tabs.find(item => item.dataset.panel === panel.id);
  if (!tab) return;
  selectPanel(panel.id);
  location.hash = tab.hash;
}, true);

const keys = ['count', 'active', 'rate', 'debounce', 'sleep', 'lod', 'mode'];
const toggles = ['split', 'sync', 'ripple', 'snap'];
let device;
let baseline;
let firmware;
let battery;
let receiver;
let receiverVersion;
let update;
let updateNote;
let officialVersions;
let checkNote;
let checking = false;
let pendingVerification;

let trace;
let busy = false;
let selectedButton = 3;
let buttonDraft = [];
const profileButtons = [...document.querySelectorAll('[data-slot]')];

for (const button of profileButtons) {
  button.addEventListener('click', () => {
    if (button.disabled) return;
    const target = device;
    const slot = Number(button.dataset.slot);
    run(async () => {
      baseline = undefined;
      const result = await switchProfile(target, slot);
      if (device !== target) return;
      show(result);
      status.textContent = '已读取板载配置 ' + (slot + 1) + '。';
    });
  });
}
byId('profile-refresh').addEventListener('click', () => run(refreshDevice));

const modeButtons = [...document.querySelectorAll('[data-mode]')];

for (const button of modeButtons) {
  button.addEventListener('click', () => {
    field('mode').value = button.dataset.mode;
    syncControls();
  });
}

function options(select, values, label) {
  const placeholder = new Option('—', '', true, true);
  placeholder.disabled = true;
  select.replaceChildren(placeholder, ...values.map(value => new Option(label(value), value)));
}

options(field('count'), levels.map(i => i + 1), i => i + ' 档');
options(field('rate'), rates.map((_, i) => i), i => rates[i] + ' Hz');
for (const i of levels) {
  const row = document.createElement('div');
  row.className = 'dpi-level';
  const axis = (name, label) => `<div class="dpi-axis ${name === 'y' ? 'axis-y' : ''}">
    <span>${label}</span>
    <input type="range" class="range" data-dpi="${name}${i}" min="200" max="42000" aria-label="第 ${i + 1} 档 ${label} DPI">
    <input class="input" type="number" name="${name}${i}" aria-label="第 ${i + 1} 档 ${label} DPI 数值" min="200" max="42000" required>
  </div>`;
  row.innerHTML = `<label class="stage-choice"><input type="radio" name="stage" value="${i}"> 档 ${i + 1}</label>
    <div>${axis('x', 'X 轴')}${axis('y', 'Y 轴')}</div>`;
  byId('levels').append(row);
}

function readForm() {
  const next = Object.fromEntries(keys.map(key => [key, Number(field(key).value)]));
  next.rotation = Math.abs(baseline.rotation) <= 30 ? Number(field('rotation').value) : baseline.rotation;
  for (const key of toggles) next[key] = field(key).checked;
  next.x = levels.map(i => i < next.count ? field('x' + i).valueAsNumber : baseline.x[i]);
  const dpiChanged = next.split !== baseline.split || next.x.some((value, i) => value !== baseline.x[i]);
  next.y = next.split ? levels.map(i => i < next.count ? field('y' + i).valueAsNumber : baseline.y[i]) : dpiChanged ? next.x.map((value, i) => i < next.count ? value : baseline.y[i]) : baseline.y;
  for (const [index, binding] of buttonDraft.entries()) next['button' + index] = binding;
  return next;
}

function renderBattery() {
  byId('battery').hidden = battery === undefined;
  byId('battery').textContent = battery === undefined ? '' : '电量 ' + battery + '%';
}

function handleMouseReport(event) {
  if (event.currentTarget !== device) return;
  const state = decodeStatusReport(event.reportId, event.data);
  if (!state) return;
  battery = state.battery;
  renderBattery();
}

function syncControls() {
  const enabled = !!(device?.opened && baseline && !busy);
  byId('controls').disabled = !enabled;
  const connected = !!device?.opened;
  connect.disabled = busy || !navigator.hid;
  connect.textContent = connected ? '断开连接' : '连接鼠标';
  byId('device-card').hidden = !connected;
  renderBattery();
  document.body.toggleAttribute('data-connected', connected);
  const split = field('split').checked;
  byId('dpi-empty').hidden = !!baseline;
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(!!baseline && button.dataset.mode === field('mode').value));
  for (const cell of document.querySelectorAll('.axis-y')) cell.hidden = !split;
  for (const i of levels) {
    const row = byId('levels').children[i];
    const inactive = !!baseline && i >= Number(field('count').value);
    const active = !!baseline && i === Number(field('active').value);
    row.hidden = !baseline || inactive;
    row.toggleAttribute('data-active', active);
    row.querySelector('[name="stage"]').checked = active;
    row.querySelector('[name="stage"]').disabled = inactive;
    field('x' + i).disabled = inactive;
    field('y' + i).disabled = inactive || !split;
    row.querySelector('.dpi-axis span').textContent = split ? 'X 轴' : 'DPI';
    for (const slider of row.querySelectorAll('[data-dpi]')) {
      const input = field(slider.dataset.dpi);
      slider.disabled = input.disabled;
      if (input.validity.valid && input.value) slider.value = input.value;
    }
  }
  const dirty = !!baseline && buildWrites(baseline, readForm()).length > 0;
  const rotationAvailable = !!baseline && Math.abs(baseline.rotation) <= 30;
  field('rotation').disabled = !rotationAvailable;
  const angle = Number(field('rotation').value);
  byId('rotation-value').textContent = rotationAvailable ? (angle > 0 ? '+' : '') + angle + '°' : '—';
  byId('rotation-reset').disabled = !rotationAvailable || angle === 0;
  byId('profile-refresh').hidden = !!baseline || busy;
  for (const button of profileButtons) {
    const selected = baseline?.profile === Number(button.dataset.slot);
    button.setAttribute('aria-pressed', String(selected));
    button.disabled = !enabled || dirty || selected;
  }
  render(html`<${MappingEditor} enabled=${enabled} bindings=${baseline ? buttonDraft : []} selected=${selectedButton}
    onSelect=${index => { selectedButton = index; syncControls(); }}
    onAssign=${binding => {
      if (!enabled) return;
      const next = buttonDraft.map((current, index) => index === selectedButton ? binding : current);
      if (!next.some(isPrimaryClick)) {
        status.textContent = '请保留至少一个执行左键单击的按键。';
        return;
      }
      buttonDraft = next;
      syncControls();
    }} />`, byId('mapping-editor'));
  const receiverImage = receiverImages.get(receiver?.productId);
  const differences = [compareVersion(firmware, mouseImage.version),
    receiverImage && compareVersion(receiverVersion, receiverImage.version)];
  const canUpdate = !!(connected && receiver?.opened && supportsUpdate(device) && receiverImage &&
    !!baseline && !busy && !dirty && !pendingVerification && differences.every(result => result <= 0) && differences.some(result => result < 0));
  const firmwareNote = updateNote ?? (dirty ? '请先保存或撤销当前的配置修改。' :
    differences.some(result => result > 0) ? '已连接的组件版本高于此升级包，无法使用此包。' :
    differences.every(result => result === 0) ? '鼠标和接收器已是此升级包的版本。' : undefined);
  const officialReceiver = officialVersions?.receivers.get(receiver?.productId);
  const checks = officialVersions ? [
    compareVersion(firmware, officialVersions.mouse),
    officialReceiver && compareVersion(receiverVersion, officialReceiver)
  ] : [];
  const newerOfficial = officialVersions && (compareVersion(officialVersions.mouse, mouseImage.version) > 0 ||
    (receiverImage && compareVersion(officialReceiver, receiverImage.version) > 0));
  const officialStatus = checks.some(result => result < 0) ? '已连接的组件有可用更新。' :
    checks.length > 0 && checks.every(result => result !== undefined) ? '已连接的组件无需更新。' : checkNote;
  render(html`<${DeviceInformation} firmware=${firmware} receiverImage=${receiverImage}
    receiverVersion=${receiverVersion} mouseTarget=${mouseImage.version}
    busy=${busy} canUpdate=${canUpdate} progress=${update?.progress} note=${firmwareNote}
    officialVersions=${officialVersions} officialReceiver=${officialReceiver}
    checkNote=${newerOfficial ? '官方版本高于页面已校验的升级包。' : officialStatus}
    checking=${checking} onCheck=${checkUpdates} onReceiver=${selectReceiver} onUpdate=${startUpdate} />`, byId('device-info'));
  render(html`<${Diagnostics} connected=${connected} busy=${busy} dirty=${dirty} trace=${trace}
    onRefresh=${() => run(refreshDevice)} />`, byId('diagnostics'));
  apply.disabled = !enabled || !dirty;
  discard.hidden = !dirty;
  discard.disabled = !enabled;
  document.body.toggleAttribute('data-dirty', dirty);
  byId('changes').textContent = busy ? '正在与鼠标通信…' : dirty ? '保存或撤销修改后可切换板载配置' :
    baseline ? '已与鼠标同步' : '等待读取配置';
}

function show(result) {
  const settings = result.settings;
  baseline = settings;
  field('rotation').value = Math.abs(settings.rotation) <= 30 ? settings.rotation : 0;
  buttonDraft = Array.from({length: 5}, (_, index) => settings['button' + index]);
  for (const key of keys) field(key).value = settings[key];
  for (const key of toggles) field(key).checked = settings[key];
  for (const i of levels) {
    field('x' + i).value = settings.x[i];
    field('y' + i).value = settings.y[i] >= 200 && settings.y[i] <= 42000 ? settings.y[i] : settings.x[i];
  }
  trace = result.hex;
}

async function run(action) {
  if (busy) return;
  busy = true;
  syncControls();
  try {
    await action();
  } catch (error) {
    status.textContent = error.message || String(error);
  } finally {
    busy = false;
    syncControls();
  }
}

async function refreshDevice() {
  const target = device;
  baseline = undefined;
  const result = await readSettings(target);
  if (device !== target) return;
  show(result);
  status.textContent = '';
  try {
    const version = await readFirmwareVersion(target);
    if (device === target) firmware = version;
    verifyInstalledVersions();
  } catch {
    if (device === target) firmware = '暂时无法读取';
  }
  if (device !== target) return;
  try {
    const level = await readBatteryLevel(target);
    if (device === target) battery = level;
  } catch {
    // Keep the last valid battery reading until the device disconnects.
  }
}

async function checkUpdates() {
  if (checking || busy) return;
  checking = true;
  officialVersions = undefined;
  checkNote = '正在检查官方固件清单…';
  syncControls();
  try {
    officialVersions = await checkFirmwareVersions();
    checkNote = '已读取官方最新版本。';
  } catch (error) {
    checkNote = '检查更新失败：' + error.message;
  } finally {
    checking = false;
    syncControls();
  }
}

async function selectReceiver() {
  run(async () => {
    const selected = await navigator.hid.requestDevice({filters: receiverFilters});
    if (!selected.length) return;
    const target = selected.find(candidate => candidate.vendorId === 0x5253 &&
      receiverImages.has(candidate.productId) && candidate.productName === 'MCHOSE A7 Ultra' && supportsUpdate(candidate));
    if (!target) throw new Error('未找到匹配的 A7 Ultra 1K 或 8K 接收器。');
    if (receiver && receiver !== target && receiver.opened) await receiver.close();
    if (!target.opened) await target.open();
    receiver = target;
    receiverVersion = undefined;
    const version = await readFirmwareVersion(target, {receiver: true});
    if (receiver === target) receiverVersion = version;
    verifyInstalledVersions();
  });
}

function verifyInstalledVersions() {
  if (!pendingVerification || !device?.opened || !receiver?.opened ||
      pendingVerification.receiverId !== receiver.productId) return;
  const mouseVersionMatches = compareVersion(firmware, mouseImage.version) === 0;
  const receiverVersionMatches = compareVersion(receiverVersion, receiverImages.get(receiver.productId).version) === 0;
  if (mouseVersionMatches && receiverVersionMatches) {
    updateNote = '已读回鼠标和接收器的目标版本，升级确认完成。';
    pendingVerification = undefined;
  }
}

async function startUpdate() {
  if (busy || !device?.opened || !receiver?.opened || !baseline || pendingVerification ||
      buildWrites(baseline, readForm()).length) return;
  const image = receiverImages.get(receiver.productId);
  const differences = [compareVersion(firmware, mouseImage.version), compareVersion(receiverVersion, image.version)];
  if (!differences.every(result => result <= 0) || !differences.some(result => result < 0)) return;
  if (!window.confirm('更新鼠标至 V' + mouseImage.version + '、' + image.name + '至 V' + image.version +
    '？请在升级期间保持两个设备连接，并让此页面保持打开。')) return;
  const mouse = device;
  const dongle = receiver;
  run(async () => {
    const controller = new AbortController();
    update = {controller, progress: [0, 0], targets: [dongle, mouse]};
    updateNote = '正在下载并校验两个组件的固件…';
    const preventUnload = event => event.preventDefault();
    window.addEventListener('beforeunload', preventUnload);
    syncControls();
    try {
      await updatePair(mouse, dongle, {
        signal: controller.signal,
        onStage() { update.writing = true; updateNote = '正在写入固件，请保持设备连接。'; syncControls(); },
        onProgress(index, percent) { update.progress[index] = percent; syncControls(); }
      });
      pendingVerification = {receiverId: dongle.productId};
      firmware = undefined;
      receiverVersion = undefined;
      baseline = undefined;
      updateNote = '两个组件已确认接收固件。设备重启后，请重新读取鼠标和接收器版本。';
    } catch (error) {
      if (update.writing) {
        firmware = undefined;
        receiverVersion = undefined;
        baseline = undefined;
      }
      updateNote = '升级未完成。' + error.message;
      throw error;
    } finally {
      update = undefined;
      window.removeEventListener('beforeunload', preventUnload);
    }
  });
}

function clearDevice() {
  device?.removeEventListener('inputreport', handleMouseReport);
  device = undefined;
  baseline = undefined;
  for (const key of keys) field(key).value = '';
  for (const key of toggles) field(key).checked = false;
  firmware = undefined;
  battery = undefined;
  trace = undefined;
  status.textContent = '鼠标已断开。';
}

connect.addEventListener('click', () => run(async () => {
  if (device?.opened) {
    await device.close();
    sessionStorage.setItem(manualDisconnectKey, '1');
    clearDevice();
    return;
  }
  const selected = await navigator.hid.requestDevice({filters: [filter]});
  if (!selected.length) {
    status.textContent = '未选择鼠标。';
    return;
  }
  const target = selected.find(matches);
  if (!target) throw new Error('未找到 A7 Ultra 的有线配置接口。');
  await openMouse(target);
  sessionStorage.removeItem(manualDisconnectKey);
  await refreshDevice();
}));

async function openMouse(target) {
  if (!target.opened) await target.open();
  device = target;
  target.addEventListener('inputreport', handleMouseReport);
}

async function restoreMouseConnection() {
  if (sessionStorage.getItem(manualDisconnectKey)) return;
  const authorized = (await navigator.hid.getDevices()).filter(matches);
  if (authorized.length !== 1) return;
  await openMouse(authorized[0]);
  await refreshDevice();
}

form.addEventListener('input', event => {
  if (event.target === field('count')) {
    const previous = Number(field('active').value);
    const count = Number(field('count').value);
    field('active').value = Math.min(previous, count - 1);
  }
  if (event.target.dataset.dpi) field(event.target.dataset.dpi).value = event.target.value;
  if (event.target.name === 'stage') field('active').value = event.target.value;
  if (event.target === field('split') && field('split').checked && !baseline.split) {
    for (const i of levels) field('y' + i).value = field('x' + i).value;
  }
  syncControls();
});

byId('rotation-reset').addEventListener('click', () => {
  field('rotation').value = 0;
  syncControls();
});

discard.addEventListener('click', () => {
  show({settings: baseline, hex: trace});
  syncControls();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (apply.disabled || !form.reportValidity()) return;
  const target = device;
  const expected = readForm();
  const previous = baseline;
  run(async () => {
    const initial = await readSettings(target);
    if (device !== target) return;
    if (JSON.stringify(initial.settings) !== JSON.stringify(previous)) {
      show(initial);
      status.textContent = '鼠标配置已在其他位置发生变化，页面已重新读取。请重新编辑后再应用。';
      return;
    }
    baseline = undefined;
    let result = initial;
    for (const [id, bytes, keys] of buildWrites(previous, expected)) {
      if (device !== target) throw new Error('写入期间鼠标已断开。');
      const checked = await writeSettings(target, id, bytes, {profile: previous.profile, expected, keys});
      if (device !== target) return;
      result = checked.result;
      if (!checked.verified) {
        show(result);
        throw new Error('回读值与请求不一致，已停止后续写入。页面显示鼠标当前配置。');
      }
    }
    show(result);
    status.textContent = '设置已写入鼠标，回读核对通过。';
  });
});

navigator.hid?.addEventListener('disconnect', event => {
  const index = update?.targets.indexOf(event.device) ?? -1;
  if (index >= 0 && update.progress[index] < 100) update.controller.abort(new Error('升级期间设备断开'));
  if (event.device === receiver) {
    receiver = undefined;
    receiverVersion = undefined;
  } else if (event.device === device) clearDevice();
  else return;
  syncControls();
});

syncControls();
if (navigator.hid) run(restoreMouseConnection);
else status.textContent = '请在桌面版 Chrome 或 Edge 中，通过 HTTPS 或 localhost 打开此页面。';
