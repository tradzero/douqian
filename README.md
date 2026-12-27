# 豆签 · 咖啡豆标签

粘贴一份豆单，核对黑白点阵，再通过蓝牙打印。支持单文件 HTML 和可离线启动的 PWA。编辑、排版、保存豆卡都在本机完成。

**v1.18 β**　[安装与更新](docs/安装说明.md) · [试用豆单](#试用豆单) · [开发与测试](#开发与测试)

| 机型 | 纸张 | 打印方式 |
| --- | --- | --- |
| 硕方 LP5125BT Plus | 12 mm 标签带，默认 55 mm 长 | 识别 `LP0034B`，逐张提交，可在当前张结束后停止 |
| 精臣 B1 Pro | 黑白矩形间隙纸，默认 40 × 30 mm，支持 17 种预设和自定义尺寸 | 连接后核对型号，整批提交，断开连接后仍可能继续出纸 |

以下为程序生成的点阵预览。实际效果取决于纸张、打印头和设备固件。

**硕方 · 55 × 12 mm**

![硕方双栏标签示例](docs/supvan-55x12.png)

**精臣 · 50 × 30 mm**

![精臣居中标签示例](docs/niimbot-50x30.png)

## 快速开始

在仓库根目录运行以下命令。构建只需要 Python 3 标准库。

```sh
python3 build.py
```

- **单文件**　打开 `dist/豆签-双机试用版.html` 即可编辑、预览及导出 PNG。可将当前设计另存为 HTML。
- **Mac**　运行 `python3 dist/豆签-PWA/launch.py`，使用 Chrome 打开本机应用。
- **Android**　Mac 配置好 ADB 后，运行 `python3 dist/豆签-PWA/launch.py --wifi`，或用 `--android` 通过 USB 打开。也可以把 `dist/豆签-PWA/site/` 的内容部署到独立 HTTPS 目录。
- **分发安装包**　完整压缩包位于 `dist/豆签-PWA.zip`，内含安装说明和三个 macOS 启动入口。

蓝牙打印需要支持 Web Bluetooth 的浏览器。手机建议使用 Chrome 安装 PWA。原来通过 ADB 安装的用户更新时请沿用同一浏览器和 `http://127.0.0.1:41856/`。先保存编辑内容，等新版就绪后关闭所有豆签窗口和相关标签页，再从桌面图标打开。可在「蓝牙自检」核对版本及离线状态。

## 试用豆单

点击「粘贴豆单」，按品牌、豆名、国家、处理法、烘焙程度、烘焙日期、品种、海拔、风味的顺序粘贴。

```text
Pincle
卡马文迪
肯尼亚
水洗
浅烘
12/16
SL28/SL34
1650 m
李子，黄糖，绿茶
```

- 日期写「未知」可打印未知日期，写 `-` 可省略。海拔 `1000/1300` 会保留斜杠并补全为 `1000/1300 m`。常用品牌、国家、品种、处理法和风味可以存为标签。
- 豆卡和自定义标签按设备、浏览器和应用地址保存。请用「另存 HTML」备份重要设计。清除网站数据会移除本地豆卡。
- 首次使用先试一张，打印期间保持应用在前台。遇到结果未知或中途断开，先等机器稳定并清点实物，再决定是否补打。

## 精臣纸张

宽度沿打印头，高度沿走纸方向。按单张标签选尺寸，不计底纸和间隙。已有纸张偏好会保留。切换尺寸后份数回到 1 张，载入不同纸型的豆卡时可沿用当前纸卷。

| 宽度 | 预设高度（mm） |
| --- | --- |
| 30 mm | 20、30、40 |
| 40 mm | 20、30、40、50、60 |
| 50 mm | 20、25、30、40、50、60、70、80、100 |

「自定义」支持整数毫米，宽 20–50 mm、高 8–350 mm。范围依据[精臣 B1 Pro 规格](https://www.niimbot.com/us/products/niimbot-b1-pro-coffee-shop-label-printer)。[B 系列白色标签纸](https://www.niimbot.com/uk/products/niimbot-white-label-paper-b-series)有 40 × 30 mm 等规格。预设是排版尺寸，购买前请核对耗材适配机型、形状和纸型。豆签只发送黑白间隙纸指令，不自动读出纸卷尺寸。短标签若放不下所有信息，需精简内容后再打印。

40 × 30 mm 按 300 dpi 换算为 472 × 354 点。大尺寸纸张的输出宽度上限为 576 点，参考[打印头实测和点阵尺寸](https://github.com/iscarelli/niimbot-web-bluetooth/blob/main/registry.json)。具体边距和走纸仍需用对应纸卷验证。

## 开发与测试

`src/page.html` 与 `src/style.css` 定义界面。`src/render.js` 和 `src/card.js` 生成两种机型的点阵。`src/protocol.js` 和 `src/b1.js` 负责蓝牙通信，`src/safety.js` 记录任务进度。`src/pwa/` 提供离线缓存与安装资源，`tools/launch.py` 是本地启动器。

测试另需 Node.js 和 npm。开发环境使用 Node.js 24 和 macOS 中文字体。其他系统的字体度量可能不同。

```sh
npm ci --ignore-scripts
npm test
```

测试会重新构建，检查安装包内容、离线缓存清单、豆单解析、排版、蓝牙回复、超时、断连、连续打印和 ADB 启动流程。测试使用模拟设备，不会连接手机、打印机或走纸。样例点阵输出到 `test-results/`。固件应答、走纸和实际张数仍需实机验证。

## 开源许可

豆签采用 [MIT 许可证](LICENSE)。单文件 HTML 和 PWA 安装包均包含许可声明。

### 第三方说明

精臣驱动参考 [niimbot-web-bluetooth](https://github.com/iscarelli/niimbot-web-bluetooth/tree/aa8d33baf36414f1c284792391373e5907535987) 和 [niimbluelib](https://github.com/MultiMote/niimbluelib) 的公开资料。构建时会把前者的 [MIT 许可声明](third_party/niimbot-web-bluetooth/LICENSE) 写入两种版本。
