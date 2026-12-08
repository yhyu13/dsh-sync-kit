# DeepPTC 2.6.2（DSH 插件）测评报告

- **视频来源**：[https://b23.tv/i2zHbD2](https://b23.tv/i2zHbD2) → [BV1Ub1DzsEjN](https://www.bilibili.com/video/BV1Ub1DzsEjN) 《DeepPTC2.6.2（DSH插件）向深处》
- **UP 主**：`茗石`（UID: `497776948`），发布日期：`2026-11-30`，时长：`264.512 秒` (~4 分 24 秒)
- **插件/预设**：`dsh-deep-ptc-mode`，版本 `2.6.2`（npm: [dsh-deep-ptc-mode](https://www.npmjs.com/package/dsh-deep-ptc-mode)，GitHub: [lishize20040802-rgb/dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode)）
- **测试环境**：Windows 11 / Node v22.16.0 / DSH 桌面 `0.2.2-rc.5`（内置 Node v24.21.0、pnpm 11.28.5）/ Chromium (Playwright CDP 驱动)
- **测试日期**：`2026-12-06`
- **综合结论**：
  1. **L1 安装与合成层【通过】**：`dsh-deep-ptc-mode@2.6.2` 声明 `engines.dsh: ">=0.2.2-rc.1"`，与本机宿主 `0.2.2-rc.5` 严格匹配；使用 DSH 原生 CLI 安装至隔离 profile `test-deepptc`，`dsh --dump-config` 证实 `deep-ptc-settings` 成功合成并注入预设。
  2. **L2 逻辑与契约层【通过】**：任务卡（Task Brief）支持多段分解（G/C/A/K/O），通过 24 项硬断言严格验证：合法逐字引文准确入卡（Basis 标为 `user`）、覆盖率 5/6、拒绝该条伪造引文、前台长暂停（`sleep 30` / `Start-Sleep 10`，2 条样本）定点拦截以及 Stub 格式生成。
  3. **L3 宿主与组件激活层【通过】**：隔离 profile `test-deepptc` 启动 Web 服务，插件的 Cordis 条目 `deep-ptc-settings` 加载，前端模式菜单可选“深度 PTC 模式”。
  4. **L4 Web 首轮行为对照**。两组使用同一 `test-deepptc` Web 宿主和 `DeepSeek-V4.1-Flash`，CSV 内容一致，提示中的路径按组区分。
     - **标准模式**。起始文件路径未找到，截屏时仍在查找文件和运行命令。
     - **深度 PTC 模式**。触发 `task_brief · update` 并显示「本次任务」卡。四条待确认项中，首条目标附有用户原话，界面等待提交确认。
     - **范围**。两组还没有 JSON 成品。标准模式第 4 步和深度 PTC 第 1 步的用量分别记录。纯 Headless 模板缺 `agentPresets`，预设进入等待状态。

---

## 一、被测物与证据清单

| 产物类型 | 相对路径 | 规格与关键特征 | 验证状态 |
| --- | --- | --- | --- |
| **视频原片** | [BV1Ub1DzsEjN.mp4](BV1Ub1DzsEjN.mp4) | 9,466,987 B / 264.512 s / AV1 852×480 30fps / AAC 48kHz | SHA256: `8492E56E7417F4658275C775AC1D9AAE1D6075FF8F4BAF4460C49E5EF6573A89` |
| **视频元数据** | [BV1Ub1DzsEjN.info.json](BV1Ub1DzsEjN.info.json) | 含标题、UP主、标签与原始简介 | 与归档视频 ID 一致 |
| **抽离音轨** | [audio-16k.wav](audio-16k.wav) | 16kHz 单声道 16-bit PCM | 供本地 ASR 逐字稿识别 |
| **逐字稿字幕** | [audio-16k.srt](audio-16k.srt) | 52 段带时间戳台词 | FunASR (SenseVoiceSmall) 全量自动转写 |
| **原片关键帧** | [frame_10s.jpg](frame_10s.jpg) ~ [frame_250s.jpg](frame_250s.jpg) | 6 张截图 / 852×480 / 覆盖会话建立、卡片交互、侧栏控制与虚拟DSH | 对应视频关键技术展示点 |
| **Web 任务卡** | [任务卡截图](shots/task-brief.png) | 原始 Web 截图的卡片区域，10 张过程原图归档在 `shots/` | 首条目标引用用户原话，显示 1/4 确认进度 |
| **官方发布包** | [dsh-deep-ptc-mode-2.6.2.tgz](dsh-deep-ptc-mode-2.6.2.tgz) | 606,536 B / 125 个文件 / 来自 npm 官方源 | SHA1: `F1CC1FF98F4818402BBA27D6FBF146911A0D4CA7` |
| **真实 A/B 账本** | [real_ab_test_evidence.json](real_ab_test_evidence.json) | 两组首轮界面记录 | 机器回读验证通过 |
| **断言证据账本** | [task_brief_assertions_evidence.json](task_brief_assertions_evidence.json) | 2,995 B / 包含 24 项硬断言通过记录的严格契约账本 | 机器回读验证通过 |
| **初轮证据账本** | [task_brief_evidence.json](task_brief_evidence.json) | 2,682 B / 初始开发测试记录 | 原始留档证据 |
| **真实 A/B 脚本** | [run_real_ab_test.py](run_real_ab_test.py) | Playwright 的 Web 首轮观察脚本 | 交付版校验语法与端口边界 |
| **自包含断言脚本**| [eval_task_brief.mjs](eval_task_brief.mjs) | 引入 `node:assert/strict` 强断言的测试脚本 | 退出码 0，24/24 断言通过 |
| **合成 CSV 产物**| [workspace_general/sample.csv](workspace_general/sample.csv)、[workspace_deepptc/sample.csv](workspace_deepptc/sample.csv) | 各 16,857 B / 500 行测试样本 | 两份样本 SHA-256 一致 |

---

## 二、测试用例与对账表（参考四层取证规范）

参考 `DSH插件知识库/02-测试方法.md` 规范构建的四层验证矩阵：

| 编号 | 检查层级 | 测试项与方法 | 预期指标 | 实际实测值 | 结论 |
|---|---|---|---|---|---|
| **P1** | L1 包体与完整性 | npm registry 获取并核对 sha1 与 sha512 | 与 npm view 公布值一致 | SHA1 匹配 `f1cc1f...`，完整性校验通过 | **通过** |
| **P2** | L1 宿主版本适配 | 核对 `engines.dsh` 与本机宿主版本 | 要求 `>=0.2.2-rc.1` | 本机 DSH 为 `0.2.2-rc.5`，版本自然满足 | **通过** |
| **P3** | L1 依赖与 Bundle 挂载 | `dsh plugin add "file:<tgz>"` 安装至 `test-deepptc` | 写入 dependencies 与 bundles | 成功注册，`dsh --dump-config` 正确合成补丁层 | **通过** |
| **P4** | L2 逻辑引文接收与覆盖率 | `eval_task_brief.mjs` 运行 `applyUpdate` 与 `coverage` | 准确接收合法逐字引文，覆盖率 5/6 | **24 项硬断言全通**：G1/C1/A1 成功入卡，Basis 标为 `user`，分离 1 条未归档背景 | **通过** |
| **P5** | L2 编造引文防御 | 尝试提交 1 条非用户原话的 quote 内容 | 拦截并拒绝对账失败的条目 | **断言通过**：准确返回 `quote «...» is not in m1; copy the words exactly`，卡片未被污染 | **通过** |
| **P6** | L3 宿主运行时激活 | `dsh test-deepptc --no-open --port 8995` 启动 | 插件成功加载，零启动警告 | 顺利启动输出 Web 令牌，Cordis 插件单元无报错 | **通过** |
| **P7** | L3 预设登记验证 | 读取 `lib/preset.json` 与预设名录 | 成功向宿主注册 `deep-ptc` | 预设包含中文名称“深度PTC模式”与完整配置，菜单可见 | **通过** |
| **P8** | L2 守卫逻辑 | 向守卫传入前台 `sleep 30` 与 `Start-Sleep 10` | 拒绝这两条前台暂停 | 两条样本被拒绝，测试中的正常命令和后台分支获准 | **通过** |
| **P9** | L2 Stub 生成 | 检查任务引用、轮次与未归档文本 | 保留可回读的引文标识 | 原文 126 字符，Stub 252 字符，`promptText()` 4,421 字符 | **格式通过** |
| **P10** | L4 Web 首轮行为 | 同一 Web 宿主与模型的两组 CSV 会话 | 观察插件能否建卡并显示原话 | 标准模式在找文件，深度 PTC 显示首条目标与原话，引导确认四条要求 | **首轮已验** |

---

## 三、P4、P9、P10 验收口径与测量边界澄清

### 3.1 P4：任务卡引文接收与覆盖率检验的证据层级
- **实际证明的范围**：
  `eval_task_brief.mjs` 属于 **L2 模块级逻辑与契约断言**。它严格验证了：
  1. `task-brief.mjs` 准确接收了夹具中的三条有效引文（Basis 确认记为 `user`）；
  2. 覆盖率算法（`coverage()`）对 6 个句子片段完成切分，确认 5 句已被任务条目覆盖，1 句被归入 `unfiled`（未归档背景）；
  3. **非 LLM 生成断言**：此项测试证明的是**插件后端校验逻辑与数据结构契约的完备性**，并非模型自发输出 G1/C1/A1 的大模型能力评估。
- **硬断言保障**：测试引入 `node:assert/strict`，任何子句切分不准、Basis 标识错误或计数偏差均会导致测试脚本非零退出。

### 3.2 P9：上下文压缩（Stub）与数值节省的测量边界
- **实际测得的事实**：
  - 用户原始消息文本为 **126 字符**。
  - 单条消息归档后生成的 Stub 长度为 **252 字符**（包含说明前缀、任务条目清单与未归档文本）。
  - 单独的任务卡指令系统提示词（`promptText()`）长度为 **4,421 字符**。
- **计量范围**。这条短输入的 Stub 比原文长。长历史压缩需要在相同任务、相同执行阶段采集实际用量和完成结果。

### 3.3 P10：真实 General A/B 对照实测数据（[real_ab_test_evidence.json](real_ab_test_evidence.json)）

本次测试使用 [run_real_ab_test.py](run_real_ab_test.py) 在同一个运行中的 DSH 隔离 Web 实例（`test-deepptc`，端口 8995）与同一个官方模型（`DeepSeek-V4.1-Flash`）下，分别记录标准模式与深度 PTC 模式的首轮行为。

#### 任务输入
> *"请处理 deepseek-harness/cases/i2zHbD2/workspace_xxx/sample.csv。将输入的 CSV 数据解析并输出为 JSON 格式文件；硬性限制是单批次不能超过 1000 行，且遇到非法字符时立即报错退出；验收标准是以该 500 行的样例文件进行端到端测试，产出有效的 json 文件。"*

两份 CSV 的字节内容一致。提示中的输入路径按组区分。

#### Arm 1：标准模式基线实测（原生 General 模式）
- **会话状态**：模式显示为 `标准模式`（截图：[shots/10_arm1_typed.png](shots/10_arm1_typed.png)）
- **模型行为**：
  - 账本中出现起始相对路径找不到，截屏时模型仍在查找文件。
  - **未生成任何任务卡或引文卡片**，未要求用户逐条确认。
- **截屏时的用量**（截图：[shots/11_arm1_reply.png](shots/11_arm1_reply.png)）：
  - 截屏时界面显示 1 轮 4 步、累计 **236K tokens**（缓存命中 79%），速度 348 tok/s。

#### Arm 2：深度 PTC 模式实测
- **会话状态**：成功从下拉菜单选中 `深度 PTC 模式`（截图：[shots/20_arm2_mode_selected.png](shots/20_arm2_mode_selected.png)）
- **模型行为**：
  - 截屏出现文件查找、读取、`task_brief · update` 与「本次任务」卡片。工具回执提示等待卡片决定。 [任务卡截图](shots/task-brief.png)
  - **任务卡内容提取**：
    - 状态行：`核对我整理的 4 条，从你的消息里整理，逐条确认；确定后下一条会出现在这里。`
    - 第一项：`待确认 1/4 · G1 · 目标 · 原话`
    - 提炼描述：`将「把 workspace_deepptc/sample.csv 解析并输出为有效 JSON 文件（端到端可跑的解析器+产物）。」列入本次任务吗？`
    - 逐字原话匹配：`«将输入的 CSV 数据解析并输出为 JSON 格式文件»`
    - 交互按钮：提供 `按此设置`、`不设置`、`其他：填写我的想法`、`其余全部按此设置` 与 `提交回答`。
- **侧边栏状态**：
  - 侧栏成功呈现深度 PTC 专属面板：显示执行环境（PowerShell）、深度睡眠模式开关、深度创造模式和特点卡片。
- **截屏时的用量**：
  - 截屏时处于第 1 步，界面显示 122K tokens（缓存命中 48%）。首条决定尚待提交。

---

## 四、复现指引与所需条件

从工作区根目录进入案例。Web 复跑需已有隔离 `test-deepptc` profile、Playwright Chromium 和可用模型，两份 CSV 须能从该 profile 的当前工作区访问。

```powershell
# 1. 切换至本案例目录
Set-Location -LiteralPath 'deepseek-harness/cases/i2zHbD2'

# 2. 运行带 24 项硬断言的自包含任务卡核查与失败分支测试脚本
node eval_task_brief.mjs

# 3. 运行 Playwright 的 Web 首轮观察脚本
python run_real_ab_test.py
```

Web 复跑产物写入新的 `reruns/` 子目录。端口占用时报错退出。脚本只清理这次启动的进程树，测试访问令牌留在运行时。

---

## 五、总结分层结论

- **日志与代码显示**：
  1. 视频介绍的正是 npm 官方发布的 **`dsh-deep-ptc-mode` v2.6.2**（发布于 `2026-11-29`，视频上传于 `11-30`）。
  2. 逻辑层通过 24 项硬断言严格验证：准确接收合法逐字引文（Basis=`user`）、覆盖率 5/6、拒绝该条伪造引文、Stub 正确包含 `turn 1`（252 字符，原文 126 字符，promptText 4421 字符）以及 2 条长暂停拦截样本（sleep 30 / Start-Sleep 10）。
  3. Web 实测看到「本次任务」卡引用用户原话并等待确认。纯 Headless 模板的日志显示 `pending (waiting for service: agentPresets)`。

以上为隔离 `test-deepptc` 的测试记录。随后在日常 Electron 桌面宿主验收了 General 和深度 PTC 的 CSV 转换产物。 [本机安装与测试报告](local-install-test.md)
