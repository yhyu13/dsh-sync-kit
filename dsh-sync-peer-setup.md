# DSH 双机同步 · 对端（第二台机器）安装与配对清单

版本口径：插件 `dsh-plugin-dsh-sync` 0.10.25；第一台机器（DESKTOP-QE51K9H）已核实运行状态。
直接照抄，不需要理解原理。

---

## 0. 前置条件（两分钟确认）

- [ ] 两台机器在同一个路由器 / 同一个 Wi-Fi 下（同网段，例如都在 `192.168.1.x`）。
- [ ] 两台都能正常打开 DSH。
- [ ] 第二台能 `ping 192.168.1.80` 通。

> 说明：插件目前拿不到 DSH 的账号 ID（第一台实测 `accountId: null`），设备分组会退化为「本机随机组」。两台的分组因此不同，面板上对方可能标成「非同账号设备」。这只是标签，不影响发现与配对。

---

## 1. 在第二台机器安装插件

任选一条路线，装完都要重启 DSH。两种路线装的是同一个包 `0.10.25`，区别只是包从哪来。

### 路线 A：用克隆里的插件副本（推荐，不联网）

仓库里的 `plugin/` 就是 `dsh-plugin-dsh-sync@0.10.25` 的完整副本（58 个文件，纯 JS，无依赖）。先确认副本没坏，再装：

```powershell
node .\dsh-sync-verify-plugin.mjs
# 期望：58/58 个文件哈希一致，插件版本 0.10.25
```

然后指向克隆里的 `plugin` 目录安装：

```text
plugin_manager install_bundle target=<克隆目录的绝对路径>\plugin
```

或打开「设置 → 插件」，用插件管理器的「从本地目录安装」选到 `plugin`。

### 路线 B：上游一键安装（需要联网，装的是最新版而不是 0.10.25）

插件作者提供的官方脚本，会拉最新 Release 并执行其中的 `install.ps1`：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://yarxvi.github.io/dsh-plugin-dsh-sync/bootstrap.ps1 | iex"
```

> 本机没有 PowerShell 7，`pwsh` 命令不存在。插件 README 里写的是 `pwsh`，在你这台机器上直接跑会报「无法将 pwsh 项识别为 cmdlet」。用系统自带的 Windows PowerShell 5.1（`powershell`）。

### 不要用 npm tarball 找 install.ps1

`npm pack dsh-plugin-dsh-sync@0.10.25` 解出来的包里没有 `install.ps1`，也没有 `scripts\install-profile.mjs`——它的安装入口是 `bootstrap.ps1` 加 Release 压缩包里的脚本。想固定版本就用路线 A。

### 安装成功的判据（三条都要满足）

```powershell
(Get-Content "$env:USERPROFILE\.dsh\profiles\desktop\package.json" -Raw | ConvertFrom-Json).dependencies.'dsh-plugin-dsh-sync'
(Get-Content "$env:USERPROFILE\.dsh\profiles\desktop\package.json" -Raw | ConvertFrom-Json).dsh.profile.bundles -match 'sync'
```

期望分别输出 `^0.10.25` 与 `dsh-plugin-dsh-sync`。

```powershell
Get-ChildItem "$env:USERPROFILE\.dsh\dsh-sync"
```

期望看到 `device.json`、`sync-settings.json`、`sync.log`、`push-guard.json`。

```powershell
Get-Content "$env:USERPROFILE\.dsh\dsh-sync\sync.log" -Tail 5
```

期望有一行 `sync server listening on 0.0.0.0:<端口>`，端口每次重启会变，记下来备用。

---

## 1.5 跑一次自检（两台都跑）

配套脚本 `dsh-sync-check.ps1` 把后面几步的检查一次做完，普通权限即可：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\dsh-sync-check.ps1
```

它检查：程序是否在跑、插件依赖与 bundle 是否登记、状态文件与监听端口、`/hello` 端点是否响应、局域网地址与网络类型、入站防火墙规则是否存在、有没有第三方安全软件、8 秒内能否发现其他设备。

脚本必须保存为 UTF-8 带 BOM，否则 Windows PowerShell 5.1 会按 GBK 解码中文，直接语法报错。分发时不要用会去掉 BOM 的编辑器另存。

---

## 2. 放行防火墙（这一步不能跳）

第一台实测结论：没有任何放行规则，入站默认拒绝。也就是说 A 现在收不到任何外部连接，第二台装好了也连不进来。
Windows 没有弹过窗，实际也不会自己补规则 —— 必须手动加，且需要管理员权限。

三条已核实的前提，决定规则怎么写：

- 活动网卡是 `以太网`（192.168.1.80，默认网关 192.168.1.1），网络类型 = Private，所以 `-Profile Private` 有效，不用改成 Public。
- 防火墙 `NotifyOnListen = True`（本该在监听时弹窗），但规则始终没生成，说明弹窗被第三方安全软件接管或已被关掉。不要等弹窗。
- 本机装有腾讯电脑管家，其 RTP 服务在运行，可能形成第二道拦截。

按程序放行，而不是按端口。原因：数据传输端口每次重启 DSH 都会变，按端口写的规则下次就失效；按程序写的规则一次管住发现端口与数据端口。

管理员身份打开 PowerShell，把路径换成目标机自己的 exe 路径：

```powershell
New-NetFirewallRule -DisplayName "DeepSeek Harness LAN sync" `
  -Direction Inbound `
  -Program "C:\Users\yuhang\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe" `
  -Protocol Any -Profile Private -Action Allow
```

第二台同样执行一次，路径换成它自己的。

验证据：

```powershell
Get-NetFirewallRule -DisplayName "DeepSeek Harness LAN sync" | Select-Object DisplayName,Enabled,Direction,Action,Profile
```

期望 `Enabled: True`、`Direction: Inbound`、`Action: Allow`、`Profile: Private`。

端口口径（仅用于理解，不要拿来写规则）：

- UDP `47821` — 设备发现，组播地址 `239.255.77.77`
- TCP `<随机端口>` — 数据传输，见 `sync.log` 当前值

---

## 3. 配对

1. 两端都打开左侧栏「设备同步」面板，等对方出现（每 4 秒广播一次，通常十几秒内可见）。
2. 看不到对方就点「附近设备 → 手动添加」，填对方面板上实时显示的 `本机地址:监听端口`。不要抄文档里的端口，每次重启都会变。
3. 两端各点「配对」，各自出现一个 6 位数字。
4. 两个数字必须一致，一致后各自点「确认配对」。不一致说明中间有第三方设备，取消重来。
5. 配对写入 `%USERPROFILE%\.dsh\dsh-sync\trust.json`，之后不再需要确认。

### 本机的发现广播自检（已验证可用）

在任一台执行下面这段，能打印出对端 JSON 即说明广播正常：

```powershell
$js = @'
const dgram = require("dgram");
const s = dgram.createSocket({ type: "udp4", reuseAddr: true });
let n = 0;
s.on("message", (m) => { n++; if (n === 1) console.log(m.toString()); });
s.on("error", (e) => console.log("ERR " + e.message));
s.bind(47821, "0.0.0.0", () => {
  try { s.addMembership("239.255.77.77"); } catch (e) { console.log("join-fail " + e.message); }
  setTimeout(() => { console.log("beacons=" + n); s.close(); process.exit(0); }, 7000);
});
'@
Set-Content "$env:TEMP\sniff.js" $js -Encoding UTF8
node "$env:TEMP\sniff.js"
```

`beacons=0` 说明问题在本机广播或网卡，不在配对。

---

## 4. 验收（三个可判定结果）

- [ ] 两端面板的对方状态是「在线」，`trust.json` 里出现对方 `deviceId`。
- [ ] 点一次「立即同步」，面板里各同步集的「文件数」不再全是 0。
- [ ] 端到端测试：在 A 新建一个工作区（或改一个设置项），等 15 秒，B 上出现。

端口连通性（端口用对方面板上的当前值）：

```powershell
Test-NetConnection -ComputerName 192.168.1.80 -Port <A当前TCP端口>
```

期望 `TcpTestSucceeded : True`。这一步失败通常就是第 2 步的防火墙规则没加。

---

## 5. 已知行为（不是故障）

| 现象 | 原因 | 处理 |
|---|---|---|
| 正在聊的会话在另一端没更新 | 本机打开中的会话一律延后，避免写入序号冲突 | 关掉该会话或重启 DSH 后再看 |
| 改了配置/模型设置，另一端没变 | 配置文件被运行中的 DSH 以内存态回写 | 等一轮同步后再重启 DSH |
| 某个文件一直不传 | 单文件上限 48MB | 日志里会有 `too-large` |
| 某插件在另一台没生效 | `node_modules` 里的原生二进制不传 | 在目标机执行一次依赖安装 |
| 两端都改了同一文件 | 按修改时间新者胜；会话则存冲突副本 | 面板「冲突副本」里看，需要人工合并 |
| 对方标成「非同账号设备」 | 拿不到账号 ID，分组退化为本机随机组 | 忽略，配对照常 |
| 手动地址失效 | 监听端口随机，重启就变 | 重新看日志端口，或依赖自动发现 |
| 面板能看到对方、配对却连不上 | 入站防火墙没放行 | 做第 2 步，按程序放行 |
| 加了 Windows 规则仍然连不通 | 腾讯电脑管家等第三方网络防护在拦 | 在安全管理软件里把 DeepSeek Harness.exe 加入信任 |
| 删除没同步过去 | 删除传播有四个前置条件 | 面板「冲突副本」看 `delete` 提示 |

---

## 6. 回滚 / 卸载

```powershell
$p = "$env:USERPROFILE\.dsh\profiles\desktop\package.json"
Copy-Item $p "$p.bak-before-uninstall"
# 手工删掉 dependencies 与 dsh.profile.bundles 里的 dsh-plugin-dsh-sync
Remove-Item -Recurse -Force "$env:USERPROFILE\.dsh\dsh-sync"
# 重启 DSH
```

---

## 7. 本机（第一台）当前实测状态

| 项目 | 值 |
|---|---|
| 设备名 | DESKTOP-QE51K9H |
| deviceId | 6051807ec27d22f09ed0f4965b418938 |
| 局域网地址 | 192.168.1.80 |
| TCP 同步端口 | 50744（重启会变） |
| UDP 发现端口 | 47821 |
| 运行状态 | enabled=true, running=true |
| 发现广播 | 正常，7 秒内抓到 4 个 beacon |
| 入站防火墙规则 | 缺失（无任何 DSH 规则，入站默认拒绝） |
| 活动网卡网络类型 | Private（`-Profile Private` 有效） |
| 第三方安全软件 | 腾讯电脑管家（RTP 服务运行中，可能二次拦截） |
| 已配对设备 | 无 |
| 分组 | local-6b12cdd075abe188（accountId 为空，回退本机组） |

---

## 8. 本机双实例实测（四套共 39 项，全过）

在不动真实数据的前提下，用两个隔离实例（各自的 home、各自端口、关掉发现或独立发现端口）跑完整条链路。

```powershell
node .\dsh-sync-verify-all.mjs   # 一次跑完 39 项（推荐）

# 也可单独跑某一套：
# node .\dsh-sync-e2e.mjs    基线链路 9 项
# node .\dsh-sync-e2e2.mjs   会话与工作区 12 项
# node .\dsh-sync-e2e3.mjs   凭据与模型块 9 项
# node .\dsh-sync-e2e4.mjs   真实发现与配对 9 项
```

测试直接加载插件源码，所以必须先在 1 节装好插件。首行会打印实际加载的路径；找不到时命令以 `2` 退出并提示怎么指路，不会假装跑过。装在非默认位置时用环境变量指过去（包根目录或 `src` 目录都行）：

```powershell
$env:DSH_SYNC_PKG = '<插件包绝对路径或它的 src 目录>'
node .\dsh-sync-verify-all.mjs
```

装之前也可以先验副本本身：`$env:DSH_SYNC_PKG = '.\plugin'` 再跑上面这条，同样期望 39/39。

| 检查项 | 结果 |
|---|---|
| 两端 SAS 一致 | 通过（每次随机 6 位，如 646150 / 646150） |
| 信任库写入对端 | 通过 |
| 新文件被拉到对端 | 通过，内容逐字节一致 |
| 对端改动反向拉回 | 通过 |
| 删除传播 | 通过 |
| 未配对设备 | 被拒：`peer does not trust this device yet` |
| 会话：尾部追加合并 | 通过，只增加尾部字节，不是整份重写 |
| 会话分叉：本机文件不动 | 通过，本机内容一个字节不改 |
| 会话分叉：对端版本落盘 | 通过，存到 `sessions/<项目>/<会话>/conflicts/` |
| 工作区：workspaceIds 并集 | 通过 |
| 工作区：归档 / 置顶只留本机 | 通过（刻意不同步） |
| 凭据：只并入 *API_KEY 条目 | 通过，TOKEN 类条目不跨机 |
| 模型块：只合并白名单块 | 通过，机器地址逐字节不变 |
| 发现：两个进程在真实网卡上互相看见 | 通过，192.168.1.80 上双向可见 |
| 配对：面板按钮背后的 pairStart/pairConfirm | 通过，6 位码一致、角色锁定 |
| 同步：用发现到的地址拉取 | 通过，文件落地 |

### 产物与脚本本身的验收

除 39 项引擎检查，还有两道闸检查交付物本身：

```powershell
node .\dsh-sync-verify-plugin.mjs          # 插件副本 58 个文件逐个 SHA-256 对清单
node .\dsh-sync-acceptance.mjs             # 13 项产物（字节数、行数、编码与 BOM、关键内容、插件版本、机器档案）
node --test .\dsh-sync-machine.test.mjs    # 13 项 CLI 单元闸
node --test .\dsh-sync-multimachine.test.mjs  # 1 项双机 git 演练（真实 bare 远端）
node .\dsh-sync-acceptance.mjs --self-test # 证明它会 fail
```

`--self-test` 会故意加一个不存在的产物，确认闸把它判成 fail；输出「闸有效（会 fail）」才说明这条闸可信。插件闸不需要自检用例，因为它逐文件核哈希，任何一处改动都会让对应文件报「哈希不符」。

### 两条会影响判断的时序规则

1. 文件改完要等约 2 秒才会被索引收录（`stableAfterMs`）。2 秒内改的文件，这一轮看不到，下一轮才有。
2. 删除传播要求对端有一条与墓碑内容一致的水位。对方在删除前没同步过一次相同内容，就不会跟着删，只保留旧文件。修改永远优先于删除。

### 会话分叉时你会看到什么

两端各自往同一个会话写过内容时，本机文件保持原样，对端那一版会被存成：

```text
sessions/<项目>/<会话>/conflicts/session.v*.jsonl.zstd.<设备前8位>.<时间>
```

面板里同时出现一条冲突条目。合并要人工做，插件不会替你选。

---

## 9. 远程 / VPN（不在同一个局域网）

同网段那套「自动发现 + 点配对」只在同一广播域有效。跨 VPN、跨公网必须手动加地址。

### 9.1 为什么自动发现会失效

插件用 UDP 组播 `239.255.77.77:47821` 广播自己（`discovery.js` 加入组播组后绑定 `0.0.0.0`）。组播不跨路由器、不跨 VPN 隧道，所以对面不会自动出现在面板里。但数据服务监听在 `0.0.0.0`（`transport.js`），只要 TCP 能到，就能连上。

### 9.2 只需要一个方向能通

自动同步是按角色定向的（`engine.js` 的 `runRoleCycle`）：

| 本机角色 | 它做什么 | 谁必须能连谁 |
|---|---|---|
| 主机（默认） | 把变更推给子机 | 主机 → 子机的 TCP 端口 |
| 子机 | 从主机拉取 | 子机 → 主机的 TCP 端口 |

让*能主动往外连*的那一端去连另一端，把另一端设成它要连的角色。两端都连不出去时，纯 P2P 无解。

### 9.3 按可达方向选配置

| 情形 | 怎么配 | 谁开防火墙 |
|---|---|---|
| 对方能连到你 | 你当主机，对方当子机；对方「手动添加」填你的 IP:端口，同步由对方发起 | 你（入站） |
| 你能连到对方 | 对方当主机，你当子机；你手动填对方 IP:端口 | 对方（入站） |
| 双方都不可达（各自 NAT、VPN 只出不进） | 需要隧道或中继：`ssh -R` 把对端端口映射到本机，或经一台双方都能连的服务器转发 | 隧道终点 |

第三行是机制推断，未在本仓库验证过。

### 9.4 端口与地址从哪来

- 对方的 TCP 端口：对方 `%USERPROFILE%\.dsh\dsh-sync\sync.log` 里的 `sync server listening on 0.0.0.0:<端口>`，每次重启会变。
- 地址：用*从你这端能路由到*的那个地址（VPN 分配的地址、公网地址或隧道本地端口）。不要抄本文档里的示例值。

连通性自检（把地址与端口换成对方的当前值）：

```powershell
Test-NetConnection -ComputerName <对方可达地址> -Port <对方当前TCP端口>
# 期望 TcpTestSucceeded : True
```

### 9.5 防火墙的一个坑

Windows 防火墙规则按*网络类型*生效。第 2 节写的是 `-Profile Private`，只有当那块网卡被系统判定为 Private 时才管用。VPN 虚拟网卡经常被判成 Public，规则存在也不生效。

先看类型，再决定是否放宽到 `Any`：

```powershell
Get-NetConnectionProfile | Select-Object Name,InterfaceAlias,NetworkCategory
```

本机实测（2026-11-27）：`以太网` 与 `Tailscale` 都是 Private，`以太网 3` 是 Public。

### 9.6 Tailscale 这类组网工具

两边都能装时它最省事：装好后用 `tailscale ip -4` 拿到 `100.x` 地址，按 9.3 手动添加。发现仍是关的（组播不过隧道），但 TCP 能通。本机当前 Tailscale 状态是 `NoState`（未登录），要先 `tailscale up` 并用同一账号登录。对方如果装不了或登录不了，退回 9.3 的隧道方案。

## 10. 每台机器一份设置、选同步范围、把本机更新写回仓库

`git clone` 只解决「代码到手」，不解决「这台机器和那台机器设置不同」。第 10 节把三件事分开：

| 要解决的问题 | 存哪 | 会不会进 git |
|---|---|---|
| 这台机器同步哪些集/条目 | `~/.dsh/dsh-sync/sync-settings.json`（运行中的插件读写） | 不会 |
| 这台机器装的是哪版插件、谁更新的 | `machines/<机器名>.json` | 会，一台机器一个文件 |
| 仓库里的 `plugin/` 是不是最新 | `plugin/` + `plugin-manifest.sha256` | 会，由 `update` 更新 |

### 10.1 建立本机档案（每台机器各做一次）

```powershell
node .\dsh-sync-machine.mjs init
# 期望：已写入 machines\<机器名>.json，并打印 deviceId 与本机插件版本
node .\dsh-sync-machine.mjs list
# 期望：列出所有机器；每行一个文件，重名会拒绝，加 --force 才覆盖
```

`deviceId` 直接取自 `~/.dsh/dsh-sync/device.json`，和配对用的是同一个；`pluginPath` 存成 `~/.dsh/...`，不把用户名写进仓库。

### 10.2 选同步范围（会问你）

```powershell
node .\dsh-sync-machine.mjs scope
# 打印带 [x] 的集列表，等你输入编号：1,3 / all / none / 回车保持
# 随后可再输入一个集合 id，按条目挑选（例如只同步某几个项目）
```

先在面板里调好、只想把现状落档（不改插件）：

```powershell
node .\dsh-sync-machine.mjs scope --capture
# 期望：打印「捕获当前面板状态：...」并写进本机档案
```

非交互环境用参数，结果一样：

```powershell
node .\dsh-sync-machine.mjs scope --sets sessions,workspace,profile --yes
node .\dsh-sync-machine.mjs scope --sets profile --items profile=plugins/dsh-plugin-dsh-sync --yes
```

验收：命令结束会打印「已应用：...」，并且 `node .\dsh-sync-machine.mjs status` 的「已选同步集」与之一致。选择立即写进运行中的插件（面板 `set-sets`），不用重启 DSH。

`modules` 依赖 `profile`：只选 `modules` 不选 `profile` 时插件会自动去掉 `modules`，这是引擎的保护，不是 bug。

### 10.3 选对端与方向（会问你）

```powershell
node .\dsh-sync-machine.mjs sync
# 列出对端 -> 选编号 -> 按角色建议 push/pull -> 先预演文件清单 -> 确认后执行
```

非交互：`--peer <名字或 deviceId 前 8 位> --direction pull --yes`。先跑不带 `--yes` 的一次，确认预演清单是你要的方向，再执行。

### 10.4 把本机安装更新回仓库（「更新 git 到本机最新」）

```powershell
node .\dsh-sync-machine.mjs update
# 打印：来源 / 本机版本 / 仓库版本 / 计划（copy、skip 或 block）
```

规则（都有测试）：

- 本机比仓库新 → 覆盖 `plugin/`，重生成清单，把版本写进本机档案。
- 版本相同 → `skip`，不加 `--force` 不会制造空 diff。
- 本机比仓库旧，或另一台机器档案里记着更高版本 → `block`，并列出是哪台机器领先。
- 确认要回退才加 `--force`；确认要提交再 `--commit`，要推送加 `--push`。

```powershell
node .\dsh-sync-machine.mjs update --commit --push
# 提交信息：chore(plugin): refresh vendored copy to <版本> (<机器名>)
```

版本号变了还要同步文档里的断言时加 `--apply-version`；它会改 `dsh-sync-acceptance.mjs`、`README.md`、本节文档与 `NOTICE.md` 里的旧版本号，改完仍要跑三道闸。

### 10.5 从远端拿最新

```powershell
node .\dsh-sync-machine.mjs pull
# git pull --ff-only，然后自动跑插件副本闸；快进不了会直接报错，不产生合并提交
```

### 10.6 换机器的完整顺序

想在不动第二台机器的情况下先证明「两台机器不同副本不会互相覆盖」，跑 `node --test .\dsh-sync-multimachine.test.mjs`：它会建一个临时 bare 远端和两个假 home，走完 A 推送 0.10.26 → B 拉取 → B 旧副本被拦 → B 推送 0.10.27 → A 拉取，约 4 秒。

新机器：`clone` → 装插件并重启 → `init` → `scope` → 配对 → `sync`。旧机器不需要改任何文件；`machines/` 下两台机器各一个 JSON，`git pull` 不会互相覆盖。只有当两台机器装了不同插件版本时，`update` 才会拦下来让你决定谁作为基准。
