import {html} from 'https://lsong.org/scripts/react/index.js';

export function SettingsPanel() {
  return html`
    <section class="card" aria-labelledby="settings-title">
      <h2 id="settings-title">Settings</h2>
      <div class="settings-row">
        <label for="sleep">休眠时间 <small>无线模式下的空闲时间，0 为从不休眠</small></label>
        <div class="settings-actions">
          <input class="input" id="sleep" name="sleep" type="number" min="0" max="60" required />
          <span>分钟</span>
        </div>
      </div>
    </section>
  `;
}

export function DeviceInformation({connected, busy, firmware, trace, onRefresh}) {
  return html`
    <section class="card" aria-labelledby="device-title">
      <div class="section-title">
        <h2 id="device-title">Device Information</h2>
        <button class="button" type="button" disabled=${!connected || busy} onClick=${onRefresh}>重新读取</button>
      </div>
      <dl>
      <div><dt>连接状态</dt><dd>${connected ? '已连接 · USB' : '未连接'}</dd></div>
      <div><dt>设备</dt><dd>MCHOSE A7 Ultra</dd></div>
      <div><dt>VID / PID</dt><dd><code>5253:0011</code></dd></div>
      <div><dt>鼠标固件</dt><dd>${firmware ?? '—'}</dd></div>
    </dl>
    <details class="details">
      <summary>最近一次配置回包</summary>
      <pre>${trace ?? '连接后显示配置回包。'}</pre>
    </details>
    </section>
  `;
}
