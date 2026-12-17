# host.cs → host.exe (Windows 기본 .NET Framework 4 컴파일러)
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:exe /optimize /out:"$PSScriptRoot\host.exe" /r:System.Security.dll /r:System.Web.Extensions.dll "$PSScriptRoot\host.cs"
