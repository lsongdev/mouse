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

export function DeviceInformation({firmware, receiverImage, receiverVersion, mouseTarget, busy, canUpdate, progress, note, checking, checkNote, officialVersions, officialReceiver, onCheck, onReceiver, onUpdate}) {
  return html`
    <section aria-labelledby="device-title">
      <div class="panel-heading"><h2 id="device-title">设备设置</h2><p>查看固件版本和配置无线休眠。</p></div>
      <div class="card identity-card">
        <div class="diagnostic-header">
          <h3>固件</h3>
          <button class="button" type="button" disabled=${busy || checking} onClick=${onCheck}>检查更新</button>
        </div>
        ${checkNote && html`<p class="field-note" role="status">${checkNote}</p>`}
        <div class="firmware-target">
          <span>鼠标本体</span><span>${firmware ?? '—'} <small>升级包 V${mouseTarget}</small>
            ${officialVersions && html`<small>官方 V${officialVersions.mouse}</small>`}
            ${officialReceiver && html`<small>官方 V${officialReceiver}</small>`}</span>
          ${progress && html`<progress max="100" value=${progress[1]} aria-label="鼠标升级进度"></progress>`}
        </div>
        <div class="firmware-target">
          <span>${receiverImage?.name ?? '2.4 GHz 接收器'}</span>
          <span>${receiverVersion ?? '—'} ${receiverImage && html`<small>升级包 V${receiverImage.version}</small>`}
            ${officialReceiver && html`<small>官方 V${officialReceiver}</small>`}</span>
          ${progress && html`<progress max="100" value=${progress[0]} aria-label="接收器升级进度"></progress>`}
        </div>
        ${officialVersions && !receiverImage && html`<p class="field-note">官方接收器固件：1K V${officialVersions.receivers.get(0x1021)} · 8K V${officialVersions.receivers.get(0x1020)}</p>`}
        <p class="field-note" role="status">${note ?? '同时接入鼠标数据线和匹配的接收器后，可检查并升级固件。'}</p>
        <div class="firmware-actions">
          <button class="button" type="button" disabled=${busy || !navigator.hid} onClick=${onReceiver}>
            ${receiverImage ? '重新读取接收器' : '连接接收器'}
          </button>
          <button class="button button-primary" type="button" disabled=${!canUpdate} onClick=${onUpdate}>升级固件</button>
        </div>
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
