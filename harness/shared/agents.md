# DeepSeek Harness 插件研究库

本目录汇总当前工作区的 DSH 插件视频、研究、安装和测评。案例摘要与原始证据通过相对链接相连。表中版本和结论对应各次历史测试。

- [general 通用工作流](general/README.md) 包含视频下载、兼容版本安装、四层验收以及 `general` 基线。
- [研究素材和旧索引](materials/README.md) 汇总教程、原片、课件、已下载的包与社区插件资料。

## 视频案例

### DeepPTC 2.6.2

视频《DeepPTC2.6.2（DSH插件）向深处》对应 `BV1Ub1DzsEjN`。Orca Worker `pjnjc5t` 归档 264.512 秒原片，并将 `dsh-deep-ptc-mode@2.6.2` 安装到 `test-deepptc` 隔离 Web profile。 [本地原片](cases/i2zHbD2/BV1Ub1DzsEjN.mp4) · [B 站原视频](https://www.bilibili.com/video/BV1Ub1DzsEjN)

- **本机安装与测试**。日常 `desktop` 已装 `dsh-deep-ptc-mode@2.6.2`，Electron 可选深度 PTC 模式。同一宿主与 `DeepSeek-V4.1-Flash` 下，General 标准模式和深度 PTC 均生成有效 JSON。每组 500 条记录、5 个字段，逐行复核零差异。 [本机安装与测试报告](cases/i2zHbD2/local-install-test.md) · [逐行对账](cases/i2zHbD2/desktop-test/desktop_profile_run/verification_summary.json)
- **隔离测试**。Web 试跑显示带用户原话的任务卡。24 项模块断言通过，覆盖合法引文、伪造引文拒绝、5/6 句段覆盖和两条长暂停拦截。纯 Headless 模板缺少 `agentPresets`，预设停在加载等待。 [隔离评测报告](cases/i2zHbD2/review.md) · [隔离任务卡截图](cases/i2zHbD2/shots/task-brief.png) · [24 项断言](cases/i2zHbD2/task_brief_assertions_evidence.json)

### SynapseVault v1.0.0

《我不明白！为什么还有人让AI跨会话重读几百轮历史记录？》介绍 SynapseVault v1.0.0。Orca Worker `pjnjc5t` 下载并测评，BV1fg1TzmE54 原片长 74.73 秒，852×480，含音轨。 [本地原片](cases/pjNjc5t/BV1fg1TzmE54.mp4) · [B 站原视频](https://www.bilibili.com/video/BV1fg1TzmE54)

- **安装与加载**。适配器注册到 DSH 的 `test-mem` 隔离 profile。使用针对该宿主版本的相容性豁免后，`capture`、`recall`、`status` 三个 Cordis 组件在隔离宿主中激活。
- **功能实测**。全新数据库写入两条合成记录，独立请求召回两条。无关查询零命中。约束从 256 MB 更新到 512 MB，重启后读回 v2。
- **耗时与用量**。该次干净复跑的服务内检索为 6.41 ms，客户端 HTTP 请求为 45.72 ms。动态召回包长 326 字符，估算约 106 token。
- **验证范围**。`general` 原生基线验到模型连通。Electron 的会话录制与注入、同题模型 A/B 的实际用量仍待验证。

[评测报告](cases/pjNjc5t/review.md) · [干净复跑数据](cases/pjNjc5t/reproduction_evidence.json) · [复现脚本](cases/pjNjc5t/run_clean_evaluation.py) · [首轮原始数据](cases/pjNjc5t/eval_results.json)

## 已整理的 21 个历史案例

| 案例 | 归档版本 | 结果与待验 |
| --- | --- | --- |
| [Agent Soul V2](cases/agent-soul/README.md) | `dsh-agent-soul 3.0.0` | 8 个工具通过注册与逻辑测试。桌面宿主的 doctor 待验。 |
| [AnyAudio](cases/any-audio/README.md) | `dsh-any-audio 0.5.2` | 107 条断言通过，真实渲染 8.000 秒、峰值 −3.00 dBFS。唱歌与桌面面板截图待验。 |
| [Goal 与 Auto Continue](cases/auto-continue/README.md) | `dsh-client-auto-continue 0.21.1` | 查实 Goal 轮次驱动是 DSH 内置。Auto Continue 已登记，重启后的续跑待验。 |
| [Better Sidebar](cases/better-sidebar/README.md) | `dsh-better-sidebar 0.33.0` | 重启后右栏 10 个 Tab 渲染，Git 面板受测试目录限制，终端验到启动。 |
| [Blender Bridge](cases/blender/README.md) | `@dsh-external/dsh-blender-plugin 2.1.0` | 桌面安装通过。2026-11-07 桥接跑通，后续复测因 Blender 未运行而阻塞。 |
| [Claude Design](cases/claude-design/README.md) | 待核实 | 已下载原片，留有桌面与移动版原型。插件包版本、宿主加载与交互验收待查。 |
| [Claude Preset](cases/claude-preset/README.md) | `dsh-claude-preset 1.0.1` | 安装与 persona 注册逻辑通过，真实 general 会话效果待测。 |
| [HTML Workbench](cases/html-workbench/README.md) | `@vibe-x/dsh-html-workbench 0.3.2` | 面板与预览通过。只写通 2/8 个目标，原测试项目内保存失败。 |
| [Images](cases/images/README.md) | `@kadaliao/dsh-images 0.9.1` | 桌面面板加载，显示 191 个 recipes，实际出图因缺图片模型而阻塞。 |
| [Motion UI](cases/motion-ui/README.md) | `dsh-motion-ui 0.8.12` | 渲染与交互通过。已测 Kilo 路由中工具可见，实际调用未成功。 |
| [Research 资料网](cases/research/README.md) | `dsh-research 0.1.0` | 逻辑 13/13，隔离宿主闸门通过。真实桌面会话未触发拦截。 |
| [Session Navigator](cases/session-navigator/README.md) | `dsh-session-navigator 1.2.3` | 重启后重建 69 条会话索引，界面入口可见。搜索、拖拽和文件夹交互待压测。 |
| [Soul 记忆对照](cases/soul-memory/README.md) | `dsh-soul 2.3.0` | 独立进程的跨会话实测 10/12。一般改口会残留旧规则，另一插件形态的持久事件被索引。 |
| [Stream Agent](cases/stream-agent/README.md) | `@hugesb/dsh-stream-agent 0.5.0` | 标准通道 token −91.4%，新会话成本 −78.6%。原生 10/10，插件标准臂 9/10。 |
| [Structured](cases/structured/README.md) | `dsh-structured 1.3.7` | 桌面卡片可见，单条短答从 91 字变成 511 字。Headless 输出 JSON 信封。 |
| [System Duo](cases/system-duo/README.md) | `@vllm-sr/dsh 0.9.0` | DSH 桌面的在线安装、激活和功能测试已有回执。 |
| [Video Vision](cases/video-vision/README.md) | `dsh-video-vision 1.4.6` | 桌面启用后五个工具跑通，宿主自检 40/40。关键帧快路径受 ffprobe 兼容层限制。 |
| [Visual Option](cases/visual-option/README.md) | `dsh-visual-option 0.2.25` | 五种模式走通，模型收到所选与备注。侧栏展开会遮住部分浮层。 |
| [Windows Computer Use Pro](cases/windows-computer-use/README.md) | `3.1 · DSH MCP 接入` | MCP 服务 12/12 自检，19 个工具。原交付所记 DSH 桌面端接入需重启后验收。 |
| [Workflow Canvas](cases/workflow-canvas/README.md) | `dsh-workflow-canvas 1.7.2` | 157 条引擎与宿主桩断言通过，两轮真模型工作流留有文件。 |
| [World](cases/world/README.md) | `dsh-world 0.8.5` | 桌面初始化、人设自述、原话归档通过。认识页回顾待测，Web 家会话报 Session 错误。 |

## 下载视频

把短链解析为 BV 号，保存视频页标题、UP 主、日期和简介。用 `yt-dlp --no-playlist --write-info-json -f 'bv*+ba/b' --merge-output-format mp4` 取音视频与元数据。用 `ffprobe` 核对时长和音视频流，记录文件大小与 SHA-256。通过简介、字幕或关键帧记录插件名、上游链接和对应时间点。 [下载命令与转写](general/README.md#1-下载与核验视频)

## 安装插件

先核对目标宿主、profile、内置运行时与包的兼容范围。市场或宿主自带的 CLI 支持时，用 `dsh plugin --profile <profile> add <包名>@<版本>`。需要锁包时，先取 registry 的 tarball 并核对完整性，再用 `file:` 入口安装。读回依赖、bundle 和 `node_modules` 的实际版本，按插件要求重载并取运行证据。 [安装、检查和回滚](general/README.md#2-安装到对应的宿主)

## 测试插件

使用 `general` 作为对照组。相同宿主、模型、工作目录、权限和输入，分别记录插件关闭及启用时的结果。测试分为包与安装、逻辑、宿主加载、真实功能与产物四层。跨会话项目增加新会话回查、原文出处、规则更新和无记录输入，必要时用新进程验证持久化。 [general 对照与取证](general/README.md#3-用-general-做功能对照)

## 收到新链接时

1. Lead 登记原链接和案例编号，按已知的 BV 号查重，为新视频开一个 Worker，发给它输入、目标宿主、案例目录和验收条件。
2. Worker 写入自己的 `cases/<编号>/`，交回 `review.md`、视频和安装与测试证据。验收需有 `ffprobe`、实际包版本和加载证据、至少一条真实操作的结果与对照。下载受限时记录可用格式与错误，装载失败时核对相容版本和依赖，测试阻塞时写明能跑到哪一层及原因。
3. Lead 核对交付链接、版本、测试结论和未覆盖范围，更新 `agents.md`。保留各次报告的日期、原始证据和结果口径。
