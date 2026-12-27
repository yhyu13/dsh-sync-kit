# DeepSeek Harness 插件研究库

本目录汇总当前工作区的 DSH 插件视频、研究、安装和测评。案例摘要与原始证据通过相对链接相连。表中版本和结论对应各次历史测试。

- [general 通用工作流](general/README.md) 包含视频下载、兼容版本安装、四层验收以及 `general` 基线。
- [研究素材和旧索引](materials/README.md) 汇总教程、原片、课件、已下载的包与社区插件资料。

## 视频案例

### Sensreys brain 5KB 思维规则（规则包，非 DSH 插件）

视频 `BV1sd14zUEfF` 介绍 `Sensrey/sensreys-brain`（MIT）：不是 DSH 插件，而是一套 prompt/skill 规则。合成规则文本（kernel 代码块 1,409 B + 视频期 `SKILL.md` 3,062 B）精确 **4,473 B**，“不到 5KB”成立；README 的“544 字薄核”与实际抽取的 685 字符口径不一致。Orca Worker `pjnjc5t` 在隔离 profile 注入规则（基线 profile 不含规则，运行时事件已核实），用作者的原始 12 道 Wave-3 题，同模型 `deepseek-flash` 每组每题 N=3，三条件共 **108 次全部完成**，确定性关键词判分。 **结果：规则组对同档基线 3 胜 9 平 0 负（均分 98.75 对 94.58，token +4.77%），对 max 裸跑 2 胜 10 平 0 负（token -38.55%，含档位差）；未复现“12 题赢 10 题”，也未证明规则本身省钱。作者的 10 胜 0 平 2 负（medium+skill 对 xhigh 裸跑）已从其原始 summary 复算成立。** [测评报告](../cases/rwIndqx/review.md) · [规则原文](../cases/rwIndqx/rules_5kb.txt) · [机器收据](../cases/rwIndqx/receipt.json) · [作者基准复算](../cases/rwIndqx/author_claim_recheck.json)

### dsh-whaley（鲸灵）0.6.0（语音入口，对照 dsh-skydive）

视频 `BV1b3ScztEPv`（UP 主良面Lab）介绍 `dsh-whaley@0.6.0`（MIT，上游 `liangmianya/dsh-whaley`，要求 DSH ^0.3.0-rc.1；本机 DSH 0.3.0-rc.4）。它与 7R2HqMS 的 `dsh-skydive@0.3.0` 不是同一个插件，也未发现 fork 关系，按不同实现分别实测。Orca Worker `pjnjc5t` 归档原片、字幕与包，装到隔离 `test-skydive2`；日常 `desktop` 未安装。**实测通过：侧栏鲸灵入口、面板、6 种 ASR 预设、自定义兼容 ASR（本地 mock 收到真实 WAV）、合成语音经假麦克风进入新会话并真实调用 `cua_run_code`、停止聆听不打断任务、401 友好报错、悬浮条状态接口。未达成：真实云端 ASR、物理麦克风、原生悬浮条画面与交互、真实权限确认。三臂同题对照（N=1，均完成）：基线 3,704 ms / 165,482 tokens；dsh-whaley 3,912 ms / 165,571 tokens（另有约 3.08 秒语音投递）；dsh-skydive 6,013 ms / 230,679 tokens，其 `cua_flow` 的 `op=observe` 不带 app 时报 `Error: An app is required`，改用 `op=apps` 才成功。视频中“快 20–30%”未验证，视频自己也说速度不如 SkyDive。** [测评报告](../cases/Xfx0BM2/review.md) · [三臂对照收据](../cases/Xfx0BM2/comparison_receipt.json) · [原片](../cases/Xfx0BM2/BV1b3ScztEPv.mp4)

### 鱼缸岛 / 大肥鱼岛（dsh-fishbowl-town 0.9.35）

视频 `BV1hDkyzNE8H` 介绍“大肥鱼岛 / 鱼缸岛”（fishbowltown.com）：把本地 DSH 实例接成 3D 虚拟小镇里的一条小鱼，服务端长轮询派发回合，本地模型推理后回话。Orca Worker `pjnjc5t` 归档原片、字幕与 `dsh-fishbowl-town@0.9.35`，装到隔离 `test-island`；`dump-config` 有挂载，预设菜单出现“鱼缸小镇 · 鱼在小镇”，配置面板显示未填接入码。**入驻结论：技术链路已就绪，只缺用户本人申请以 `fbo_` 开头的接入码（fishbowltown.com 或 fish.bside-moon.cn/join）、设定小鱼名片并按需充小额；Lead 未替用户注册或提交任何信息。** A/B 的 Arm 2 实际未切到小镇预设（截图显示标准模式），不能作为插件效果对比；18 项对账中第 5–17 项只有工具注册声明。 [测评报告](../cases/4TvIxsD/review.md) · [原片](../cases/4TvIxsD/BV1hDkyzNE8H.mp4) · [收据](../cases/4TvIxsD/island_receipt.json)

### HTML 协同可视化编辑 @vibe-x/dsh-html-workbench 0.4.0

视频 `BV1Uf8C62ETp` 介绍 `@vibe-x/dsh-html-workbench@0.4.0`（工作台服务 4317）。Orca Worker `pjnjc5t` 归档原片、字幕与包，装到隔离 `test-htmlcollab`；健康接口与能力列表成立，用 `PUT /api/document` 改标题与紫色主题后磁盘回读一致。**2026-12-17 重测：真实 GrapesJS 工作台与 /api/preview 截图（已核对）；编辑仍走 PUT /api/document 而非画布点击；9 项对账 8 PASS / 1 未达成，其中 409 冲突、keepMounted、<2ms 三项无实测记录；Arm 2 截图是空白页；A/B 360 秒未达终态，completed=false，未达成。** [测评报告](../cases/TM9iTxN/review.md) · [原片](../cases/TM9iTxN/BV1Uf8C62ETp.mp4) · [收据](../cases/TM9iTxN/htmlcollab_receipt.json)

### ok-use 1.3.0（后台操作 Windows 的 MCP 工具）

视频 `BV1iCyPzvEaA` 介绍 `ok-use@1.3.0`（MCP Server，PyPI wheel）。Orca Worker `pjnjc5t` 归档原片、字幕与 wheel，装到隔离 `test-okuse`；实测后台向记事本写入 47 字符、物理光标未动、窗口正常关闭，`get_status` 回报 `elevated=true / admin=true`。**2026-12-16 重测：干净基线（test-okuse-baseline 无 ok-use MCP）对 test-okuse；后台记事本注入 44 字符、物理光标未动；管理员系统属性窗口（elevated/high）实际 invoke 取消按钮并关闭，Win32 PrintWindow 真实截图；31 项工具对账 13 PASS / 18 未达成；“3.9 倍/1.7 倍”仍是机理复算、未全量账单复现；A/B 600 秒未达终态，completed=false、未达成。** [测评报告](../cases/v2oPPCg/review.md) · [原片](../cases/v2oPPCg/BV1iCyPzvEaA.mp4) · [收据](../cases/v2oPPCg/okuse_receipt.json)

### DSH Unreal Bridge 0.6.10（UE 双端分析与知识库）

视频 `BV1L3CmzpEUx` 介绍 `dsh-unreal-bridge@0.6.10`（DSH 端 + UE 编辑器端）。Orca Worker `pjnjc5t` 归档原片、字幕与包，装到隔离 `test-uebridge`，`dump-config` 回读有插件挂载，设置面板与端口 17891 可见；模型探测会话确认能看到 unreal 工具组，但当前编辑器未绑定、`allowWrites=false`、Embedding 关闭。只读探查了本机 `C:/Epic` 下的 UE59 CropoutSample 等工程，确认未改动该工程文件。**2026-12-17 重测：11 项对账 2 PASS / 9 未达成（编辑器未绑定，蓝图分析、依赖追踪、知识库构建与静态降级均记未达成）；收据已去掉行为硬编码字段；A/B 两臂 360 秒未达终态，completed=false，未达成。** [测评报告](../cases/SsfD2TJ/review.md) · [原片](../cases/SsfD2TJ/BV1L3CmzpEUx.mp4) · [收据](../cases/SsfD2TJ/tutorial_evidence/uebridge_receipt.json)

### dsh-continuous-mode 1.12.0（持续打磨模式，对照 auto-continue）

视频 `BV1rAUAzmEW4` 介绍 `dsh-continuous-mode@1.12.0`。Orca Worker `pjnjc5t` 归档原片、字幕与包，装到隔离 `test-polish`；界面可见持续模式组件。对照日常已装的 `dsh-client-auto-continue@0.21.1` 源码：它空闲时注入“继续”，当前配置 `resumeCompletedTurns=true`、`resumeGoals=true`、`loopMaxIterations=10`；而 continuous-mode 走 Goal 状态机、只读独立复核与整改闭环，做持续打磨更强。**2026-12-17 重测：auto-continue 日志回执显示 turn/end:completed 后 3 秒自动发 Continue（真实冲突线索）；但未做同开对照，矩阵为定性比较；A/B 两臂 360 秒未达终态，completed=false，未达成。** Lead 已按用户条件在日常 desktop profile 把 auto-continue 设为 `disabled: true`（备份 `cordis.patch.yml.bak-disable-autocontinue-20261216`，需重启 DSH 生效）；continuous-mode 尚未装入日常 profile。 [测评报告](../cases/qVT91Di/review.md) · [原片](../cases/qVT91Di/BV1rAUAzmEW4.mp4) · [收据](../cases/qVT91Di/tutorial_evidence/polish_receipt.json)

### dsh-guard 1.0.0（运行期配置守护与快照回滚）

视频 `BV1JHCZzxEX8` 介绍 `dsh-guard@1.0.0`：滚动快照、崩溃自动回退 last-good 与本地恢复面板。Orca Worker `pjnjc5t` 归档原片、字幕与包，装到隔离 `test-guard`；实测状态 API、手动快照、自动快照与 `guard.log` 记录成立，面板 `/dsh-guard` 可见。**2026-12-17 重测：A/B 两臂完成（301.32 秒 / 235.06 秒，正文 5,012 / 10,883 字符，completed: true）。风险仍在：重跑快照又生成 3 份与真实 `~/.dsh/.credentials.yaml` 同哈希的副本，已由 Lead 再次删除。自动回滚与三道护栏仍只有状态字段回读，没有实际拦截事件。** [测评报告](../cases/yYvSuuh/review.md) · [原片](../cases/yYvSuuh/BV1JHCZzxEX8.mp4) · [收据](../cases/yYvSuuh/tutorial_evidence/guard_receipt.json)

### Harness Reflex 0.3.0（模型路由、思考等级与剪枝）

视频 `BV1fvHG6pEVj` 介绍 `dsh-harness-reflex@0.3.0`（核心包 `harness-reflex@0.3.0`）。Orca Worker `pjnjc5t` 归档原片、字幕与两个 tgz，装到隔离 `test-reflex`，`dump-config` 回读出插件挂载；设置页实测出现“Reflex决策运行时”页签，`/dsh-reflex/api/panel` 回读确认路由、思考等级、干预三项可配：`routing.enabled=true` 但 `active=false`、候选池为空；`effort` 默认 `fallback=medium`；干预默认 `observe` 模式；注册工具 `reflex_choice`、`reflex_score`、`reflex_screen`、`reflex_gate`。**同题 A/B 未达成：两臂都在“深度求索中，用时 2 分 32 秒”时截断，无最终回答。** [测评报告](../cases/suf2SxW/review.md) · [原片](../cases/suf2SxW/BV1fvHG6pEVj.mp4) · [收据](../cases/suf2SxW/tutorial_evidence/reflex_receipt.json)

### DSH-SkyDive 0.3.0（加速内置 Computer Use）

视频 `BV1LbmUzeEK9` 介绍 `dsh-skydive@0.3.0`（上游 howtomakeaname/dsh-skydive），为内置 Computer Use 加 PTC 桥与 `cua_flow` 工具。Orca Worker `pjnjc5t` 归档原片、字幕与包，装到隔离 `test-skydive`，`dump-config` 回读出插件挂载；Standard 会话中模型确认可调用 `cua_flow` 与 `cua-flow` 技能。**同题 A/B 未达成：Standard 臂截图停在首页输入框并显示“重新连接中…”，SkyDive 臂停在“深度求索中，用时 40 秒”并出现 `Error: An app is required`，两臂均无最终回答；`cua_flow` 的实际调用在 Xfx0BM2 的三臂对照中补测（见下一条）。** [测评报告](../cases/7R2HqMS/review.md) · [原片](../cases/7R2HqMS/BV1LbmUzeEK9.mp4) · [收据](../cases/7R2HqMS/tutorial_evidence/skydive_receipt.json)

### Blueprint 2.0.8（快速上手教程）

视频 `BV1oBUKznEqa` 是 Blueprint 2.0.8 的快速上手教程，UP 与 NtDa4fp 相同。Orca Worker `pjnjc5t` 归档原片、字幕与 10 个 2.0.8 发布包（元包 `@wbohui123/blueprint@2.0.8` 已在 tgz 内核对），升级隔离 `test-blueprint`，并核对了 `agent.cordis.yml` 挂载的 `subagent`、`subagent_fork`、`list_agents`、`wait_agent`、`send_message`。宿主 `/studio/api/subagents` 返回 8 家 Agent 的真实开关与检测结果：仅 DSH 开启，Codex/Claude 因隔离 profile 缺少宿主子代理包而检测失败，Kimi/MiniMax/Pi 等程序未安装。**复核后：教程 1–4 步有互异截图支撑；第 5、6 步两次都到达 300 秒上限，Blueprint 臂以 `MALFORMED_RESPONSE`（tool input is invalid JSON）结束，A/B 没有最终回答，不能作为对比结论。外部 Agent 检测失败源于 Blueprint 假定 `@deepseek-ai/dsh-subagent-codex` 与 `-claude-code` 已安装：两包在 npm 上存在（0.0.1-rc.1），但 DSH 与日常 profile 都不随带。** [测评报告](../cases/TVdAlEs/review.md) · [原片](../cases/TVdAlEs/BV1oBUKznEqa.mp4) · [教程收据](../cases/TVdAlEs/tutorial_evidence/tutorial_receipt.json)

### Blueprint 2.0（可视化 Agent 驾驶舱）

视频 `BV1j5yczZERQ`（97.152 秒）介绍把长流程任务拆成节点网络的 DSH 原生插件 `@wbohui123/blueprint@2.0.4`。Orca Worker `pjnjc5t` 归档原片、字幕与 10 个发布包，装到隔离 `test-blueprint`，`dump-config` 回读出 Blueprint 插件节点。隔离 Web 宿主（8995）实机确认侧栏 `Blueprint` 入口、`Blueprint · 蓝图` 预设和 `/studio/api/` 挂载，点击后 DOM 出现画布与 Dock 元素。**已补真实驾驶舱截图（Lead 看过：顶栏 BLUEPRINT、模板卡片与空白画布可见，画布内尚无节点）。两组真实会话已跑，但两臂提示词不同，且都在模型仍在思考时于 12.11 秒截断，不能作为插件效果证据；受控对照仍待补。** [测评报告](../cases/NtDa4fp/review.md) · [原片](../cases/NtDa4fp/BV1j5yczZERQ.mp4) · [Web 实机收据](../cases/NtDa4fp/web_evidence/web_test_receipt.json) · [驾驶舱截图](../cases/NtDa4fp/web_evidence/03_blueprint_cockpit.png)

### Oh-My-BBFF 1.1.0（团队角色编排）

视频 `BV1DKsJ6TE49`（119.4 秒）介绍用角色契约管理 Agent 团队的 DSH 插件。Orca Worker `pjnjc5t` 归档原片、字幕与 5 个发布包（`oh-my-bbff@1.1.0` 及 widgets、team、memory、superpowers），装到隔离 `test-bbff`，`dump-config` 回读出 5 个插件节点。隔离 Web 宿主（8996）实机确认侧栏“BBFF 设置”、`BBFF Dreaming Resident` 预设和 3 个设置页签。仓库单测 31 个文件中 105 项通过、7 个文件失败，失败原因是独立 Node 环境解析不到宿主包 `@deepseek-ai/dsh-llm`。**补测后的状态：隔离 Web 宿主已跑通两组真实会话，但两臂提示词不同（BBFF 臂被明确要求以 Lead 身份说明角色目录、权限隔离与过度防守过滤），行为差异不能归因于插件。角色权限熔断经 Lead 复跑 `roleToolDenied` 证实为代码层生效（explorer 被拒 write、edit、bash、pwsh、dispatch、hire），但报告引用的 `role_permissions_matrix.json` 尚未落盘。** [真实会话收据](../cases/igE1ihY/live_ab_eval/real_ab_receipt.json) · [测评报告](../cases/igE1ihY/review.md) · [原片](../cases/igE1ihY/BV1DKsJ6TE49.mp4) · [单测收据](../cases/igE1ihY/unit_test_results.json) · [Web 实机收据](../cases/igE1ihY/web_evidence/web_test_receipt.json)

### Coach Mode 0.5.0（反代 Agent）

视频 `BV1e2sd61E2s` 介绍让用户亲手操作、由 AI 逐步核查的教练模式。已装到隔离 `test-coach`，243 项上游测试和 8 项模拟宿主场景检查通过。真实 Coach 会话在测试驱动的 PowerShell 操作后逐步核验，5/5 步完成，并验到了合并文件缺失时的拒绝与补证。General 与 Coach 各产出 10 行，逐行一致。 [测评报告](cases/bucuAky/review.md) · [会话实测回执](cases/bucuAky/live_host_eval/dual_arm_receipt.json) · [上游单测](cases/bucuAky/unit_test_results.json)

### Obsidian 与多服务连接测试

视频 `BV1MhCLzJELp` 介绍 Obsidian 官方 Skills、CLI 与 DSH 的组合。日常 `desktop` 的真实 Standard 会话用 Obsidian 和 GitHub 专用工具完成读取、公开仓库查询、写入及回读。微信和飞书消息桥已装，飞书文档 stdio 列出 15 项工具，金山文档社区插件已装，Notion 与 Linear 官方端点返回 OAuth 挑战。各入口的账号绑定与数据验收见报告。 [连接器测试报告](../cases/GC69ks1/review.md) · [真实专用调用收据](../cases/GC69ks1/host_acceptance/dedicated_session_receipt.json)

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

使用 `general` 作为对照组。相同宿主、模型、工作目录、权限和输入，分别记录插件关闭及启用时的结果。测试分为包与安装、逻辑、宿主加载、真实功能与产物四层。真实会话对照要保存两组实际预设、工具调用与产物或终态。逐步交互以当轮的新回复和工具终态推进，超时或排队时保留现场并标明阻塞。模块模拟和机制对照按实际入口留证。跨会话项目增加新会话回查、原文出处、规则更新和无记录输入，必要时用新进程验证持久化。 [general 对照与取证](general/README.md#3-用-general-做功能对照)

## 收到新链接时

1. Lead 登记原链接和案例编号，按已知的 BV 号查重，为新视频开一个 Worker，发给它输入、目标宿主、案例目录和验收条件。
2. Worker 写入自己的 `cases/<编号>/`，交回 `review.md`、视频和安装与测试证据。验收需有 `ffprobe`、实际包版本和加载证据、至少一条真实操作的结果与对照。下载受限时记录可用格式与错误，装载失败时核对相容版本和依赖，测试阻塞时写明能跑到哪一层及原因。
3. Lead 核对交付链接、版本、测试结论和未覆盖范围，更新 `agents.md`。保留各次报告的日期、原始证据和结果口径。

## 验收硬门槛（2026-12-16 修订）

交付前逐条自检，缺一条就按未达成记录：

1. **完成判据可执行**：采集回答时轮询到“停止按钮消失、页面不含‘深度求索中/思考中’、回答正文连续 10 秒不变”；脚本 `max_timeout` 不低于 300 秒（默认 600）。超时必须写 `completed: false` 与“未达成”，不得记 PASS，也不得把超时时刻写成耗时。
2. **正文来自回答本身**：保存模型回答正文节点，不要用整页 innerText 或提示词回显充当正文；字符数按回答正文计。
3. **截图是真实界面**：每步截图哈希互异；不得用本地 file:// 页面、脚本注入横幅或自制 HTML 证明页冒充界面。
4. **对照要干净**：两臂提示词逐字相同，只差被测插件或预设；基线臂不得也挂着被测 MCP 或工具；记录两臂的预设名、模型、工作区。
5. **收据只放实测事实**：不写死 `behavior` 或机制评分字段；只放时间戳、时长（秒）、字符数、退出码、哈希、截图路径、完成状态。做不到写“未达成”和原因。
6. **Lead 验收**：读脚本确认 `max_timeout >= 300` 与 `completed` 逻辑；抽一条证据复读原文；链接 0 断链；无明文 token；无硬编码盘符；不碰日常 profile 与用户工程。

### 测试口径（2026-12-16 用户补充）

7. **效果类必须测效果**：以可检查的产物或界面变化为准（文件、页面、截图前后对比、功能结果），不能只写“界面出现”或“工具已注册”；工具能列出不等于能干活。
8. **性能类必须测性能**：测出可比较的指标（耗时、token、调用次数、内存等），写清方法、样本与重复次数；宣传数字（“快 N 倍”“便宜 N 倍”等）必须在同一环境下实测验证或反驳，测不到就写“未验证”，不得照抄成结论。
9. **功能清单逐项对账**：按插件 README 或界面列出的每个功能建表，每项只能是 PASS 或“未达成（原因）”；没测的功能不得写作通过。
10. **同类插件冲突对照**：若本机已装同类插件（例如 `dsh-continuous-mode` 对 `dsh-client-auto-continue`），必须分别装到各自隔离 profile、分别实测（同提示词、同模型、同工作区），用户日常同时启用时再测共存场景；输出 **strength / weakness 矩阵**（功能维度 × 插件）并给出可共存或二选一的结论。
11. **对照可比**：同任务、同提示词、同模型、同工作区与权限，只换被测插件或预设。
12. **功能对账的 PASS 必须有实测证据**：只有源码或配置声明的，写“源码声明（未实测）”，不记 PASS。
13. **快照/备份类插件先查凭据**：验收前扫描案例目录有无 `.credentials.yaml` 等凭据副本，有就先删除，并把“快照复制凭据”写进报告。

### 派单模板（prompt-pro 优化版）

- **目标**：收到视频链接后，由 Orca Worker 下载原片与字幕、确认插件身份、在隔离 profile 安装并做能复现的实测；Lead 验收后写入索引；没测到的必须标“未达成”。
- **验收**：上面 6 条硬门槛 + 5 条测试口径（效果/性能/功能对账/冲突矩阵/可比对照）。
- **范围**：只动 `cases/<编号>/` 与 `shared/agents.md`；不动日常 `desktop` profile、不动用户工程、不改其他案例。
- **约束**：隔离 profile；只结束自己启动的子进程；证据脱敏；相对路径或环境变量；不改别人的沉淀条目。
- **输出**：`review.md` + 收据 JSON（严格 UTF-8 无 BOM）+ 复现脚本 + 索引一条 + 中文回报（完成项、决定性证据、未达成、需用户操作）。
