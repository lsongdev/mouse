import {MappingEditor, isPrimaryClick} from './mapping.mjs';
import {html, render} from 'https://lsong.org/scripts/react/index.js';
import {SettingsPanel, DeviceInformation, Diagnostics} from './settings.mjs';
import {rates, filter, matches, readSettings, readFirmwareVersion, buildWrites, writeSettings} from './protocol.mjs';

const byId = id => document.getElementById(id);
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
    tab.setAttribute('aria-selected', String(selected));
    byId(tab.dataset.panel).hidden = !selected;
  }
  const settings = id === 'settings-panel';
  byId('device-info').hidden = !settings;
  byId('diagnostics').hidden = !settings;
}

for (const tab of tabs) {
  tab.addEventListener('click', () => selectPanel(tab.dataset.panel));
}
form.addEventListener('invalid', event => {
  const panel = event.target.closest('#dpi, #mapping, #performance, #settings-panel');
  if (panel?.hidden) selectPanel(panel.id);
}, true);

const keys = ['count', 'active', 'rate', 'debounce', 'sleep', 'lod', 'mode'];
const toggles = ['split', 'sync', 'ripple', 'snap'];
let device;
let baseline;
let firmware;
let trace;
let busy = false;
let selectedButton = 3;
let buttonDraft = [];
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
  for (const key of toggles) next[key] = field(key).checked;
  next.x = levels.map(i => i < next.count ? field('x' + i).valueAsNumber : baseline.x[i]);
  const dpiChanged = next.split !== baseline.split || next.x.some((value, i) => value !== baseline.x[i]);
  next.y = next.split ? levels.map(i => i < next.count ? field('y' + i).valueAsNumber : baseline.y[i]) : dpiChanged ? next.x.map((value, i) => i < next.count ? value : baseline.y[i]) : baseline.y;
  for (const [index, binding] of buttonDraft.entries()) next['button' + index] = binding;
  return next;
}

function syncControls() {
  const enabled = !!(device?.opened && baseline && !busy);
  byId('controls').disabled = !enabled;
  const connected = !!device?.opened;
  connect.disabled = busy || !navigator.hid;
  connect.textContent = connected ? '断开连接' : '连接鼠标';
  byId('connection-state').hidden = !connected;
  byId('connection-state').textContent = 'USB 已连接';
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
  render(html`<${DeviceInformation} firmware=${firmware} />`, byId('device-info'));
  render(html`<${Diagnostics} connected=${connected} busy=${busy} dirty=${dirty} trace=${trace}
    onRefresh=${() => run(refreshDevice)} />`, byId('diagnostics'));
  apply.disabled = !enabled || !dirty;
  discard.hidden = !dirty;
  discard.disabled = !enabled;
  document.body.toggleAttribute('data-dirty', dirty);
  byId('changes').textContent = busy ? '正在与鼠标通信…' : dirty ? '有未应用的修改' :
    baseline ? '已与鼠标同步' : '连接后可编辑配置';
}

function show(result) {
  const settings = result.settings;
  if (settings.count < 1 || settings.count > 6 || settings.active >= settings.count ||
      settings.lod > 2 || settings.rate >= rates.length || settings.profile > 2 ||
      settings.x.some(value => value < 200 || value > 42000)) {
    throw new Error('配置字段超出 A7 Ultra 已知范围');
  }
  baseline = settings;
  buttonDraft = Array.from({length: 5}, (_, index) => settings['button' + index]);
  for (const key of keys) field(key).value = settings[key];
  for (const key of toggles) field(key).checked = settings[key];
  for (const i of levels) {
    field('x' + i).value = settings.x[i];
    field('y' + i).value = settings.y[i] >= 200 && settings.y[i] <= 42000 ? settings.y[i] : settings.x[i];
  }
  byId('profile').textContent = '板载配置 ' + (settings.profile + 1);
  byId('profile').hidden = false;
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
  status.textContent = '已读取 MCHOSE A7 Ultra 有线配置。';
  try {
    const version = await readFirmwareVersion(target);
    if (device === target) firmware = version;
  } catch {
    if (device === target) firmware = '暂时无法读取';
  }
}

function clearDevice() {
  device = undefined;
  baseline = undefined;
  byId('profile').hidden = true;
  for (const key of keys) field(key).value = '';
  for (const key of toggles) field(key).checked = false;
  firmware = undefined;
  trace = undefined;
  status.textContent = '鼠标已断开。';
}

connect.addEventListener('click', () => run(async () => {
  if (device?.opened) {
    await device.close();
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
  await target.open();
  device = target;
  await refreshDevice();
}));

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
    if (JSON.stringify(initial.settings) !== JSON.stringify(previous)) {
      show(initial);
      status.textContent = '鼠标配置已在其他位置发生变化，页面已重新读取。请重新编辑后再应用。';
      return;
    }
    baseline = undefined;
    let result = initial;
    for (const [id, bytes, keys] of buildWrites(previous, expected)) {
      if (device !== target) throw new Error('写入期间鼠标已断开。');
      result = await writeSettings(target, id, bytes);
      const mismatch = keys.some(key => JSON.stringify(result.settings[key]) !== JSON.stringify(expected[key]));
      if (mismatch || result.settings.profile !== previous.profile) {
        show(result);
        throw new Error('回读值与请求不一致，已停止后续写入。页面显示鼠标当前配置。');
      }
    }
    show(result);
    status.textContent = '设置已写入鼠标，回读核对通过。';
  });
});

navigator.hid?.addEventListener('disconnect', event => {
  if (event.device !== device) return;
  clearDevice();
  syncControls();
});

if (!navigator.hid) status.textContent = '请在桌面版 Chrome 或 Edge 中，通过 HTTPS 或 localhost 打开此页面。';
syncControls();
