# DSH 基于 Git 的轻量级插件同步指南 (无外部插件依赖)

无需任何 LAN 局域网组网、无需安装 `dsh-plugin-dsh-sync` 守护进程、无需开放任何端口，仅依靠 Git 仓库与 DSH 原生打包工具（bundled pnpm）实现跨机插件与配置同步。

---

## 一、工作原理

1. **导出 (`export`)**：
   - 读取本机的 DSH profile（`package.json` 中的 `dependencies` 与 `bundles`，以及 `cordis.patch.yml` 中的配置项）。
   - 将插件清单与配置保存至 Git 仓库的 `profiles/<profile>/` 目录。
   - 自动过滤所有遗留的局域网同步插件条目。
2. **应用 (`apply` / `sync`)**：
   - 从 Git 仓库拉取清单。
   - 自动将对端新增的插件写入本机的 `package.json`，并将插件配置合并入本机的 `cordis.patch.yml`。
   - 调用 DSH 自带的便携运行时 `pnpm.mjs` 执行 `install`，自动从 npm 下载安装依赖。
   - 重启或刷新 DSH 即可直接生效。

---

## 二、使用命令

工具已内置在 `dsh-sync-kit` 中：

### 1. 在有插件的电脑上（源电脑）
安装好插件或调整好配置后，一键导出并推送到 Git：
```powershell
node dsh-git-plugin-sync.mjs export --commit --push
```
*如需同时同步 web profile，追加参数：`--profile all`*

### 2. 在另一台电脑上（目标电脑）
拉取 Git 仓库并自动安装对齐插件：
```powershell
node dsh-git-plugin-sync.mjs sync
```
*这会自动执行 `git pull --rebase`，修改 `package.json`，并调用 DSH 自带的 pnpm 完成依赖安装。*

### 3. 查看当前同步状态与差异
```powershell
node dsh-git-plugin-sync.mjs status
```
*会显示本机已安装的插件与 Git 仓库中记录的插件差异。*
