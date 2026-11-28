# dsh-sync 插件验证存档

记录日期：2026-11-28
机器：desktop-qe51k9h（Windows，Node v22.16.0）
插件版本：0.10.25
工作目录：`C:\Users\yuhang\Documents\deepseek-harness\default-workspace`

本文件只记录**实际执行过并拿到输出**的检查。未执行的项单独列在最后一节，不并入结论。

## 一条命令复现全部结论

```bash
cd "C:/Users/yuhang/Documents/deepseek-harness/default-workspace/dsh-sync-kit"
node dsh-sync-verify-plugin.mjs                    # 58 个文件哈希
node dsh-sync-verify-all.mjs                       # 39 项端到端
node dsh-sync-acceptance.mjs                       # 13 项产物闸
node --test dsh-sync-machine.test.mjs              # 13 项单元闸
node --test dsh-sync-multimachine.test.mjs         # 1 项双机 git 演练
node dsh-sync-acceptance.mjs --self-test           # 证明闸会 fail
```

六条都应该退出码 0。任何一条非 0，说明插件文件被改过、拷过或依赖缺失。

## 1. 文件完整性

命令：`node dsh-sync-verify-plugin.mjs`

```
插件版本：0.10.25
清单条目：58  实际文件：58
结果：58/58 个文件哈希一致
```

对照文件：`plugin-manifest.sha256`

## 1.1 CI 复跑

`.github/workflows/verify.yml` 在 `windows-latest` 上对每次 push / PR 执行上面同一组命令，`DSH_SYNC_PKG` 指向仓库自带的 `plugin/`，不依赖本机安装。

| 运行 | 触发 | 结果 |
|---|---|---|
| https://github.com/yhyu13/dsh-sync-kit/actions/runs/46113938417 | PR #5 | success，52 s |
| https://github.com/yhyu13/dsh-sync-kit/actions/runs/46114223916 | push 到 main（#6） | success，无 annotation |

## 2. 端到端行为

命令：`node dsh-sync-verify-all.mjs`

```
插件源码：C:\Users\yuhang\.dsh\profiles\desktop\node_modules\dsh-plugin-dsh-sync\src

OK    基线链路（传输/删除/未配对）           9/9  (dsh-sync-e2e.mjs)
OK    会话与工作区（追加/分叉/并集）        12/12  (dsh-sync-e2e2.mjs)
OK    凭据与模型块（API_KEY/白名单块）      9/9  (dsh-sync-e2e3.mjs)
OK    真实发现与配对（面板链路）             9/9  (dsh-sync-e2e4.mjs)

合计 39/39 passed，全部通过
```

单套结果：

| 套件 | 用例数 | 结果 | 验证内容 |
|---|---|---|---|
| dsh-sync-e2e.mjs | 9 | 9/9 | 传输、逐字节一致、删除传播、未配对设备被拒 |
| dsh-sync-e2e2.mjs | 12 | 12/12 | 会话追加与分叉、工作区并集、归档/置顶只保留本机 |
| dsh-sync-e2e3.mjs | 9 | 9/9 | API_KEY 与模型白名单块合并、机器相关块不被对端覆盖、地址不串机 |
| dsh-sync-e2e4.mjs | 9 | 9/9 | 真实发现（端口 47991）、6 位配对码一致、配对后按发现地址拉取、第三台被拒 |

e2e4 关键实测值：

```
发现：A 看到 B  T4-B 192.168.1.80:62377
发现：B 看到 A  T4-A 192.168.1.80:62376
配对：两端校验码一致  240101 / 240101
同步：通过发现地址拉到文件  {"pulled":1,"errors":[]}
同步：未配对的第三台被拒  ["storages: peer does not trust this device yet"]
```

## 2.1 机器档案与双机 git 演练

| 命令 | 结果 | 验证内容 |
|---|---|---|
| `node --test dsh-sync-machine.test.mjs` | 13/13 | CLI 纯函数与临时目录：档案读写、同步范围选择、`update` 只提交自己写过的文件、`help` 退出 0、未知命令退出 2、仓库内档案 JSON 与文件名一致 |
| `node --test dsh-sync-multimachine.test.mjs` | 1/1 | 真实 bare 远端 + 两台假 home：旧副本被拦、新副本可推、档案各记各的（耗时 4910 ms） |

两套均 exit 0，无 skip。

## 2.2 闸会 fail 的证明

命令：`node dsh-sync-acceptance.mjs --self-test`

```
SELF  FAIL  文件不存在  -> nonexistent-1795844862359.md
自检：故意缺失的产物被判定 fail；其他产物 全部 pass
结果：闸有效（会 fail）
```

退出码 0。含义：产物闸不是永远打印通过，故意缺失的文件会被判 FAIL。

## 3. 验收清单

命令：`node dsh-sync-acceptance.mjs`

```
A1   PASS  20941 bytes / 444 lines / BOM=false
A2   PASS   7477 bytes / 160 lines / BOM=true
A3   PASS   5273 bytes /  96 lines / BOM=false
A4   PASS   7113 bytes / 110 lines / BOM=false
A5   PASS   5257 bytes / 105 lines / BOM=false
A6   PASS   4959 bytes / 100 lines / BOM=false
A7   PASS   3011 bytes /  75 lines / BOM=false
A8   PASS   1618 bytes /  69 lines / BOM=false
A9   PASS  34814 bytes / 812 lines / BOM=false
A10  PASS   8783 bytes / 193 lines / BOM=false
A11  PASS   2837 bytes /  46 lines / BOM=false
A12  PASS    822 bytes /  37 lines / BOM=false
A13  PASS   5817 bytes / 129 lines / BOM=false

结果：13/13 项通过
```

A2（`dsh-sync-check.ps1`）是唯一 BOM=true 的脚本，与“PowerShell 5.1 需 UTF-8 带 BOM”的约束一致。

## 4. 环境红线

| 约束 | 检查方式 | 结果 |
|---|---|---|
| 命令行通路可用 | 实际执行 `echo gate-test-1` | 输出 `gate-test-1`，通过 |
| PowerShell 脚本必须 UTF-8 带 BOM | 读取前 3 字节，比对 `EF BB BF` | `dsh-sync-check.ps1` 前 3 字节为 `ef bb bf`，7477 字节，通过 |
| 已安装包与 kit 一致 | 检查 `~/.dsh/profiles/desktop/node_modules/dsh-plugin-dsh-sync` 存在且读取 `package.json` | 存在，版本 0.10.25 |

## 5. 未验证项（不并入上面的通过结论）

1. **跨物理机**：全部用例都在同一台机器上起隔离实例，两端地址均为 `192.168.1.80`（multimachine 演练用的是本地 bare 远端）。真实两台主机之间的防火墙、网段、时钟差异未测。
2. **聊天内嵌卡片**：本会话工具集不含 `render_ui` / `a2ui`，无法产出交互式验收面板。验证结果只能以文本和文件形式呈现。
3. **长时间运行**：未做多轮反复同步的稳定性与内存观察。
4. **面板 UI 人工走查**：e2e4 调的是 `pairStart` / `pairConfirm` 的代码链路，没有在实际 DSH 界面里点击配对面板。

## 6. 结论

文件完整性与本机隔离实例的行为链路已验证通过：<u>66 项用例</u>（39 端到端 + 13 验收 + 13 单元 + 1 双机演练）加 <u>58 个文件哈希</u>，全部退出码 0；`--self-test` 另行证明产物闸会 fail。跨物理机与界面人工走查仍为空白，这两项决定了它能否称为“可交付给第二台机器”。
