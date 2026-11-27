# dsh-sync-check.ps1 — DSH 双机同步自检
# 用法：在任意一台机器上直接运行（普通权限即可），按提示看 PASS / FAIL / WARN。
# 需要管理员才能做的事，脚本只给出该执行的命令，不会尝试提权。

$ErrorActionPreference = 'SilentlyContinue'

function Line($tag, $text) {
  $color = switch ($tag) {
    'PASS' { 'Green' }
    'FAIL' { 'Red' }
    'WARN' { 'Yellow' }
    default { 'Gray' }
  }
  Write-Host ("[{0}] {1}" -f $tag, $text) -ForegroundColor $color
}

Write-Host "=== DSH 双机同步自检 ===" -ForegroundColor Cyan
Write-Host ""

$fail = 0
$home2 = Join-Path $env:USERPROFILE '.dsh'
$prof  = Join-Path $home2 'profiles\desktop'
$state = Join-Path $home2 'dsh-sync'

# 1. 程序与插件登记
$exe = (Get-Process -Name 'DeepSeek Harness' | Select-Object -First 1).Path
if ($exe) { Line 'PASS' "DeepSeek Harness 正在运行：$exe" }
else { Line 'FAIL' 'DeepSeek Harness 没有在运行，先打开它'; $fail++ }

$pkgPath = Join-Path $prof 'package.json'
if (Test-Path $pkgPath) {
  $pkg = Get-Content $pkgPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $dep = $pkg.dependencies.'dsh-plugin-dsh-sync'
  $bun = $pkg.dsh.profile.bundles -contains 'dsh-plugin-dsh-sync'
  if ($dep) { Line 'PASS' "依赖已登记：dsh-plugin-dsh-sync $dep" } else { Line 'FAIL' '依赖未登记'; $fail++ }
  if ($bun) { Line 'PASS' 'bundle 已登记' } else { Line 'FAIL' 'bundle 未登记'; $fail++ }
} else {
  Line 'FAIL' "找不到 $pkgPath"; $fail++
}

# 2. 运行状态
if (Test-Path $state) {
  foreach ($f in @('device.json','sync-settings.json','sync.log')) {
    if (Test-Path (Join-Path $state $f)) { Line 'PASS' "状态文件存在：$f" } else { Line 'WARN' "缺状态文件：$f"; }
  }
  $logLine = Get-Content (Join-Path $state 'sync.log') -Tail 20 | Where-Object { $_ -match 'sync server listening on' } | Select-Object -Last 1
  if ($logLine) {
    $port = [regex]::Match($logLine, ':(\d+)"').Groups[1].Value
    if (-not $port) { $port = [regex]::Match($logLine, ':(\d+)').Groups[1].Value }
    Line 'PASS' "同步服务端口：$port"
  } else {
    Line 'WARN' 'sync.log 里没有监听记录，插件可能未加载'
  }
} else {
  Line 'FAIL' '没有 dsh-sync 状态目录，插件未启动'; $fail++
}

# 自我身份：优先用 /hello 的应答（服务端权威），其次 device.json。
# 若两者都拿不到，对端检测必须放弃，否则会把本机广播当成对端（假阳性）。
$devFile = Join-Path $state 'device.json'
if (Test-Path $devFile) {
  $dev = Get-Content $devFile -Raw -Encoding UTF8 | ConvertFrom-Json
  $devId = $dev.deviceId; $devName = $dev.name
  Line 'PASS' "本机身份：$devName / $devId"
}
$selfId = $devId

# 3. 传输层是否真的响应
if ($port) {
  try {
    $pub = 'MCowBQYDK2VuAyEAselfcheck0000000000000000000000000='
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $hex = ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($pub)) | ForEach-Object { $_.ToString('x2') }) -join ''
    $body = @{ v=1; proto=1; deviceId=$hex.Substring(0,32); name='SELFCHECK'; group='x'; publicKey=$pub } | ConvertTo-Json -Compress
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/dsh-sync/v1/hello" -Method POST -Body $body -ContentType 'application/json' -UseBasicParsing -TimeoutSec 6
    $h = $r.Content | ConvertFrom-Json
    if ($h.deviceId) { $selfId = $h.deviceId }
    Line 'PASS' "hello 端点响应正常（协议 v$($h.protocol)）"
  } catch {
    Line 'FAIL' "/hello 无响应：$($_.Exception.Message)"; $fail++
  }
}

# 4. 网络与防火墙
$lanIp = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
  $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notlike '*WSL*' -and $_.InterfaceAlias -notlike '*Tailscale*' -and $_.InterfaceAlias -notlike '*Default Switch*'
} | Select-Object -First 1).IPAddress

if ($lanIp) {
  Line 'PASS' "局域网地址：$lanIp"
  $cp = Get-NetConnectionProfile | Where-Object { $_.IPv4Connectivity -ne 'NoTraffic' } | Select-Object -First 1
  if ($cp.NetworkCategory -eq 'Private') { Line 'PASS' "网络类型：Private（专用网络）" }
  else { Line 'WARN' "网络类型：$($cp.NetworkCategory)，公用网络下需把规则改成 -Profile Public" }
  if ($port) { Write-Host "" ; Write-Host "  对方要填的地址： $lanIp`:$port" -ForegroundColor Cyan; Write-Host "" }
} else {
  Line 'WARN' '没有找到局域网 IPv4 地址'
}

$rule = Get-NetFirewallRule -DisplayName 'DeepSeek Harness LAN sync'
if ($rule) {
  $ok = ($rule.Action -eq 'Allow') -and ($rule.Direction -eq 'Inbound') -and ($rule.Enabled -eq 'True')
  if ($ok) { Line 'PASS' '入站防火墙规则已存在且为 Allow' }
  else { Line 'WARN' "规则存在但状态不对（Action=$($rule.Action), Enabled=$($rule.Enabled)）" }
} else {
  Line 'FAIL' '入站防火墙规则缺失，对方连不进来'
  Write-Host ""
  Write-Host "  用管理员 PowerShell 执行（路径换成本机实际 exe 路径）：" -ForegroundColor Yellow
  Write-Host "  New-NetFirewallRule -DisplayName 'DeepSeek Harness LAN sync' -Direction Inbound -Program '$exe' -Protocol Any -Profile Private -Action Allow" -ForegroundColor Yellow
  Write-Host ""
  $fail++
}

$av = Get-CimInstance -Namespace 'root\SecurityCenter2' -ClassName AntiVirusProduct | Where-Object { $_.displayName -notmatch 'Defender' }
if ($av) { Line 'WARN' ("另装安全软件：" + (($av | ForEach-Object { $_.displayName }) -join '、') + "（若加规则后仍不通，在它里面放行）") }
else { Line 'PASS' '未检测到第三方杀毒/防火墙' }

# 5. 能不能看到对端（抓 8 秒广播）
Write-Host ""
Write-Host "抓取设备广播 8 秒..." -ForegroundColor Gray
$sniff = @'
const dgram = require("dgram");
const self = process.argv[2] || "";
const s = dgram.createSocket({ type: "udp4", reuseAddr: true });
const seen = new Map();
s.on("message", (m) => {
  try {
    const b = JSON.parse(m.toString());
    if (b.deviceId && b.deviceId !== self) seen.set(b.deviceId, b);
  } catch {}
});
s.on("error", () => {});
s.bind(47821, "0.0.0.0", () => {
  try { s.addMembership("239.255.77.77"); } catch {}
  setTimeout(() => {
    for (const b of seen.values()) console.log(JSON.stringify({ deviceId: b.deviceId, name: b.name, port: b.port }));
    s.close(); process.exit(0);
  }, 8000);
});
'@
$tmp = Join-Path $env:TEMP 'dsh-sync-sniff.js'
Set-Content -Path $tmp -Value $sniff -Encoding UTF8
$peers = @()
if (-not $selfId) {
  # 没有权威自我身份时不能猜：空参数会把本机广播算成对端，产生假阳性。
  Line 'WARN' '拿不到本机 deviceId，跳过对端检测（否则会把本机误报成对端）'
} else {
  try { $peers = @(node $tmp $selfId 2>$null | Where-Object { $_ -match '^\{"deviceId"' } | ForEach-Object { $_ | ConvertFrom-Json }) } catch {}

  if ($peers.Count -gt 0) {
    Line 'PASS' "发现 $($peers.Count) 台其他设备："
    foreach ($p in $peers) { Write-Host "        $($p.name)  $($p.deviceId.Substring(0,8))...  端口 $($p.port)" }
  } else {
    Line 'WARN' '8 秒内没有发现其他设备（对端未开机、不同网段，或被防火墙/AP 拦了组播）'
  }
}

Write-Host ""
if ($fail -eq 0) { Write-Host "本机自检通过。若两端都 PASS 且互相能发现，去面板比对 6 位码配对即可。" -ForegroundColor Green }
else { Write-Host "有 $fail 项 FAIL，先按上面提示修掉再配对。" -ForegroundColor Red }
