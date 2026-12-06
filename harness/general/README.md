# General 工作流

从 `deepseek-harness/` 运行示例。将示例 URL、案例目录、插件包名和固定版本替换为本轮查证的值。短链用作收件标识，解析到 BV 号后把它写入报告。

## 1. 下载与核验视频

先用视频页和简介确认 BV 号、标题、UP 主、发布日期，记录版本介绍和源码链接所在的时间点。用 `yt-dlp` 取媒体和元数据，用 FFmpeg 合并音视频。多个分 P 需要分别记下分 P 编号和产物。

```powershell
$taskShortUrl = 'https://b23.tv/替换成实际短码'
yt-dlp --no-playlist --skip-download --print '%(id)s | %(title)s | %(uploader)s | %(webpage_url)s' $taskShortUrl

$taskVideoUrl = 'https://www.bilibili.com/video/BV替换成实际编号'
$taskCaseDir = Join-Path (Get-Location).Path 'cases/替换成案例标识'
New-Item -ItemType Directory -Path $taskCaseDir -Force | Out-Null
$taskVideoFile = yt-dlp --no-playlist --no-simulate --write-info-json --merge-output-format mp4 -f 'bv*+ba/b' -o (Join-Path $taskCaseDir '%(id)s.%(ext)s') --print 'after_move:filepath' $taskVideoUrl | Select-Object -Last 1
if ($LASTEXITCODE -ne 0 -or !$taskVideoFile -or !(Test-Path -LiteralPath $taskVideoFile -PathType Leaf)) {
    throw '视频下载未完成，检查 yt-dlp 的错误和实际输出路径'
}
ffprobe -v error -show_entries 'format=duration,size:stream=index,codec_type,codec_name,width,height' -of json $taskVideoFile
ffmpeg -v error -xerror -i $taskVideoFile -t 5 -f null -
Get-FileHash -LiteralPath $taskVideoFile -Algorithm SHA256
```

记录非零大小、时长、音视频流和 SHA-256。下载或合并失败时，先查看 `yt-dlp -F` 的可用格式和 FFmpeg 是否在 PATH，再选当前可用的清晰度。报告里写明实际格式、分 P 和失败原因。需要转写时，优先保存已有字幕，或用 `ffmpeg -i $taskVideoFile -vn -ac 1 -ar 16000 audio-16k.wav` 提取音轨，再用本机 ASR 输出时间戳并核对插件名、包名、版本。 [旧下载与转写方法](<../../DSH插件知识库/02-测试方法.md>)

## 2. 安装到对应的宿主

1. 从视频简介和上游项目交叉核对包名、npm 发布者和源码来源。记录宿主形态和版本、profile、包版本、来源链接、运行时及依赖。用包的 `engines`、`peerDependencies` 和上游 README 选择兼容版本，特别留意 preview、nightly 和 alpha 发布线。
2. 开始前记录目标 profile 的已有版本、`dependencies`、`dsh.profile.bundles` 和插件启用状态。需要更改现有 profile 时，先备份清单、锁文件、workspace 和补丁中实际存在的文件。使用隔离测试 profile 时，核对它是否带齐插件需要的宿主服务。
3. 官方插件市场和宿主自带 CLI 可处理常规安装。需要锁版本或下载通道受限时，可先拿固定版本 tarball，再从本地安装。保留 `file:` 依赖引用的 tarball。
4. 安装后逐项读回 `dependencies`、`dsh.profile.bundles`、`node_modules` 实际包和版本。按该插件要求重载或重启，记录宿主插件页、日志里的真实加载状态。市场、CLI、本地链接、发布 tarball 的安装路径都记录在报告里。

以下是历史桌面案例使用的 CLI 方式。路径从环境变量取常见安装位置。应用安装在其他位置时，先用实际程序目录定位 `dsh.cmd`。

```powershell
$taskDshCli = Join-Path $env:LOCALAPPDATA 'Programs/DeepSeek Harness/resources/runtime/cli/bin/dsh.cmd'
if (!(Test-Path -LiteralPath $taskDshCli -PathType Leaf)) {
    throw '先定位此机 DeepSeek Harness 应用自带的 dsh.cmd'
}
$taskProfile = 'desktop'
$taskPackage = '替换成实际 npm 包名'
$taskVersion = '替换成与宿主兼容的版本'
$taskSpec = "$taskPackage@$taskVersion"

& $taskDshCli --version
npm view $taskPackage dist-tags --json
npm view $taskSpec repository engines peerDependencies dist --json
& $taskDshCli plugin --profile $taskProfile add $taskSpec
if ($LASTEXITCODE -ne 0) { throw '安装命令失败，查看 CLI 日志' }
```

走本地包时，在案例目录执行 `npm pack $taskSpec --ignore-scripts --json`。核对输出的 `integrity` 与 `npm view $taskSpec dist.integrity` 一致，并查看包内 `package.json`、入口和安装说明。用 `& $taskDshCli plugin --profile $taskProfile add "file:$taskTarball"`，其中 `$taskTarball` 是这个包的绝对路径。若 CLI 仅完成依赖安装，按上游说明注册 bundle。回滚时用该插件的卸载入口或恢复本次备份并同步依赖，再复查原有插件是否正常加载。 [旧版安装记录](<../../DSH插件知识库/01-安装方法.md>) · [版本、运行时和宿主常见故障](<../../DSH插件知识库/03-坑位清单.md>)

## 3. 用 general 做功能对照

把 `general` 写为通用编程 Agent 的基线标识。宿主有同名预设时选它，否则使用宿主的默认编程 Agent，并记录实际预设与 profile。

固定宿主、模型、工作目录、权限、输入和通过条件，先在插件关闭的 `general` 会话记录输出，再在启用插件的同设置新会话复跑。插件要求专用 profile、agent 或后台服务时，保留原生基线并记录差异。宿主启动、模型连通、组件启用及真实对照分别注明证据。

| 层 | 检查 | 证据 |
| --- | --- | --- |
| L1 包与安装 | 版本与完整性、入口文件、依赖和 bundle | 包哈希、清单、安装日志 |
| L2 逻辑 | 官方自测或最小工具调用，包含一个故障输入 | 测试数、退出码、返回值，注明真宿主或桩环境 |
| L3 宿主 | 打开面板、实际调用工具或读取已注册的宿主路由 | 带版本的插件页、运行日志、截图或调用结果 |
| L4 功能与产物 | 跑完整用户操作，核对产物和失败分支 | 文件字节数与内容、时长、数据库行数或带来源的会话回读 |

测跨会话时，在会话 A 写入一条独特的合成事实和一条可更新约束，保存原会话标识。关闭会话并开启独立会话 B，用线索回查事实和出处，再测规则被更新及无记录时的行为。能力宣称跨进程时再重启进程复测。报告写明数据是否落盘、新会话是否真的独立，以及是否调用了全量会话记录。上下文节省的主张需要请求用量或可核对的注入长度。 [Soul 隔离实测](<../../documents/2026-11-26-Soul-隔离实测.md>) · [成本与任务通过率案例](../cases/stream-agent/README.md)

记录延迟时标明测量点，例如守护进程响应里的检索计时和客户端请求总耗时。对照 token 开销时，优先记录同一模型的两组实际用量。字符数换算的 token 及假定的全历史输入都标为估算。

CLI 成功用于判定安装层。测试结果按通过、失败、阻塞和未测标记。记录触发步骤、期望、实际、证据、宿主限制和复现入口。桌面、Web、headless 分开验收。 [旧四层取证方法](<../../DSH插件知识库/02-测试方法.md>)
