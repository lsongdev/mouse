import {html} from 'https://lsong.org/scripts/react/index.js';

export function SettingsPanel() {
  return html`
    <section class="card power-card" aria-labelledby="power-title">
      <h3 id="power-title">电源</h3>
      <div class="setting-row">
        <label for="sleep">无线自动休眠<small>2.4 GHz 或蓝牙模式空闲时生效</small></label>
        <div class="unit-input">
          <input class="input" id="sleep" name="sleep" type="number" min="0" max="60" aria-describedby="sleep-note" required />
          <span>分钟</span>
        </div>
      </div>
      <p id="sleep-note" class="field-note">设为 0 时保持唤醒。</p>
    </section>
  `;
}

export function DeviceInformation({firmware}) {
  return html`
    <section aria-labelledby="device-title">
      <div class="panel-heading"><h2 id="device-title">设备设置</h2><p>查看固件版本和配置无线休眠。</p></div>
      <div class="card identity-card">
        <h3>固件</h3>
        <div class="setting-row"><span>鼠标固件版本</span><strong>${firmware ?? '—'}</strong></div>
      </div>
    </section>
  `;
}

export function Diagnostics({connected, busy, dirty, trace, onRefresh}) {
  return html`
    <details class="details diagnostics">
      <summary>连接诊断</summary>
      <div class="diagnostic-body">
        <div class="diagnostic-header">
          <p>USB VID / PID <code>5253:0011</code></p>
          <button class="button" type="button" disabled=${!connected || busy || dirty} onClick=${onRefresh}>重新读取</button>
        </div>
        ${dirty && html`<p class="field-note">保存草稿后可重新读取。</p>`}
        <p class="trace-label">最近一次配置回包</p>
        <pre>${trace ?? '连接后显示回包。'}</pre>
      </div>
    </details>
  `;
}
