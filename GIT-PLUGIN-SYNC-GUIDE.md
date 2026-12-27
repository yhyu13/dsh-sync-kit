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

工具已内置在 `dsh-sync-kit` 中（Windows 可直接用 `dsh-plugin-sync.cmd`，macOS/Linux 可用 `./dsh-plugin-sync.sh`）：

### 1. 在 host 机器上
安装好插件或调整好配置后，一键导出并推送到 Git：
```powershell
node dsh-git-plugin-sync.mjs export --commit --push
```
*如需同时同步 web profile，追加参数：`--profile all`*  
*如需同时打包离线私有 `.tgz` 插件包，追加参数：`--vendor-tarballs`*

只有 host 机器可以运行 `export`。其它机器只运行 `sync`。每次 `git push` 前先得到用户确认，详见 `SYNC-POLICY.md`。

### 2. 在另一台电脑上（目标电脑）
拉取 Git 仓库并自动安装对齐插件：
```powershell
node dsh-git-plugin-sync.mjs sync
```
*这会自动执行 `git pull --rebase`，修改 `package.json`，跳过不存在的异机绝对路径，并调用 DSH 自带的 pnpm 完成依赖安装。*

### 3. 查看当前同步状态与差异
```powershell
node dsh-git-plugin-sync.mjs status
```
*会显示本机已安装的插件与 Git 仓库中记录的插件差异。*

---

## 三、平滑体验与常见问题规避

1. **官方源保证版本即时性**：默认固定走官方 `https://registry.npmjs.org/`，避免国内镜像源同步滞后导致版本未命中错误（如 `@vllm-sr/dsh@0.9.1`）。可通过 `--registry <url>` 自定义。
2. **跨机绝对路径安全**：若某插件在源机器上是本地私有路径（如 `C:/Users/...`），同步器会自动检测本地可达性，若目标机器缺少该路径会自动跳过并警告，绝不会导致整个 `pnpm install` 失败。
3. **私有插件离线同步**：源端运行 `export --vendor-tarballs` 可将本地私有 `.tgz` 自动归档至 `vendor/` 随 Git 同步，目标机器可直接便携安装。
4. **配置块按平台跳过**：`cordis.patch.yml` 里含异机绝对路径的块，`apply` 不再照搬，而是跳过并打印 `[patch] ! skipped <id>`（如 Windows 的 `C:\...python.exe` 或 `C:/Users/.../SELF.md`）。同一块在它自己的平台上仍会正常合并：判定依据是当前 `process.platform`，Windows 块只在 `win32` 生效，`/Applications`、`/usr`、`/home` 等 POSIX 块只在非 Windows 生效。

---

## 四、开发中的插件用 git remote 链接

本仓库不保存插件源码。需要继续开发的插件放在它自己的 Git 仓库里，依赖写成 `git+https://...#<commit>` 这样的 git 链接；`export` 原样写入清单，其它机器 `sync` 或 `apply` 时由 pnpm 通过 git 拉取安装。目标机需要能访问该 remote。

本机用 `link:` 指向本地 Git 工作副本时，只要工作区干净、有 `origin` 且当前 commit 已推到远端，`export` 会自动改成 `git+<remote>#<commit>`。有未提交或未推送改动的工作副本继续保持 `link:`，不会被悄悄同步；这类本机路径在其它机器上会被跳过。

只安装不开发的插件仍然打包成 `.tgz` 放 `vendor/`，由 `export --vendor-tarballs` 处理。
