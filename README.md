# Mouse

A static WebHID configurator for the wired MCHOSE A7 Ultra (USB `5253:0011`).

Open the [configurator](https://lsongdev.github.io/mouse/) in desktop Chrome or Edge, connect the mouse over USB, and select 连接鼠标. Changes stay in the page until you select 保存到鼠标. The page reads back each write and stops if the requested values and the device response differ.

- **DPI** — six configurable stages, active stage, and independent X/Y values.
- **Performance** — wired polling rate, debounce, lift-off distance, performance mode, motion sync, ripple control, and angle snapping.
- **Settings** — wireless sleep timeout, USB device identity, mouse firmware version, manual refresh, and the latest raw configuration response.

See the [M HUB comparison and protocol notes](docs/a7-ultra.md). Wired reads have been captured on hardware. Writes have been exercised against a simulated device using a captured response and still need hardware validation.

For local development, run `python3 -m http.server 8765 --bind 127.0.0.1` and open `http://localhost:8765`. No build step is required.
