# تشغيل وإيقاف المنظومة على Windows. يُستدعى من start.cmd و stop.cmd
param([string]$Action = 'start')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not $env:AWQAF_TEST) { Add-Type -AssemblyName System.Windows.Forms }

# الرسائل في نافذة، لأن شاشة الأوامر لا تعرض العربية صحيحة.
function Say([string]$Text, [bool]$Bad = $false) {
  if ($env:AWQAF_TEST) { Write-Host $Text; return }
  $icon = if ($Bad) { 'Error' } else { 'Information' }
  [void][System.Windows.Forms.MessageBox]::Show($Text, 'منظومة مكتب الإعلام', 'OK', $icon, 'Button1', 'RightAlign, RtlReading')
}
function Stop-With([string]$Text) { Say $Text $true; exit 1 }
# أمر خارجي بدون أن يوقف السكربت ما يكتبه في مخرج الأخطاء.
function Run([string[]]$A) {
  $ErrorActionPreference = 'Continue'
  & docker @A 2>&1 | Out-Null
  return ($LASTEXITCODE -eq 0)
}
function New-Key([int]$Bytes) {
  $b = New-Object byte[] $Bytes
  $r = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $r.GetBytes($b); $r.Dispose()
  return -join ($b | ForEach-Object { $_.ToString('x2') })
}

if ($PSScriptRoot -match '[^\x20-\x7E]') { Stop-With "انقل المجلد إلى مسار إنجليزي، مثل سطح المكتب باسم awqaf-media، ثم شغّله من جديد." }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Stop-With 'برنامج Docker Desktop غير موجود على هذا الجهاز. ثبّته ثم شغّل الملف من جديد.' }

if ($Action -eq 'stop') {
  $ErrorActionPreference = 'Continue'
  & docker compose stop
  if ($LASTEXITCODE -ne 0) { Stop-With 'تعذر الإيقاف. تأكد أن Docker Desktop يعمل.' }
  Say 'توقفت المنظومة. البيانات محفوظة.'
  exit 0
}

# 1) Docker
if (-not (Run @('info'))) {
  $exe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path $exe) { Start-Process $exe }
  Write-Host 'Starting Docker...'
  $up = $false
  for ($i = 0; $i -lt 60; $i++) { Start-Sleep 5; if (Run @('info')) { $up = $true; break } }
  if (-not $up) { Stop-With 'لم يشتغل Docker Desktop. افتحه يدوياً، وانتظر حتى يجهز، ثم شغّل الملف من جديد.' }
}

# 2) المفاتيح: تُولَّد مرة واحدة فقط.
$envFile = Join-Path $PSScriptRoot '.env'
$first = -not (Test-Path $envFile)
if ($first) {
  # قاعدة بيانات قديمة بدون ملف مفاتيحها: كلمة سر جديدة لن تفتحها.
  if (Run @('volume', 'inspect', 'awqaf-media_dbdata')) { Stop-With 'توجد بيانات سابقة للمنظومة على هذا الجهاز، لكن ملف المفاتيح server\.env مفقود. أرجع الملف إلى مكانه ثم شغّل من جديد.' }
  $t = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '.env.example'))
  foreach ($k in 'DB_PASSWORD', 'ACCESS_KEY', 'ADMIN_KEY', 'SETTINGS_SECRET', 'CRON_SECRET') {
    $n = if ($k -in 'ACCESS_KEY', 'ADMIN_KEY') { 8 } else { 24 }
    $t = $t -replace "(?m)^$k=\r?$", "$k=$(New-Key $n)"
  }
  [IO.File]::WriteAllText($envFile, $t, (New-Object System.Text.UTF8Encoding $false))
}
$cfg = @{}
foreach ($l in [IO.File]::ReadAllLines($envFile)) { if ($l -match '^([A-Z_]+)=(.*)$') { $cfg[$Matches[1]] = $Matches[2].Trim() } }
$port = if ($cfg.APP_PORT) { $cfg.APP_PORT } else { '3400' }

# 3) البناء والتشغيل (أول مرة تأخذ بضع دقائق).
$ErrorActionPreference = 'Continue'
# السجل كامل في last-run.log، لمعرفة سبب أي خطأ.
$log = Join-Path $PSScriptRoot 'last-run.log'
& docker compose --progress plain up -d --build 2>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $log
if ($LASTEXITCODE -ne 0) { Stop-With 'تعذر تشغيل المنظومة. أرسل الملف server\last-run.log.' }
$ok = $false
for ($i = 0; $i -lt 45; $i++) {
  try { $r = Invoke-RestMethod "http://localhost:$port/api/session" -TimeoutSec 5; if ($r.enabled) { $ok = $true; break } } catch { }
  Start-Sleep 2
}
if (-not $ok) { Stop-With 'اشتغلت الحزمة لكن اللوحة لا ترد. أرسل الملف server\last-run.log.' }

Add-Content $log "READY port=$port setup=$($r.setup)"
$link = "http://localhost:$port/#k=$($cfg.ACCESS_KEY)"
if (-not $env:AWQAF_TEST) { Start-Process $link }
if ($r.setup) {
  Say "المنظومة تعمل على هذا الجهاز.`n`nافتح قسم «الموظفون» وأنشئ حساب المدير الأول.`nسيطلب مفتاح الأدمن، وهو:`n$($cfg.ADMIN_KEY)`n`nالمفتاح محفوظ في server\.env. لا ترسله لأحد."
} else { Say 'المنظومة تعمل على هذا الجهاز.' }
