param([string]$Output = "$PSScriptRoot\..\.verify\windows", [string]$Package)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$cache = Join-Path $root '.verify'
New-Item -ItemType Directory -Force -Path $Output, $cache | Out-Null
if (!$Package) {
    $Package = Join-Path $cache 'webview2.zip'
    if (!(Test-Path -LiteralPath $Package)) {
        Invoke-WebRequest 'https://pkgs.dev.azure.com/dnceng/public/_packaging/dotnet-public/nuget/v3/flat2/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg' -OutFile $Package
    }
}
if ((Get-FileHash -LiteralPath $Package).Hash -ne '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA') { throw 'SDK checksum mismatch' }
$sdk = Join-Path $cache 'sdk'
Expand-Archive -LiteralPath $Package -DestinationPath $sdk -Force
$core = 'Microsoft.Web.WebView2.Core.dll'
$forms = 'Microsoft.Web.WebView2.WinForms.dll'
Copy-Item -LiteralPath "$sdk\lib\net462\$core","$sdk\lib\net462\$forms","$sdk\runtimes\win-x64\native\WebView2Loader.dll" -Destination $Output
Copy-Item -LiteralPath "$sdk\LICENSE.txt","$sdk\NOTICE.txt" -Destination $Output
Copy-Item -LiteralPath "$PSScriptRoot\README.md" -Destination $Output
$app = Join-Path $Output 'app'
New-Item -ItemType Directory -Force -Path $app | Out-Null
# Package the same character modules and textures as the offline web app.
# The retired viewer and its test assets remain in the source tree only.
$offline = Get-Content -LiteralPath "$root\sw.js" -Raw -Encoding utf8
foreach ($dir in 'assets','css','js','icons') {
    foreach ($file in Get-ChildItem -LiteralPath "$root\$dir" -Recurse -File) {
        $relative = $file.FullName.Substring($root.Length + 1).Replace('\','/')
        if ($relative -match '^(assets/character/|js/character/|js/views/character)' -and
            !$offline.Contains("'./$relative'")) { continue }
        $dest = Join-Path $app $relative
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $dest))
        Copy-Item -LiteralPath $file.FullName -Destination $dest -Force
    }
}
Copy-Item -LiteralPath "$PSScriptRoot\desktop.js","$PSScriptRoot\desktop.css" -Destination $app
$cloud = Join-Path $Output 'Cloud'
New-Item -ItemType Directory -Force -Path $cloud | Out-Null
foreach ($file in 'Connect.cmd','setup.ps1','worker.js','wrangler.toml') {
    Copy-Item -LiteralPath "$root\cloud\$file" -Destination $cloud -Force
}
$html = Get-Content -LiteralPath "$root\index.html" -Raw -Encoding utf8
$html = $html -replace '<script src="js/app-update.js[^"]*"></script>','' -replace '<link rel="manifest"[^>]+>',''
$html = $html.Replace('</head>','<link rel="stylesheet" href="desktop.css"></head>').Replace('src="js/main.js"', 'src="desktop.js"').Replace('<html lang="ru">','<html lang="ru" data-desktop>')
[IO.File]::WriteAllText("$app\index.html",$html)
# ICO with the existing PNG logo, no graphics tools required.
$png = [IO.File]::ReadAllBytes("$app\icons\icon-192.png")
$ico = [byte[]](0,0,1,0,1,0,192,192,0,0,1,0,32,0) + [BitConverter]::GetBytes($png.Length) + [byte[]](22,0,0,0) + $png
[IO.File]::WriteAllBytes("$cache\app.ico",$ico)
$exe = Join-Path $Output ("$([char]0x410)$([char]0x442)$([char]0x43b)$([char]0x435)$([char]0x442).exe")
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/win32manifest:$PSScriptRoot\Atlet.manifest" "/win32icon:$cache\app.ico" "/out:$exe" "/r:$Output\$core" "/r:$Output\$forms" "$PSScriptRoot\Atlet.cs"
if ($LASTEXITCODE) { throw 'Build failed' }
Write-Output $exe
