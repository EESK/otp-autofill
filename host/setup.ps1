# 도우미(Windows DPAPI) 설치를 한 번에: host.exe 빌드 → 이 폴더로 불러온 확장의 ID 찾기 → 브라우저에 등록
# 순서: 크롬(또는 ego·Chromium)에서 이 저장소 폴더를 "압축해제된 확장 프로그램 로드"로 불러온 뒤 실행한다.
#   powershell -ExecutionPolicy Bypass -File host\setup.ps1
# 지우기: powershell -ExecutionPolicy Bypass -File host\setup.ps1 -Remove
param([switch]$Remove)
$ErrorActionPreference = "Stop"
if ($Remove) { & "$PSScriptRoot\install.ps1" -Remove; exit }

# 1) host.cs → host.exe (Windows 기본 .NET Framework 컴파일러, 따로 설치할 것 없음)
Remove-Item "$PSScriptRoot\host.exe" -ErrorAction SilentlyContinue
& "$PSScriptRoot\build.ps1"
if (-not (Test-Path "$PSScriptRoot\host.exe")) { throw "host.exe를 만들지 못했다(위 컴파일 오류 확인)." }

# 2) 브라우저 프로필 설정에서 이 폴더로 불러온 확장 ID 찾기(확장 ID는 폴더 위치로 정해진다)
$ext = (Resolve-Path "$PSScriptRoot\..").Path.TrimEnd('\')
$roots = @(
  "$env:LOCALAPPDATA\Google\Chrome\User Data",
  "$env:LOCALAPPDATA\Citro Labs\ego lite\User Data",
  "$env:LOCALAPPDATA\Chromium\User Data"
) | Where-Object { Test-Path $_ }
$ids = @()
foreach ($root in $roots) {
  foreach ($profile in Get-ChildItem $root -Directory) {
    foreach ($f in "Preferences", "Secure Preferences") {
      $p = Join-Path $profile.FullName $f
      if (-not (Test-Path $p)) { continue }
      try { $settings = (Get-Content $p -Raw -Encoding UTF8 | ConvertFrom-Json).extensions.settings } catch { continue }
      if (-not $settings) { continue }
      foreach ($e in $settings.PSObject.Properties) {
        if ($e.Value.path -and $e.Value.path.TrimEnd('\') -ieq $ext) { $ids += $e.Name }
      }
    }
  }
}
$ids = @($ids | Sort-Object -Unique)
if (-not $ids.Count) {
  Write-Host "이 폴더($ext)로 불러온 확장을 찾지 못했다. 브라우저 확장 화면에서 '압축해제된 확장 프로그램 로드'로 이 폴더를 먼저 불러오기." -ForegroundColor Yellow
  exit 1
}
"찾은 확장 ID: $($ids -join ', ')"

# 3) 네이티브 메시징 호스트 등록(현재 사용자, 관리자 권한 불필요)
& "$PSScriptRoot\install.ps1" -ExtensionIds $ids
Write-Host "끝. 확장 설정에서 'Windows 보안 도우미'를 고르고 '이 방식으로 바꾸기'." -ForegroundColor Green
