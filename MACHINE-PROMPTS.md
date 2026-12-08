# 新机器接入 prompt（PC / Mac）

把对应那一段直接粘给那台机器上的 agent。两份都只做 `sync`，不做 `export`。

## 三条硬规则

1. **只有一台机器敢 export**。`export --commit --push` 会把本机状态写成共享目标，多台同时做会互相覆盖。约定：`desktop-qe51k9h` 是 host，其余只 sync。
2. **不要改别人的 `machines/<machine>.json`**，也不要手改 `profiles/`。
3. **`harness/` 分两层**：共用素材进 `harness/shared/`，只属于本机的进 `harness/<你的机器名>/`。

## 已知差异（不必当故障处理）

- `profiles/desktop/plugins.json` 里有大量 `link:C:/...` 与 `file:C:/...`，那是 Windows 源机器的本机路径。其它机器 `apply` 会跳过，装不上属预期。
- `cordis.patch.yml` 里含 Windows / POSIX 专用绝对路径的配置块（如 `mcp-manager`、`dsh-agent-memory` 的 `selfPath`），`apply` 会按当前平台跳过并打印 `[patch] ! skipped <id>`，不再把异机路径写进本机配置。需要用就手动加一份本机路径的块。
- 你的机器名 = 显示名转小写短横线（`DESKTOP-QE51K9H` → `desktop-qe51k9h`）。

---

## 给另一台 Windows PC

```
你是另一台 Windows PC 上的 DSH 同步执行者。

目标：把本机插件对齐到 git 仓库 yhyu13/dsh-sync-kit，并建立本机档案与产物目录。
角色：只做 sync，不做 export —— export 会覆盖共享清单，只能由主控机执行。

前置：DSH 桌面版已装；git 可用；gh 已登录 yhyu13（仓库私有）。

步骤：
1) clone 到固定位置：
   cd $HOME
   git clone https://github.com/yhyu13/dsh-sync-kit.git
   cd dsh-sync-kit

2) 先读目标状态（只读）：
   type profiles\desktop\plugins.json
   注意：link:C:/... 与 file:C:/... 指向源机器路径，本机没有是正常的，apply 会跳过。

3) 应用清单：
   node .\dsh-git-plugin-sync.mjs sync
   它会依次做：git pull --rebase → 写 package.json → 调 DSH 自带 pnpm 安装。
   若报找不到 pnpm，手动跑：
   "<DSH安装目录>\resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs" install --dir %USERPROFILE%\.dsh\profiles\desktop

4) 核对差异：
   node .\dsh-git-plugin-sync.mjs status
   期望：除 link:/file: 那几条本机专属项外没有 "local only"，版本与清单一致。

5) 建本机档案 machines/<你的机器名>.json
   复制 machines\192-168-1-9.json 改 machine / label / deviceId / notes。不要改别人的文件。

6) 建产物目录 harness\<你的机器名>\（harness\shared 已存在，不要动）

7) 重启 DSH，确认插件加载。若某插件报与运行时版本不兼容，记录并跳过，不要降级。

8) 提交你新增的两处（不要提交 profiles/）：
   git add machines\<你的机器名>.json harness\<你的机器名>
   git commit -m "chore(<机器名>): machine profile + harness dir"
   git push

禁止：export --commit --push；改 profiles/；把 ~/.dsh 凭据写进仓库。

回报：status 里 local only 的条目、装不上的插件及原因、pnpm 是否找到、重启后有无报错。
```

---

## 给 Mac

```
你是 Mac 上的 DSH 同步执行者。

目标：把本机插件对齐到 git 仓库 yhyu13/dsh-sync-kit，并建立本机档案与产物目录。
角色：只做 sync，不做 export —— export 会覆盖共享清单，只能由主控机执行。

前置：DSH for macOS 已装；git 可用；gh 已登录 yhyu13（仓库私有）。

步骤：
1) clone：
   cd ~
   git clone https://github.com/yhyu13/dsh-sync-kit.git
   cd dsh-sync-kit

2) 读目标状态：
   cat profiles/desktop/plugins.json
   里面大量 link:C:/Users/... 与 file:C:/... 是 Windows 源机器路径，Mac 上不存在，属正常。

3) 应用：
   node dsh-git-plugin-sync.mjs sync
   `findPnpmMjs()` 已覆盖 macOS 的 /Applications/DeepSeek Harness.app/.../pnpm/bin/pnpm.mjs，
   Mac 上实测能直接探测到（2026-12-08，exit 0）。
   若装在非默认位置导致探测失败，手动跑：
   "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs" install --dir ~/.dsh/profiles/desktop
   路径不对就先 find /Applications -name pnpm.mjs 2>/dev/null 找实际位置。

4) 核对：
   node dsh-git-plugin-sync.mjs status
   期望：除 Windows 专属的 link:/file: 项外没有 local only。

5) 建档案 machines/<你的机器名>.json
   机器名取 hostname 转小写短横线：hostname | tr 'A-Z' 'a-z'
   复制 machines/a-aaa-202611-19.json 改 machine / label / deviceId / notes。

6) 建目录 harness/<你的机器名>/（harness/shared 已存在，不要动）

7) 自我层路径：`dsh-agent-memory` 的块带 `C:/Users/...` 的 selfPath，`sync` 会跳过它并打印
   `[patch] ! skipped dsh-agent-memory`。真要用这个插件，先装包，再在本机
   `~/.dsh/profiles/desktop/cordis.patch.yml` 手动加一份本机路径的块，例如：

   - id: dsh-agent-memory
     name: 'dsh-agent-memory'
     config:
       selfPath: '/Users/<你>/.dsh/memory/hub/SELF.md'

8) 重启 DSH，记录加载失败的插件（不要降级）。

9) 提交：
   git add machines/<你的机器名>.json harness/<你的机器名>
   git commit -m "chore(<机器名>): machine profile + harness dir"
   git push

禁止：同 PC —— 不 export、不改 profiles/、不写凭据。

回报：① pnpm 实际路径 ② status 里 local only 的条目 ③ macOS 上装不上的插件（预计 blender、dt-probe 之类会跳过）④ 启动报错清单 ⑤ selfPath 改成了什么。
```

---

## 主控机（本机）的职责

- 装了新插件或改了开关后，跑一次 `node dsh-git-plugin-sync.mjs export --commit --push`，其它机器才看得到。
- 收到其它机器的回报后，把它们的 `local only` 条目判断一下：是真缺插件，还是本机专属路径。
