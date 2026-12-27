# machines/ · 每台机器一份记录

这里记录每台机器的角色和已经上报的插件清单，方便对比三台机器的安装差异，也方便换机后恢复。

## 文件命名

每台机器一个文件：`machines/<machine>.json`。文件名由显示名转成小写短横线，例如 `DESKTOP-QE51K9H` 对应 `desktop-qe51k9h`。只改自己的文件，不要改别人的。

## 字段

| 字段 | 含义 |
|---|---|
| `machine` | 机器短名，与文件名一致 |
| `label` | 显示名 |
| `deviceId` | 旧版设备同步插件的设备标识 |
| `profile` | DSH profile，默认 `desktop` |
| `role` | `host` 或 `sub`，当前约定恰好一台 host |
| `installedPlugins` | 该机器上报的安装快照，包含 `reportedAt`、`manifestCommit`、`dependencies`、`bundles`；未上报时为 `null` |
| `installReport` | `pending` 表示还没上报，`reported` 表示已上报 |
| `updatedAt` | 档案最后修改时间 |
| `pluginPath`、`scope`、`live` | 旧版局域网同步插件留下的历史字段，Git 同步不依赖 |

## 常用命令

Git 同步工具：

```powershell
node dsh-git-plugin-sync.mjs status
node --test .\dsh-git-plugin-sync.test.mjs
```

旧版局域网同步工具仍然保留：

```powershell
node .\dsh-sync-machine.mjs list
node .\dsh-sync-machine.mjs status
```

`dsh-git-plugin-sync.mjs export --commit --push` 只能由 host 运行。其它机器只运行 `sync`。每次 `git push` 前先得到用户确认，规则见 `SYNC-POLICY.md`。
