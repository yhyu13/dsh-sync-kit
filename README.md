# dsh-sync-kit

[![verify](https://github.com/yhyu13/dsh-sync-kit/actions/workflows/verify.yml/badge.svg)](https://github.com/yhyu13/dsh-sync-kit/actions/workflows/verify.yml)

在多台机器之间同步 DeepSeek Harness 的插件清单和配置。当前有三台机器：`desktop-qe51k9h` 是 host，`192-168-1-9` 和 `a-aaa-202611-19` 是 sub。

同步通过 Git 仓库完成。host 把本机 profile 的依赖、启用项和配置导出到 `profiles/desktop/`，其它机器执行 `sync` 拉取并应用这份清单。每台机器的安装情况记录在自己的 `machines/<机器名>.json`。

## 快速开始

在另一台机器上：

```powershell
git clone https://github.com/yhyu13/dsh-sync-kit.git
cd dsh-sync-kit
node dsh-git-plugin-sync.mjs sync
node dsh-git-plugin-sync.mjs status
```

`sync` 会执行 `git pull --rebase`，把仓库清单合并进本机 `~/.dsh/profiles/desktop/package.json` 和 `cordis.patch.yml`，再用 DSH 自带的 pnpm 安装依赖。本机找不到的 `link:` 和 `file:` 路径会被跳过；含其它平台绝对路径的配置块也会跳过，并打印 `[patch] ! skipped <id>`。

完整接入步骤见 `MACHINE-PROMPTS.md`，多机分工和提交规则见 `SYNC-POLICY.md`。

## 常用命令

```powershell
# 仅 host：导出本机插件状态并推送到仓库
node dsh-git-plugin-sync.mjs export --commit --push

# sub：拉取并应用仓库清单
node dsh-git-plugin-sync.mjs sync

# 对比本机与仓库清单
node dsh-git-plugin-sync.mjs status
```

常用参数：`--profile desktop|web|all`、`--dry-run`、`--force`、`--registry <url>`、`--vendor-tarballs`。`export --vendor-tarballs` 会把本地 `.tgz` 私有包复制到 `vendor/`，供其它机器离线安装。

## 开发中的插件

本仓库不保存插件源码。需要继续开发的插件放在它自己的 Git 仓库里，本机 profile 的依赖写成 git 链接，例如：

```json
"dsh-composer-ai": "git+https://github.com/yhyu13/dsh-composer-ai.git#<commit>"
```

`export` 会原样保留这种 git 依赖。本机用 `link:` 指向一个干净的 Git 工作副本、且当前 commit 已推到 `origin` 时，`export` 会把它改写成 `git+<remote>#<commit>`，保证其它机器装到同一个提交。有未提交改动、未推送提交或没有 `origin` 的 `link:` 会继续保存成本机路径，其它机器会跳过。

目标机运行 `sync` 或 `apply` 时由 pnpm 从该 git remote 拉取安装，需要目标机能访问 remote。`link:` 只适合单机开发，不要用它跨机。只安装不开发的插件仍用 `.tgz` 放进 `vendor/`。

## 文件说明

| 路径 | 说明 |
|---|---|
| `dsh-git-plugin-sync.mjs` | 主同步工具，支持 export / apply / sync / status |
| `profiles/<profile>/plugins.json` | 共享插件清单 |
| `profiles/<profile>/cordis.patch.yml` | 共享配置 |
| `machines/<机器名>.json` | 每台机器的角色和已安装插件记录 |
| `harness/shared/` | 所有机器共用的素材 |
| `harness/<机器名>/` | 各机器自己的产物 |
| `SYNC-POLICY.md` | 多机协作规则 |
| `MACHINE-PROMPTS.md` | 新机器接入时给 agent 的提示词 |
| `GIT-PLUGIN-SYNC-GUIDE.md` | Git 同步原理和命令说明 |
| `dsh-git-plugin-sync.test.mjs` | Git 同步工具单元测试 |
| `NOTICE.md` | 第三方归属和许可证说明 |

仓库还保留早期的局域网同步方案。`plugin/` 是 `dsh-plugin-dsh-sync@0.10.25` 的原样副本，上游仓库为 `YarXVI/dsh-plugin-dsh-sync`，MIT 许可；`dsh-sync-peer-setup.md`、`dsh-sync-check.ps1`、`dsh-sync-*.mjs` 和 `dsh-sync-daily.*` 属于这套旧流程。需要旧方案或复现旧行为时再使用。

## 验收

在仓库根目录执行：

```powershell
node .\dsh-sync-verify-plugin.mjs
node .\dsh-sync-verify-all.mjs
node .\dsh-sync-acceptance.mjs
node .\dsh-sync-acceptance.mjs --self-test
node --test .\dsh-sync-machine.test.mjs
node --test .\dsh-sync-multimachine.test.mjs
node --test .\dsh-git-plugin-sync.test.mjs
```

前四项对应旧版插件副本、端到端链路和产物闸；最后三项是机器档案和 Git 同步单元测试。CI 工作流 `.github/workflows/verify.yml` 会在 Windows runner 上运行以上全部命令。旧版测试加载 `plugin/` 时可以用环境变量 `DSH_SYNC_PKG` 指向仓库内的副本。

## 注意事项

- `dsh-sync-check.ps1` 必须保持 UTF-8 with BOM，否则 Windows PowerShell 5.1 会按 GBK 解析中文并报语法错误。
- 运行 `sync` 时如果 DSH 正在运行，脚本会提示先关闭或完成后重载窗口，避免 DSH 退出时覆盖刚写入的配置。
- `dsh-sync-daily.cmd` 和 `dsh-sync-daily.ps1` 是旧版本机计划任务入口，运行 `dsh-sync-machine.mjs update --commit --push`，不是 Git 插件同步；新机器不要照它配置。
- 仓库已经公开，`machines/` 和 `dsh-sync-peer-setup.md` 里有设备名、`deviceId` 和历史局域网地址。继续公开前先确认这些信息可以保留。

## 维护约定

- 只有 host 运行 `export`；其它机器只运行 `sync`，不要改 `profiles/`。
- 每台机器只改自己的 `machines/<机器名>.json` 和 `harness/<机器名>/`。
- 任何 `git push` 前先给用户看改动并确认。
- 插件升级后，旧版 `plugin/` 副本、哈希清单、版本断言和文档版本号要同步更新。`node .\dsh-sync-machine.mjs update --apply-version` 可以完成这一步。
