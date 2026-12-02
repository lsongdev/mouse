const usages = new Map([
  ['Enter', 0x28], ['Escape', 0x29], ['Backspace', 0x2a], ['Tab', 0x2b], ['Space', 0x2c],
  ['Minus', 0x2d], ['Equal', 0x2e], ['BracketLeft', 0x2f], ['BracketRight', 0x30], ['Backslash', 0x31],
  ['Semicolon', 0x33], ['Quote', 0x34], ['Backquote', 0x35], ['Comma', 0x36], ['Period', 0x37],
  ['Slash', 0x38], ['CapsLock', 0x39], ['PrintScreen', 0x46], ['ScrollLock', 0x47], ['Pause', 0x48],
  ['Insert', 0x49], ['Home', 0x4a], ['PageUp', 0x4b], ['Delete', 0x4c], ['End', 0x4d], ['PageDown', 0x4e],
  ['ArrowRight', 0x4f], ['ArrowLeft', 0x50], ['ArrowDown', 0x51], ['ArrowUp', 0x52],
  ['NumLock', 0x53], ['NumpadDivide', 0x54], ['NumpadMultiply', 0x55], ['NumpadSubtract', 0x56],
  ['NumpadAdd', 0x57], ['NumpadEnter', 0x58], ['Numpad0', 0x62], ['NumpadDecimal', 0x63],
  ['IntlBackslash', 0x64], ['ContextMenu', 0x65], ['NumpadEqual', 0x67],
  ['ControlLeft', 0xe0], ['ShiftLeft', 0xe1], ['AltLeft', 0xe2], ['MetaLeft', 0xe3],
  ['ControlRight', 0xe4], ['ShiftRight', 0xe5], ['AltRight', 0xe6], ['MetaRight', 0xe7]
]);

for (let i = 0; i < 26; i++) usages.set('Key' + String.fromCharCode(65 + i), 4 + i);
for (let i = 0; i < 10; i++) usages.set('Digit' + '1234567890'[i], 0x1e + i);
for (let i = 1; i <= 9; i++) usages.set('Numpad' + i, 0x58 + i);
for (let i = 1; i <= 12; i++) usages.set('F' + i, 0x39 + i);

export const modifiers = [
  [1, 'Ctrl', 'ctrlKey'], [2, 'Shift', 'shiftKey'], [4, 'Alt', 'altKey'], [8, 'Win / Cmd', 'metaKey']
];

export const usageForCode = code => usages.get(code);
const codeForUsage = new Map(Array.from(usages, ([code, usage]) => [usage, code]));
export const hexUsage = usage => '0x' + usage.toString(16).padStart(2, '0').toUpperCase();

export function shortcutForEvent(event) {
  const usage = usageForCode(event.code);
  if (usage === undefined) return undefined;
  return {usage, mask: modifiers.reduce((mask, [bit, , property]) => event[property] ? mask | bit : mask, 0)};
}

export function parseUsage(input) {
  const text = input.trim();
  if (!/^(?:0x)?[\da-f]{1,2}$/i.test(text)) return undefined;
  const usage = Number.parseInt(text, 16);
  return usage >= 4 ? usage : undefined;
}

export function keyboardBinding(usage, mask) {
  return {type: 2, value: (mask << 16) | (usage << 8)};
}

export function keyboardBindingName(value) {
  const usage = (value >> 8) & 255;
  if (!usage || (value & 255) || (value >>> 16) > 15) return '键盘 · 0x' + value.toString(16).padStart(6, '0');
  const parts = modifiers.filter(([bit]) => (value >>> 16) & bit).map(([, name]) => name);
  const code = codeForUsage.get(usage);
  parts.push(code?.replace(/^(Key|Digit)/, '') ?? hexUsage(usage));
  return parts.join(' + ');
}
