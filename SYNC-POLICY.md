# 同步政策（agent 必读）

本文件规定三台机器怎么共享一个 git 仓库而不互相踩。凡是 agent 代跑同步，先读这一页。

## 一、角色：恰一个 host

| 角色 | 谁能写 | 能做什么 |
|---|---|---|
| `host` | 一台，默认 `desktop-qe51k9h` | 唯一可以 `export`、写 `profiles/` 的机器 |
| `sub` | 其余所有机器 | 只写 `machines/<自己>.json` 与 `harness/<自己>/` |

`export --commit --push` 会把本机状态写成三台共同的目标状态。**sub 跑它等于覆盖别人**，禁止。

`machines/<机器>.json` 是一机一文件，各写各的，git 不会冲突——这也是 sub 可以放心提交自己的档案与目录的原因。

## 二、每次 push 前必须问用户

任何 agent 不得自行把提交推到远端。流程固定：

1. 本地改动 + 提交（可以）
2. 把改动摘要给用户看：改了哪些文件、加了几行删了几行、影响哪几台
3. **用户明确说「推」之后**才 `git push`

用户没答、答得含糊、或只说了别的，都不算确认。推失败（远端已前进）也不要擅自 `--force`，先拉再问。

## 三、新设备接入：先问人，再动手

一台从没出现过的机器，agent 必须先问用户三件事，不能自己选：

1. 这台跟谁同步？（全部 / 只跟 host / 只跟某一台）
2. 它算 `host` 还是 `sub`？（已有 host 时默认 `sub`）
3. 它的本机专属插件要不要一起进 `vendor/`？

问清楚后写一份新的 `machines/<机器名>.json`，再按 `MACHINE-PROMPTS.md` 的流程装。

## 四、档案字段

| 字段 | 含义 |
|---|---|
| `role` | `host` 或 `sub` |
| `installedPlugins.dependencies` | 本机实际依赖与版本（sub 未上报时为 `null`） |
| `installedPlugins.bundles` | 本机启用的 bundle 列表 |
| `installedPlugins.manifestCommit` | 上报时对应的 git 提交号，取代旧的 `pluginVersion` |
| `installedPlugins.reportedAt` | 上报时间 |
| `installReport` | `pending` 表示这台还没上报过安装清单 |

旧的 `pluginVersion: 0.10.25` 属于已弃用的 `dsh-plugin-dsh-sync`，已移除。要判断版本，看 `manifestCommit`。

## 五、对比三台差异

```powershell
node -e "const fs=require('fs');for(const f of fs.readdirSync('machines').filter(x=>x.endsWith('.json'))){const m=JSON.parse(fs.readFileSync('machines/'+f));const d=m.installedPlugins?.dependencies;console.log(f.padEnd(28),m.role.padEnd(5),(d?Object.keys(d).length:0)+' deps',m.installedPlugins?.manifestCommit||'未上报')}"
```

差异只在 `installedPlugins` 与 `updatedAt`；`scope`、`live` 属于旧同步插件，保留只为历史对照。

## 六、禁做的事

- sub 机器跑 `export`
- 未确认就 `push`，或用 `--force`
- 改别人的 `machines/<别人>.json`
- 把 `~/.dsh` 下的凭据、token、密钥写进仓库
- 把 `harness/cases/` 这类含 `node_modules` 的目录提交进来（已 gitignore，别手工强加）

## 七、开发中的插件用 git remote 链接

- 插件源码留在它自己的 Git 仓库，不放进本仓库。
- 本机开发可以继续用 `link:` 指向本地工作副本。host 运行 `export` 时，干净且有 `origin`、当前 commit 已推到远端的工作副本会被改写成 `git+<remote>#<commit>`；有未提交或未推送改动的不会被同步。
- 其它机器 `sync` 或 `apply` 时由 pnpm 通过 git remote 安装，需要目标机能访问该 remote。只安装不开发的 `.tgz` 仍放 `vendor/`。
