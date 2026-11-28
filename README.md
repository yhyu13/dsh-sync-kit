# dsh-sync-kit

[![verify](https://github.com/yhyu13/dsh-sync-kit/actions/workflows/verify.yml/badge.svg)](https://github.com/yhyu13/dsh-sync-kit/actions/workflows/verify.yml)

DSH 双机同步的最小交付包：第二台机器 `git clone` 一次，就能拿到安装 / 放行 / 配对清单、插件本体和三道可判定验收闸，不用手工拷文件。

- 插件口径：`dsh-plugin-dsh-sync` **0.10.25**，完整副本在 `plugin/`（上游 `YarXVI/dsh-plugin-dsh-sync`，MIT，见 `NOTICE.md`），所以第二台不联网也能装。
- `plugin/` 不手改；58 个文件的 SHA-256 记在 `plugin-manifest.sha256`，用 `node dsh-sync-verify-plugin.mjs` 校验。
- 本仓库为 **私有**：`dsh-sync-peer-setup.md` 第 7 节含第一台机器的设备名、`deviceId`、局域网地址。

## 在第二台机器上开始

仓库是私有的，第二台要先在同一个 GitHub 账号下登录，否则 `clone` 会 404（不是网址写错）：

```powershell
gh auth login --hostname github.com --git-protocol https   # 用 yhyu13 账号登录一次
gh repo clone yhyu13/dsh-sync-kit
cd dsh-sync-kit
notepad .\dsh-sync-peer-setup.md
```

不想在第二台登录时，两条路：给这台机器配一个只读 deploy key（仓库 Settings → Deploy keys），或者把仓库转公开——转公开前必须先删掉 `dsh-sync-peer-setup.md` 第 7 节的设备名、`deviceId`、局域网地址。

然后照文档顺序做四件事：装插件（第 1 节）→ 跑自检（第 1.5 节）→ 放行防火墙（第 2 节）→ 配对（第 3 节）。每一步都有可判定的期望输出，照抄即可。

## 仓库内容

| 文件 | 作用 | 什么时候用 |
|---|---|---|
| `dsh-sync-peer-setup.md` | 安装、放行、配对、验收、已知行为、回滚 | 主文档，按节读 |
| `dsh-sync-check.ps1` | 一键自检：进程、依赖登记、状态文件、监听端口、`/hello`、网卡、防火墙、8 秒发现 | 装完插件先跑这个；普通权限 |
| `dsh-sync-e2e.mjs` | 基线链路：传输 / 删除 / 未配对拒绝（9 项） | 单独排查某段链路 |
| `dsh-sync-e2e2.mjs` | 会话与工作区：追加合并 / 分叉 / 并集（12 项） | 同上 |
| `dsh-sync-e2e3.mjs` | 凭据与模型块：只并 `*API_KEY`、只并白名单块（9 项） | 同上 |
| `dsh-sync-e2e4.mjs` | 真实发现与配对：两进程在同一网卡互相看见、6 位码一致、用发现地址同步（9 项） | 面板「配对」按钮背后的链路 |
| `dsh-sync-verify-all.mjs` | 一次跑完上面四套，汇总 39 项；缺文件或失败即非零退出 | 装完插件后的总验收 |
| `dsh-sync-acceptance.mjs` | 产物闸：字节数、行数、编码/BOM、关键内容、插件版本 | 改过本仓库文件后跑 |
| `dsh-sync-machine.mjs` | 每台机器的档案、同步范围选择、用本机安装更新 `plugin/` | 换机器、改同步范围、升级插件时 |
| `dsh-sync-machine.test.mjs` | 上面这支 CLI 的单元闸：13 项纯函数与临时目录测试 | 改过 `dsh-sync-machine.mjs` 后跑 |
| `dsh-sync-multimachine.test.mjs` | 双机 git 演练：真实 bare 远端、两台假 home，验证旧副本被拦/新副本可推/档案各记各的 | 改过 update 或机器档案逻辑后跑 |
| `machines/` | 一台机器一个 JSON，记录 deviceId、插件版本、同步范围 | 多台机器各自维护，互不覆盖 |
| `dsh-sync-daily.cmd` / `dsh-sync-daily.ps1` | 每日 06:00 的计划任务入口与脚本：先 `git pull`，再 `update --commit --push` | 装了计划任务之后它自己跑 |
| `dsh-sync-verify-plugin.mjs` | 插件副本闸：58 个文件逐个 SHA-256 对清单，版本对 `0.10.25` | 拿到克隆后先跑；升级插件后用 `update` 自动重生成清单 |
| `plugin/` | `dsh-plugin-dsh-sync@0.10.25` 原样副本，含 `LICENSE` | 离线安装的来源 |
| `plugin-manifest.sha256` | 上面那份副本的逐文件指纹 | 只由校验脚本读写 |
| `NOTICE.md` | 第三方归属、许可证、升级约束 | 升级插件前读一遍 |

## 三道闸（都不需要第二台机器）

顺序有要求：**先按第 1 节装好插件并重启 DSH，再跑引擎测试**。四套测试直接加载 `~/.dsh/profiles/desktop/node_modules/dsh-plugin-dsh-sync` 里的源码；没装插件时 `verify-all` 会直接报「找不到插件源码」并以 `2` 退出，不会假装跑过。

```powershell
node .\dsh-sync-verify-plugin.mjs          # 期望：58/58 个文件哈希一致，插件版本 0.10.25；exit 0
node .\dsh-sync-verify-all.mjs             # 期望：合计 39/39 passed，全部通过；exit 0
node .\dsh-sync-acceptance.mjs             # 期望：结果：13/13 项通过；exit 0
node --test .\dsh-sync-machine.test.mjs    # 期望：13 项全过；exit 0
node --test .\dsh-sync-multimachine.test.mjs  # 期望：1 项双机演练通过；exit 0
node .\dsh-sync-acceptance.mjs --self-test # 期望：闸有效（会 fail）；exit 0
```

四条都返回 `0` 才算这套交付本身没问题。产物闸的 `--self-test` 会故意塞一个不存在的产物，插件闸对每次改动逐文件核哈希，两者都在证明「闸会 fail」，而不是永远打印通过。

`.github/workflows/verify.yml` 在 `windows-latest` 上对每次 push / PR 跑上面全部六条，`DSH_SYNC_PKG` 指向仓库自带的 `plugin/`，不依赖本机安装。

插件不在默认位置（换了 profile 或装在别处）时，先指路再跑。`DSH_SYNC_PKG` 指包根目录或它的 `src` 目录都可以：

```powershell
$env:DSH_PROFILE = 'desktop'                       # 或
$env:DSH_SYNC_PKG = 'D:\path\to\dsh-plugin-dsh-sync'
node .\dsh-sync-verify-all.mjs                     # 首行会打印实际加载的「插件源码」路径
```

仓库自带的副本也能直接拿来跑这 39 项，不必先装：

```powershell
$env:DSH_SYNC_PKG = '.\plugin'
node .\dsh-sync-verify-all.mjs                     # 首行显示加载的是克隆里的 plugin\src
```

三种指法（默认安装位置、包根目录、`src` 目录）都在交付前跑过，均为 39/39。

> 这些测试都在临时目录里自建隔离实例（各自的 home、各自的端口），不读写 `%USERPROFILE%\.dsh` 下的真实数据，跑测试不会影响正在用的 DSH。

## 环境前提

| 项目 | 要求 | 依据 |
|---|---|---|
| Node.js | `>= 22.19` | 插件 `package.json` 的 `engines` |
| PowerShell | Windows PowerShell 5.1（系统自带） | 本机没有 PowerShell 7，`pwsh` 会报「无法识别」 |
| 网络 | 两台同网段（如 `192.168.1.x`），第二台能 ping 通第一台 | 发现走 UDP 组播，同步走 TCP |
| 权限 | 加防火墙规则需要管理员；其余步骤普通权限 | 第 2 节 |

## 不含什么

- 不含第一台机器的证书、密钥或 `trust.json`。配对必须在两端现场生成，复制过去无效。
- 不含自动改 `package.json` 的安装器。安装走插件自带流程，减一层自己写的脚本，少一个出错点。
- 不含 `plugin/` 的依赖安装（这份包是纯 JS，没有原生依赖，复制即可用）。

## 换机器、改范围、升级插件

这三件事都收在 `dsh-sync-machine.mjs` 里，不需要手改文件：

```powershell
node .\dsh-sync-machine.mjs init      # 建立本机档案 machines\<机器名>.json
node .\dsh-sync-machine.mjs scope     # 交互选哪些集/条目，立即应用到运行中的插件
node .\dsh-sync-machine.mjs status    # 本机版本、面板端口、对端
node .\dsh-sync-machine.mjs update    # 用本机安装覆盖 plugin/ 并重生成清单
```

- **每台机器一份设置**：`machines/<机器名>.json` 各写各的，不会互相覆盖；真正的同步范围仍在 `~/.dsh/dsh-sync/sync-settings.json`，不进 git。
- **选择要问人**：`scope` 无参数时逐项列出当前集，等你输入编号；`--items sessions=proj/a` 可以细到条目。
- **更新有闸**：`update` 不会让旧版本覆盖新版本，也不会让一台机器覆盖另一台已记录的更高版本；要回退必须 `--force`。
- **只改本机不改别人**：`update` 只动 `plugin/`、清单、本档案和（加 `--apply-version` 时）文档版本号，不改其他机器的档案。

## 每天自动更新

`dsh-sync-daily.cmd` 是计划任务的入口，`dsh-sync-daily.ps1` 是它真正跑的脚本。顺序不能反：先 `git pull --ff-only` 拿对端推上来的东西，再 `update --commit --push` 把本机安装写回 `plugin/` 并推上去。反过来的话，本机旧副本会先生成一个提交，把对端刚推的新版本顶掉。

在这台 Windows 上注册（当前用户、不需要管理员）：

```powershell
$kit = 'C:\Users\yuhang\Documents\deepseek-harness\default-workspace\dsh-sync-kit'
$action   = New-ScheduledTaskAction -Execute "$kit\dsh-sync-daily.cmd" -WorkingDirectory $kit
$trigger  = New-ScheduledTaskTrigger -Daily -At '06:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
              -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) `
              -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" `
              -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'dsh-sync-daily' -Action $action -Trigger $trigger `
  -Settings $settings -Principal $principal -Force
```

- **日志**：`logs/dsh-sync-daily.log`（每行带时间戳），`logs/dsh-sync-daily.out.log` 留 PowerShell 原始输出。两个都被 `*.log` 忽略，不进仓库。
- **`StartWhenAvailable`**：06:00 机器睡眠或关机时，唤醒后补跑一次，不会整天跳过。
- **Interactive 登录类型**：`git push` 走的是你的用户凭据，必须在你已登录的会话里跑；换成服务账号会推不上去。
- **只在这台 `.ps1` 里 pin 了 UTF-8**：`node` 输出 UTF-8，PS 5.1 默认按 GBK 解码会把中文写成乱码。改脚本时别删掉那两行。
- 手动跑一次：`schtasks /run /tn dsh-sync-daily`；看下次时间：`schtasks /query /tn dsh-sync-daily /fo LIST`；不想要了：`schtasks /delete /tn dsh-sync-daily /f`。
- **macOS / Linux 不适用**：那两个文件是 Windows 计划任务入口。其他平台用 `crontab -e` 写 `0 6 * * * cd <kit> && git pull --ff-only && node dsh-sync-machine.mjs update --commit --push`。

## 维护约定

- 插件升级后要同步四处：`plugin/` 副本、`plugin-manifest.sha256`（`node dsh-sync-verify-plugin.mjs --write`）、`dsh-sync-acceptance.mjs` 里 A8 的版本断言、本文件与主文档里的版本号。`node .\dsh-sync-machine.mjs update --apply-version` 会一次做完这四处。
- 改完任何文件先跑 `dsh-sync-acceptance.mjs`，它会拦住编码损坏（`dsh-sync-check.ps1` 必须是 UTF-8 **带 BOM**，否则 PS 5.1 按 GBK 解码中文会语法报错）。
- 改完 `plugin/` 一定跑 `dsh-sync-verify-plugin.mjs`：副本与清单不一致时它 exit 1，避免把改过的插件当官方版本发出去。
