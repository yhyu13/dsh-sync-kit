# dsh-sync-kit

DSH 双机同步的最小交付包：第二台机器 `git clone` 一次，就能拿到安装 / 放行 / 配对清单和两条可判定验收闸，不用手工拷文件。

- 插件口径：`dsh-plugin-dsh-sync` **0.10.25**（npm 上的精确版本，上游仓库 `YarXVI/dsh-plugin-dsh-sync`，MIT）。
- 本仓库不复制插件源码，只记录安装路径与验收方式；源码与版本以 npm 包为准。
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
| `dsh-sync-acceptance.mjs` | 产物闸：字节数、行数、编码/BOM、关键内容 | 改过本仓库文件后跑 |

## 两条闸（都不需要第二台机器）

顺序有要求：**先按第 1 节装好插件并重启 DSH，再跑测试**。四套测试直接加载 `~/.dsh/profiles/desktop/node_modules/dsh-plugin-dsh-sync` 里的源码；没装插件时 `verify-all` 会直接报「找不到插件源码」并以 `2` 退出，不会假装跑过。

```powershell
node .\dsh-sync-verify-all.mjs             # 期望：合计 39/39 passed，全部通过；exit 0
node .\dsh-sync-acceptance.mjs             # 期望：结果：7/7 项通过；exit 0
node .\dsh-sync-acceptance.mjs --self-test # 期望：闸有效（会 fail）；exit 0
```

三条都返回 `0` 才算这套交付本身没问题。第二条闸的 `--self-test` 会故意塞一个不存在的产物，用来证明它真的会判 fail，而不是永远打印通过。

插件不在默认位置（换了 profile 或装在别处）时，先指路再跑：

```powershell
$env:DSH_PROFILE = 'desktop'                    # 或
$env:DSH_SYNC_PKG = 'D:\path\to\dsh-plugin-dsh-sync'
node .\dsh-sync-verify-all.mjs                  # 首行会打印实际加载的「插件源码」路径
```

> 这些测试都在临时目录里自建隔离实例（各自的 home、各自的端口），不读写 `%USERPROFILE%\.dsh` 下的真实数据，跑测试不会影响正在用的 DSH。

## 环境前提

| 项目 | 要求 | 依据 |
|---|---|---|
| Node.js | `>= 22.19` | 插件 `package.json` 的 `engines` |
| PowerShell | Windows PowerShell 5.1（系统自带） | 本机没有 PowerShell 7，`pwsh` 会报「无法识别」 |
| 网络 | 两台同网段（如 `192.168.1.x`），第二台能 ping 通第一台 | 发现走 UDP 组播，同步走 TCP |
| 权限 | 加防火墙规则需要管理员；其余步骤普通权限 | 第 2 节 |

## 不含什么

- 不含插件源码或 tarball。插件以 npm 精确版本安装，避免仓库里放一份会过期的副本；需要离线分发时在任一有网机器执行 `npm pack dsh-plugin-dsh-sync@0.10.25` 拿 tgz。
- 不含第一台机器的证书、密钥或 `trust.json`。配对必须在两端现场生成，复制过去无效。
- 不含自动改 `package.json` 的安装器。安装走插件自带流程，减一层自己写的脚本，少一个出错点。

## 维护约定

- 插件升级后要同步三处：本文件与主文档里的版本号、`dsh-sync-acceptance.mjs` 的 A1 断言、实测状态表的端口/状态。
- 改完任何文件先跑 `dsh-sync-acceptance.mjs`，它会拦住编码损坏（`dsh-sync-check.ps1` 必须是 UTF-8 **带 BOM**，否则 PS 5.1 按 GBK 解码中文会语法报错）。
