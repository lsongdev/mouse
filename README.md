# Mouse

A static WebHID configurator for the wired MCHOSE A7 Ultra (USB `5253:0011`).

Open the [configurator](https://lsongdev.github.io/mouse/) in desktop Chrome or Edge, connect the mouse over USB, and select 连接鼠标. Changes stay in the page until you select 保存到鼠标. The page reads back each write and stops if the requested values and the device response differ.

- **指针** — performance mode, active DPI stage, single-axis or split X/Y sliders, lift-off distance and motion processing.
- **按键** — remap five physical buttons to mouse, DPI and media actions, restore individual defaults or disable buttons.
- **响应** — wired polling rate and click debounce.
- **设置** — wireless sleep timeout, firmware version and connection diagnostics.

See the [M HUB comparison and protocol notes](docs/a7-ultra.md). Wired reads have been captured on hardware. Writes have been exercised against a simulated device using a captured response and still need hardware validation.

For local development, run `python3 -m http.server 8765 --bind 127.0.0.1` and open `http://localhost:8765`. No build step is required.
