import {html, render} from 'https://lsong.org/scripts/react/index.js';
import {SettingsPanel, DeviceInformation} from './settings.mjs';
import {rates, filter, matches, readSettings, readFirmwareVersion, buildWrites, writeSettings} from './protocol.mjs';

const byId = id => document.getElementById(id);
render(html`<${SettingsPanel} />`, byId('settings-panel'));
const form = byId('settings');
const field = name => form.elements.namedItem(name);
const status = byId('status');
const connect = byId('connect');
const apply = byId('apply');
const levels = Array.from({length: 6}, (_, i) => i);
const tabs = [...document.querySelectorAll('[data-panel]')];

function selectPanel(id) {
  for (const tab of tabs) {
    const selected = tab.dataset.panel === id;
    tab.setAttribute('aria-pressed', String(selected));
    byId(tab.dataset.panel).hidden = !selected;
  }
  byId('device-info').hidden = id !== 'settings-panel';
}

for (const tab of tabs) {
  tab.addEventListener('click', () => selectPanel(tab.dataset.panel));
}
form.addEventListener('invalid', event => {
  const panel = event.target.closest('#dpi, #performance, #settings-panel');
  if (panel?.hidden) selectPanel(panel.id);
}, true);

const keys = ['count', 'active', 'rate', 'debounce', 'sleep', 'lod', 'mode'];
const toggles = ['split', 'sync', 'ripple', 'snap'];
let device;
let baseline;
let firmware;
let trace;
let busy = false;

function options(select, values, label) {
  select.replaceChildren(...values.map(value => new Option(label(value), value)));
}

options(field('count'), levels.map(i => i + 1), i => i + ' 档');
options(field('rate'), rates.map((_, i) => i), i => rates[i] + ' Hz');
for (const i of levels) {
  const row = document.createElement('div');
  row.className = 'level';
  row.innerHTML = `<span>档 ${i + 1}</span><label>X 轴<input class="input" type="number" name="x${i}" min="200" max="42000" required></label><label>Y 轴<input class="input" type="number" name="y${i}" min="200" max="42000" required></label>`;
  byId('levels').append(row);
}

function readForm() {
  const next = Object.fromEntries(keys.map(key => [key, field(key).valueAsNumber ?? Number(field(key).value)]));
  for (const key of toggles) next[key] = field(key).checked;
  next.x = levels.map(i => field('x' + i).valueAsNumber);
  const dpiChanged = next.split !== baseline.split || next.x.some((value, i) => value !== baseline.x[i]);
  next.y = next.split ? levels.map(i => field('y' + i).valueAsNumber) : dpiChanged ? next.x.slice() : baseline.y;
  return next;
}

function syncControls() {
  const enabled = !!(device?.opened && baseline && !busy);
  byId('controls').disabled = !enabled;
  render(html`<${DeviceInformation} connected=${!!device?.opened} firmware=${firmware} trace=${trace}
    busy=${busy} onRefresh=${() => run(refreshDevice)} />`, byId('device-info'));
  connect.disabled = busy || !navigator.hid;
  connect.textContent = device?.opened ? '断开连接' : '连接鼠标';
  document.body.toggleAttribute('data-connected', !!device?.opened);
  for (const i of levels) {
    byId('levels').children[i].toggleAttribute('data-inactive', i >= Number(field('count').value));
    byId('levels').children[i].toggleAttribute('data-active', !!baseline && i === Number(field('active').value));
    field('y' + i).disabled = !field('split').checked;
  }
  const dirty = enabled && buildWrites(baseline, readForm()).length > 0;
  apply.disabled = !dirty;
  byId('changes').textContent = busy ? '正在与鼠标通信…' : dirty ? '有未应用的修改' :
    baseline ? '与最近一次读取的配置一致' : '连接后读取设备设置';
}

function show(result) {
  const settings = result.settings;
  if (settings.count < 1 || settings.count > 6 || settings.active >= settings.count ||
      settings.lod > 2 || settings.rate >= rates.length || settings.profile > 2 ||
      settings.x.some(value => value < 200 || value > 42000)) {
    throw new Error('配置字段超出 A7 Ultra 已知范围');
  }
  baseline = settings;
  options(field('active'), levels.slice(0, settings.count), i => '档 ' + (i + 1));
  for (const key of keys) field(key).value = settings[key];
  for (const key of toggles) field(key).checked = settings[key];
  for (const i of levels) {
    field('x' + i).value = settings.x[i];
    field('y' + i).value = settings.y[i] >= 200 && settings.y[i] <= 42000 ? settings.y[i] : settings.x[i];
  }
  byId('profile').textContent = '档案 ' + (settings.profile + 1);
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
  byId('profile').textContent = '—';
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
    options(field('active'), levels.slice(0, count), i => '档 ' + (i + 1));
    field('active').value = Math.min(previous, count - 1);
  }
  if (event.target === field('split') && field('split').checked && !baseline.split) {
    for (const i of levels) field('y' + i).value = field('x' + i).value;
  }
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
