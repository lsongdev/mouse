import {html, useState} from 'https://lsong.org/scripts/react/index.js';
import {modifiers, hexUsage, shortcutForEvent, parseUsage, keyboardBinding, keyboardBindingName} from './keyboard-action.mjs';

const buttons = ['左键', '滚轮按下', '右键', '前进侧键', '后退侧键'];
const mouse = ['左键单击', '右键单击', '中键单击', '后退', '前进'];
const groups = [
  ['鼠标', [1, 2, 4, 8, 16].map((value, i) => [mouse[i], 1, value << 16])],
  ['DPI', [['切换 DPI', 5, 0x010000], ['提高 DPI', 5, 0x020000], ['降低 DPI', 5, 0x030000]]],
  ['媒体', [['音量加', 3, 0xe90000], ['音量减', 3, 0xea0000], ['静音', 3, 0xe20000]]],
  ['其他', [['恢复默认', 0, 0], ['禁用按键', 9, 0xffffff]]]
];

function bindingName(binding, index) {
  if (!binding) return '—';
  if (binding.type === 2) return keyboardBindingName(binding.value);
  if (binding.type === 0) return '默认 · ' + buttons[index];
  const action = groups.flatMap(([, actions]) => actions)
    .find(([, type, value]) => type === binding.type && value === binding.value);
  if (action) return action[0];
  if (binding.type === 4) return '设备上的宏';
  return '设备上的自定义动作';
}

function KeyboardAction({binding, enabled, onAssign}) {
  const existing = binding?.type === 2 && !(binding.value & 255) && (binding.value >>> 16) <= 15;
  const [raw, setRaw] = useState(existing ? hexUsage((binding.value >> 8) & 255) : '');
  const [mask, setMask] = useState(existing ? binding.value >>> 16 : 0);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState('');
  const usage = parseUsage(raw);

  function capture(event) {
    if (!recording || !enabled || event.isComposing || event.repeat) return;
    if (event.code === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) return;
    const shortcut = shortcutForEvent(event);
    event.preventDefault();
    event.stopPropagation();
    if (!shortcut) {
      setMessage('这个键无法录入，可手填 HID 键码。');
      return;
    }
    const modifierOnly = shortcut.usage >= 0xe0 && shortcut.usage <= 0xe7;
    if (modifierOnly && event.type === 'keydown') return;
    if (!modifierOnly && event.type !== 'keydown') return;
    setRaw(hexUsage(shortcut.usage));
    setMask(modifierOnly ? 0 : shortcut.mask);
    setMessage('');
    setRecording(false);
  }

  return html`
    <section class="action-group keyboard-action" aria-labelledby="keyboard-action-title">
      <h4 id="keyboard-action-title">键盘</h4>
      <button class="button" type="button" disabled=${!enabled} aria-pressed=${recording}
        onClick=${() => { setMessage(''); setRecording(!recording); }}
        onKeyDown=${capture} onKeyUp=${capture} onBlur=${() => setRecording(false)}>
        ${recording ? '请按键…' : '录入按键'}
      </button>
      <div class="keyboard-action-fields">
        <label>HID 键码 <input class="input" value=${raw} placeholder="0x04" maxlength="4"
          disabled=${!enabled} onInput=${event => { setRaw(event.currentTarget.value); setMessage(''); }} /></label>
        <div class="keyboard-modifiers" role="group" aria-label="修饰键">
          ${modifiers.map(([bit, name]) => html`<label key=${bit}>
            <input type="checkbox" checked=${!!(mask & bit)} disabled=${!enabled}
              onChange=${event => setMask(event.currentTarget.checked ? mask | bit : mask & ~bit)} /> ${name}
          </label>`)}
        </div>
      </div>
      <div class="keyboard-action-footer">
        <span class="field-note" role="status">${message || (usage === undefined
          ? (raw ? '请输入 0x04–0xFF 的十六进制键码。' : '可录入一个主键和修饰键。')
          : keyboardBindingName(keyboardBinding(usage, mask).value))}</span>
        <button class="button" type="button" disabled=${!enabled || usage === undefined || recording}
          onClick=${() => onAssign(keyboardBinding(usage, mask))}>分配键盘动作</button>
      </div>
    </section>
  `;
}

export function MappingEditor({enabled, bindings, selected, onSelect, onAssign}) {
  const binding = bindings[selected];
  return html`
    <div class="mapping-grid">
      <div class="card">
        <h3>物理按键</h3>
        <div class="mapping-keys" role="group" aria-label="物理按键">
          ${buttons.map((name, index) => html`
            <button key=${name} class="mapping-key" type="button" aria-pressed=${selected === index}
              onClick=${() => onSelect(index)}><span>${name}</span><small>${bindingName(bindings[index], index)}</small></button>
          `)}
        </div>
      </div>
      <div class="card mapping-actions">
        <div class="assignment-title"><h3>分配动作</h3><span>${buttons[selected]}</span></div>
        <${KeyboardAction} key=${selected + ':' + (binding?.type ?? '') + ':' + (binding?.value ?? '')}
          enabled=${enabled} binding=${binding} onAssign=${onAssign} />
        ${groups.map(([category, actions]) => html`
          <div class="action-group" key=${category}>
            <h4>${category}</h4>
            <div role="group" aria-label=${category}>
              ${actions.map(([name, type, value]) => html`
                <button key=${name} type="button" class="button" disabled=${!enabled}
                  aria-pressed=${binding?.type === type && binding.value === value}
                  onClick=${() => onAssign({type, value})}>${name}</button>
              `)}
            </div>
          </div>
        `)}
      </div>
    </div>
  `;
}
