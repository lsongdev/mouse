# A7 Ultra 固件升级

M HUB 的「其他设置 → 去升级」要求鼠标通过 USB 数据线连接，并单独为 2.4 GHz 接收器授权。鼠标按型号匹配固件，接收器按 USB PID 选择。

| 组件 | USB VID:PID | 官方清单条目 |
| --- | --- | --- |
| A7 Ultra 有线本体 | `5253:0011` | `A7Ultra_v5.0.7.4` |
| 1K 接收器 | `5253:1021` | `1k_v1_dongle_v5.5.6.0` |
| 8K 接收器 | `5253:1020` | `8k_v1_dongle_v5.7.6.0` |

每个条目包含一对 `.offer.bin` 和 `.payload.bin`。固件文件由页面从迈从 CDN 直接下载。已下载样本的文件大小和 SHA-256 固定在 `firmware.mjs` 中，用于校验下载完整性。

## 版本检查

页面的「检查更新」从[官方鼠标固件清单](https://cdn.mchose.com.cn/configCenter/custom/mouseConfig.json)实时读取本体与接收器版本。清单可能用 `__compressBase64__` 封装含 `data.json` 的 ZIP。页面匹配本体型号键和接收器 PID。官方清单用于比较版本，实际刷写使用 `firmware.mjs` 里固定版本、长度和 SHA-256 的升级包。

## 从官方前端确认的通信行为

- 本体与接收器版本查询均为 Feature Report `0x11`、命令 `0x04`。接收器查询附加参数 `0xAA`，配置协议照常按字节取反。
- 升级使用厂商集合 `0xFF0B`。原始 16 字节 offer 走 Output Report `0x2D`。Input Report `0x2D` 的偏移 12 为 `0x01` 时可以发送第一个数据包。
- payload 每 57 字节为一条记录。网页删除记录偏移 4 的字节，添加 4 字节头，经 Feature Report `0x2A` 发送 60 字节包。包头依次为标志、`0x34`、序号低字节、序号高字节。首包标志为 `0x80`、尾包为 `0x40`、中间包为 `0x00`，序号从零开始。Input Report `0x2C` 的偏移 4 为零时才推进到下一包。
- 官方页面对两条设备通道分别握手和推进，等待两边完成。最后一包确认说明传输完成，升级结果以重连后读到的版本为准。

本实现要求型号、接口、当前版本及文件摘要匹配，并在发出 offer 前检查每条 payload 记录的地址按 52 字节递增且长度字段等于 52。页面提供每个组件的独立进度。传输阶段超时或收到错误确认即停止。回包顺序和数据包编排通过模拟测试覆盖。尚未在真实设备上执行升级，也没有获取实机升级回包。

[返回配置与按键协议](a7-ultra.md)

[迈从官方网页驱动](https://www.mchose.com.cn/#/detail?deviceName=MCHOSE+A7+Ultra&isGoUpgradePage=true)
