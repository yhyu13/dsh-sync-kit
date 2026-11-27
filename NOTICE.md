# 第三方代码归属

`plugin/` 目录是 `dsh-plugin-dsh-sync` 0.10.25 的完整原样副本，用于第二台机器离线安装。

| 项目 | 值 |
|---|---|
| 包名与版本 | `dsh-plugin-dsh-sync@0.10.25` |
| 上游仓库 | https://github.com/YarXVI/dsh-plugin-dsh-sync |
| 作者 | YarXVI |
| 许可证 | MIT，全文见 `plugin/LICENSE` |
| 取件方式 | 本机 `~/.dsh/profiles/desktop/node_modules/dsh-plugin-dsh-sync`（由 npm 安装） |
| 逐文件指纹 | `plugin-manifest.sha256`，58 条 SHA-256 |

约束：

- 本仓库不修改 `plugin/` 内任何文件。升级插件时用 `node dsh-sync-verify-plugin.mjs --write` 重新生成清单，并同步 `dsh-sync-acceptance.mjs` 里 A8 的版本断言。
- MIT 要求保留版权与许可声明，`plugin/LICENSE` 随副本一起分发，不要删除。
- `plugin/` 以外的一切（清单、脚本、测试）由本仓库自行维护，不属于上游。
