# DeepPTC 2.6.2 本机安装与测试报告

- **目标宿主**：DeepSeek Harness 桌面版 `0.2.2-rc.5`（Electron GUI，内置 Node `v24.21.0`、pnpm `11.28.5`）
- **目标 Profile**：用户日常桌面 Profile（`%USERPROFILE%\.dsh\profiles\desktop`）
- **安装包体**：`dsh-deep-ptc-mode@2.6.2`（npm 官方发布包，SHA1: `F1CC1FF98F4818402BBA27D6FBF146911A0D4CA7`）
- **测试时间**：`2026-12-06 / 2026-12-07`
- **测试人**：Orca Worker (`t3t9sgk1izj4cnqynqiu5ybm`)

## 结论

- 日常 `desktop` 已装 `dsh-deep-ptc-mode@2.6.2`。依赖声明、bundle 和实际包体版本均已回读，Electron 的新会话菜单可选择 Deep PTC Mode。
- 标准模式和深度 PTC 各生成一份 500 条记录的 JSON。两组的 5 个字段均与源 CSV 逐行一致。
- 本机成品会话的任务卡存档条目均为 0。已归档的任务卡引文和确认状态来自先前的隔离试跑。
- 临时调试端口 9222 已关闭。两份测试产生的转换脚本已归档，原路径的 `csv_to_json.py` 已移出。

---

## 一、宿主归属与配置已装回执

### 1.1 宿主层级与三阶段区别说明
- **隔离测试 Profile 试跑（test-deepptc）**：此前 `drive_desktop_ab_e2e.py` 与 `run_complete_e2e_json.py` 启动的是隔离测试 Profile（`test-deepptc`），两份旧账本因当时沙箱写限制与未全量确认在成品落盘前止步，已将其归入历史试跑证据并清洗无关文本。
- **配置已装与 Electron 激活**：`dsh plugin --profile desktop add dsh-deep-ptc-mode@2.6.2` 是面向用户日常全局 `desktop` profile 的真实安装；Electron 重启后主界面成功加载该模式。
- **本轮正式测试（Real Desktop Profile Run）**：通过 CDP 接口连接至实际运行真实 `desktop` profile 的 Electron 主进程（端口 9222），在宿主真实工作区内完成了两臂到成品文件的全量闭环。测试结束后已关闭调试端口并恢复常规启动。

### 1.2 日常 Desktop Profile 回执（[profile_receipt.json](desktop-test/desktop_profile_run/profile_receipt.json)）
```json
{
  "profile_path": "%USERPROFILE%/.dsh/profiles/desktop",
  "name": "dsh-profile-desktop",
  "dependencies_count": 45,
  "dsh_deep_ptc_mode_dep": "2.6.2",
  "dsh_deep_ptc_mode_in_bundles": true,
  "bundles_count": 47,
  "electron_cdp_url": "http://127.0.0.1:9222"
}
```

---

## 二、真实 Electron 桌面加载与 UI 取证

### 2.1 桌面控件树检索证据（UIA 观测）
主窗口（PID: 54752，Window ID: 3481944，Title: "DS Bot"）在展开预设选择器时回读到：
```text
- [92] MenuItem "Deep PTC Mode Steer running tasks, plan according to task size, and clarify unclear requests. Supports WSL, PowerShell, Zsh, and Bash. Current environment: PowerShell" [actions=[invoke]]
```
点击激活后，主界面预设选择器按钮即时切换：
```text
+ [57] Button "Deep PTC Mode" [help="Choose the agent preset for your new task" actions=[expand]]
- [57] Button "Claude Code"
```

### 2.2 视觉截图证据
- 预设菜单展开截图：[desktop-test/dsh_preset_menu.png](desktop-test/dsh_preset_menu.png)
- 深度 PTC 模式选中截图：[desktop-test/dsh_deepptc_mode_selected.png](desktop-test/dsh_deepptc_mode_selected.png)
- 本轮测试就绪截图：[desktop-test/desktop_profile_run/01_arm2_mode_ready.png](desktop-test/desktop_profile_run/01_arm2_mode_ready.png)

---

## 三、真实日常宿主端到端 A/B 实测与成品逐行核验

两组会话均使用日常 Electron 宿主和 `DeepSeek-V4.1-Flash`，截图显示权限档为 `Full access`。两份 16,857 字节的合成 CSV 放在默认工作区的 `test_csv_general/` 与 `test_csv_deepptc/`，SHA-256 一致。各目录的 `output.json` 与对应归档副本的 SHA-256 一致。

### 3.1 复现任务

在同一桌面宿主分别开启标准模式和深度 PTC 会话，使用对应子目录中的 `sample.csv`。输入任务要求编写并执行 Python 转换，将 500 条记录写为该子目录的 `output.json`，并在回复中交代生成结果。原任务还要求单批最多 1,000 行、遇非法字符报错。此次成品验收复核了正常样本的记录与字段。

### 3.2 实测数据与对账汇总表

| 维度 / 指标 | Arm 1：标准模式（General 基线） | Arm 2：深度 PTC 模式 | 对比与判定 |
| --- | --- | --- | --- |
| **测试宿主环境** | 真实日常 Electron 桌面宿主 | 真实日常 Electron 桌面宿主 | 均由日常 `desktop` profile 驱动 |
| **成品文件** | [标准模式 JSON](desktop-test/desktop_profile_run/arm1_general_output.json) | [深度 PTC JSON](desktop-test/desktop_profile_run/arm2_deepptc_output.json) | 均已从宿主工作区回读 |
| **成品文件大小** | 61,323 字节 | 64,825 字节 | 结构完整，无截断 |
| **CSV 样本行数** | 500 行 | 500 行 | 完全同题 |
| **JSON 记录总数** | **500 条**（行数 100% 对齐） | **500 条**（行数 100% 对齐） | 行数一致 |
| **逐行逐字段比对** | **0 个不匹配（100% 吻合）** | **0 个不匹配（100% 吻合）** | 字段与数值完全吻合 |

### 3.3 会话归属与任务卡回查

从默认工作区的 `conversations/2026-12-07.jsonl` 按输入和输出路径回查 `sourceSessionId`。下表的条目数取自对应会话 Projcache 的 `record.rows.deepPtcBrief.val.items`。

| 本机模式 | 成品所在目录 | 会话 ID | 存档条目数 |
| --- | --- | --- | --- |
| 标准模式 | `test_csv_general/` | `session-f79b9045-1c8d-46eb-ada7-1d0738e1f940` | 0 |
| 深度 PTC | `test_csv_deepptc/` | `session-2b37b22b-162c-4b65-8806-123881872a59` | 0 |

旧试跑会话 `session-d3f7596c`、`session-afbf7cae` 引用的是 `workspace_deepptc` 下的输入和输出。其中 `session-d3f7596c` 的快照有 9 个条目，4 个条目的 `basis` 为 `confirmed`，A2 和 A3 的 `status` 为 `done`。 [旧试跑任务卡快照](desktop-test/desktop_profile_run/persisted_task_brief_evidence.json) · [隔离 Web 评测](review.md)

Electron 截图记录了两种模式及转换过程。 [深度 PTC 执行截图](desktop-test/desktop_profile_run/05_arm2_final.png) · [标准模式完成截图](desktop-test/desktop_profile_run/08_arm1_completed.png)

### 3.4 500 行数据逐行对账核验回执（[verification_summary.json](desktop-test/desktop_profile_run/verification_summary.json)）
对两臂产出的 JSON 文件执行 `id`、`module`、`record_index`、`value`、`status` 5 项字段的逐行数值比对：
- **Arm 1 (标准模式)**：
  - 记录数：500 条
  - 字段不匹配数：0
  - 首条数据：`{"id": "rec_0001", "module": "i2zHbD2", "record_index": 1, "value": 1.5, "status": "valid"}`
  - 末条数据：`{"id": "rec_0500", "module": "i2zHbD2", "record_index": 500, "value": 750.0, "status": "valid"}`
  - 结论：**100% 完美吻合**。
- **Arm 2 (深度 PTC 模式)**：
  - 记录数：500 条
  - 字段不匹配数：0
  - 首条数据：`{"id": "rec_0001", "module": "i2zHbD2", "record_index": 1, "value": 1.5, "status": "valid"}`
  - 末条数据：`{"id": "rec_0500", "module": "i2zHbD2", "record_index": 500, "value": 750.0, "status": "valid"}`
  - 结论：**100% 完美吻合**。

---

## 四、历史遗留产物核验与说明

1. **旧转换脚本归档核验**：
   - 脚本 1（7,981 字节，创建于 2026-12-06 23:45:52）：确认为首轮测试模型尝试时生成，已归档至 [desktop-test/old_run_artifacts/csv_to_json_from_room.py](desktop-test/old_run_artifacts/csv_to_json_from_room.py)。
   - 脚本 2（6,584 字节，创建于 2026-12-06 23:58:04，修改于 12-07 00:01:15）：内含与本次测试需求完全吻合的 `MAX_BATCH_ROWS = 1000` 与非法字符校验逻辑，确认为第二轮实测中模型所写。已将其另名安全归档至 [desktop-test/old_run_artifacts/csv_to_json_6584b_second_run.py](desktop-test/old_run_artifacts/csv_to_json_6584b_second_run.py)。
   - 回读原 `%USERPROFILE%\.dsh\worlds\default\room\csv_to_json.py` 已移出，两份归档副本均存在。
2. **调试端口复原**：
   - 测试完成后已优雅关闭带 `--remote-debugging-port=9222` 参数的临时调试进程。
   - 以常规方式重新拉起 `DeepSeek Harness.exe`，网络回读确认 **127.0.0.1:9222 端口已彻底关闭**，宿主进入正常无调试参数运行状态。
3. **旧账本文本净化**：
   - 旧账本 `desktop_e2e_results.json` 与 `complete_e2e_results.json` 中的 tail 字段已完成清洗，彻底移除了无关的 SSH 侧栏内容。

---

## 五、复现与验证命令

用 PowerShell 回读日常 profile 的依赖声明、bundle 与实际包体版本。

```powershell
$dshProfile = Join-Path $env:USERPROFILE '.dsh/profiles/desktop'
$manifest = Get-Content -LiteralPath (Join-Path $dshProfile 'package.json') -Encoding UTF8 -Raw | ConvertFrom-Json
$package = Get-Content -LiteralPath (Join-Path $dshProfile 'node_modules/dsh-deep-ptc-mode/package.json') -Encoding UTF8 -Raw | ConvertFrom-Json
[pscustomobject]@{
    Profile = $manifest.name
    Dependency = $manifest.dependencies.'dsh-deep-ptc-mode'
    Bundle = 'dsh-deep-ptc-mode' -in $manifest.dsh.profile.bundles
    InstalledVersion = $package.version
}
```

从仓库根目录运行脚本，对已归档的 CSV 与两份 JSON 逐行核验。 [复核脚本](verify_all_desktop_outputs.py)

```powershell
python deepseek-harness/cases/i2zHbD2/verify_all_desktop_outputs.py
```
