import {html} from 'https://lsong.org/scripts/react/index.js';

const buttons = ['左键', '滚轮按下', '右键', '前进侧键', '后退侧键'];
const mouse = ['左键单击', '右键单击', '中键单击', '后退', '前进'];
const groups = [
  ['鼠标', [1, 2, 4, 8, 16].map((value, i) => [mouse[i], 1, value])],
  ['DPI', [['切换 DPI', 5, 0x010000], ['提高 DPI', 5, 0x020000], ['降低 DPI', 5, 0x030000]]],
  ['媒体', [['音量加', 3, 0xe90000], ['音量减', 3, 0xea0000], ['静音', 3, 0xe20000]]],
  ['其他', [['恢复默认', 0, 0], ['禁用按键', 9, 0xffffff]]]
];

export const isPrimaryClick = ({type, value}, index) =>
  (index === 0 && type === 0) || (type === 1 && value === 1);

function bindingName(binding, index) {
  if (!binding) return '—';
  if (binding.type === 0) return '默认 · ' + buttons[index];
  const action = groups.flatMap(([, actions]) => actions)
    .find(([, type, value]) => type === binding.type && value === binding.value);
  if (action) return action[0];
  if (binding.type === 4) return '设备上的宏';
  return '设备上的自定义动作';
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
