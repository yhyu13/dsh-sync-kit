# machines/ · 每台机器一份设置

这个目录解决两个问题：

1. **多台机器的插件副本可能不同**：`plugin/` 是发布基准，但每台机器实际装的可能不是同一版。谁更新的、更新到哪一版，记在各自的档案里，避免一台旧机器把新版本覆盖回去。
2. **同步范围是每台机器自己的事**：哪些集同步、哪些条目同步，存在本机 `~/.dsh/dsh-sync/sync-settings.json`，从不进 git。档案只记录「这台机器选了什么」，方便换机、复盘和让另一台照着配。

## 文件命名

`machines/<machine>.json`，`<machine>` 由显示名转成小写短横线（`DESKTOP-QE51K9H` → `desktop-qe51k9h`）。一台机器一个文件，**不要手改别人的文件**，两台机器同时提交也不会互相覆盖。

## 字段

| 字段 | 含义 | 谁写 |
|---|---|---|
| `machine` | 文件名里的短名 | `init` 自动生成 |
| `label` | 显示名，默认取插件 `device.json` 的设备名 | `init --name` |
| `deviceId` | 插件身份 ID，配对时用 | 自动从 `~/.dsh/dsh-sync/device.json` 读取 |
| `profile` | DSH profile，默认 `desktop` | `init --profile` |
| `pluginPath` | 本机插件安装目录；存 `~` 不泄漏用户名 | `init` / `update` |
| `pluginVersion` | 本机实际安装的版本 | `init` / `update` |
| `role` | `host` 或 `sub`，对应第 9 节的方向选择 | `init --role` |
| `scope.sets` | 这台机器要同步的集（`sessions`、`profile` 等） | `scope` |
| `scope.items` | 集内按条目挑选的结果；空对象=整集 | `scope --items` |
| `live` | 面板设置快照：角色、实时同步、清理策略；`null`=还没捕获 | `init` / `scope --capture` |
| `notes` | 自由备注 | 手改 |

## 常用命令（在仓库根目录）

```powershell
node .\dsh-sync-machine.mjs list      # 看所有机器
node .\dsh-sync-machine.mjs init      # 建立本机档案
node .\dsh-sync-machine.mjs scope     # 交互选同步范围，写入正在运行的插件
node .\dsh-sync-machine.mjs scope --capture  # 只把面板当前状态记进档案，不改插件
node .\dsh-sync-machine.mjs status    # 本机版本 + 面板状态 + 对端
```

`update --commit` 在没有实质改动时会直接返回 0，不制造空提交。

`scope` 会把选择同时写到两处：本机运行中的插件（`set-sets`，立即生效）和本档案（下次回车默认就是这套）。它不会修改 `plugin/`，也不会提交 git。

## 注意

- 档案里的 `deviceId`、设备名对本仓库之外的人是环境信息；仓库转公开前先决定是否保留。做法与第 7 节相同：删掉具体值，只留字段。
- `pluginVersion` 只增不减。要让一台机器回退版本，必须显式 `update --force`，且 `planUpdate` 会先列出其他机器的更高版本。
