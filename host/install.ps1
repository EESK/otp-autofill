# 네이티브 메시징 호스트 등록 (현재 사용자, 관리자 권한 불필요). 보통은 setup.ps1이 ID를 찾아 이걸 부른다.
# 직접: .\install.ps1 -ExtensionIds <확장ID> / 지우기: .\install.ps1 -Remove
param([switch]$Remove, [string[]]$ExtensionIds)
$name = "com.eesk.otp_autofill"
$dir = $PSScriptRoot
$manifest = Join-Path $dir "$name.json"
$keys = @(
  "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name",
  "HKCU:\Software\Citro Labs\ego lite\NativeMessagingHosts\$name",
  "HKCU:\Software\Chromium\NativeMessagingHosts\$name"
)
if ($Remove) {
  $keys | ForEach-Object { Remove-Item $_ -Force -ErrorAction SilentlyContinue }
  Remove-Item $manifest -Force -ErrorAction SilentlyContinue
  "removed"; exit 0
}
if (-not $ExtensionIds) { throw "확장 ID가 없다. setup.ps1을 쓰거나 -ExtensionIds <ID>를 주기." }
@{
  name = $name
  description = "otp-autofill DPAPI helper"
  path = (Join-Path $dir "host.exe")
  type = "stdio"
  allowed_origins = @($ExtensionIds | ForEach-Object { "chrome-extension://$_/" })
} | ConvertTo-Json | Out-File -Encoding ascii $manifest
foreach ($k in $keys) {
  New-Item -Path $k -Force | Out-Null
  Set-Item -Path $k -Value $manifest
}
"registered: $manifest"
