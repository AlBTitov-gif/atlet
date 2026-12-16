param([Parameter(Mandatory)] [string]$Sdk, [Parameter(Mandatory)] [string]$Jdk)
$ErrorActionPreference='Stop'
$env:JAVA_HOME=$Jdk
$env:Path="$Jdk/bin;$env:Path"
$repo=Split-Path $PSScriptRoot
$bt="$Sdk/android-15"
$jar="$Sdk/android-35/android.jar"
$work=Join-Path $Sdk ('build-'+[guid]::NewGuid().ToString('N'))
function Invoke-BuildTool($exe) {
    & $exe @args
    if ($LASTEXITCODE -ne 0) {throw "$exe failed"}
}
New-Item -ItemType Directory -Path "$work/res/drawable","$work/assets","$work/classes" | Out-Null
Copy-Item "$repo/icons/icon-192.png" "$work/res/drawable/icon.png"
Copy-Item "$PSScriptRoot/assets/setup.html" "$work/assets/setup.html"
Push-Location $work
try {
    Invoke-BuildTool "$bt/aapt.exe" package -f -M "$PSScriptRoot/AndroidManifest.xml" -S res -A assets -I $jar -F base.apk
    $src=(Get-ChildItem "$PSScriptRoot/*.java").FullName
    Invoke-BuildTool javac.exe -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar;$bt/core-lambda-stubs.jar" -d classes @src
    Invoke-BuildTool jar.exe cf app.jar -C classes .
    Invoke-BuildTool "$bt/d8.bat" --lib $jar --min-api 26 --output . app.jar
    Invoke-BuildTool "$bt/aapt.exe" add base.apk classes.dex
    Invoke-BuildTool "$bt/zipalign.exe" -f 4 base.apk aligned.apk
    $signing=Join-Path $env:LOCALAPPDATA "AtletSync/signing"
    New-Item -ItemType Directory -Force $signing | Out-Null
    $ks="$signing/sync-local.p12"
    $pwFile="$signing/sync-local.password"
    if (!(Test-Path $pwFile)) {
        [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) | Set-Content $pwFile
    }
    $env:ATLET_SIGN=(Get-Content $pwFile -Raw).Trim()
    if (!(Test-Path $ks)) {
        Invoke-BuildTool keytool.exe -genkeypair -keystore $ks '-storepass:env' ATLET_SIGN -alias test -keyalg RSA -keysize 3072 -validity 3650 -dname 'CN=Atlet Sync'
    }
    Invoke-BuildTool "$bt/apksigner.bat" sign --ks $ks --ks-pass env:ATLET_SIGN --out sync.apk aligned.apk
    Invoke-BuildTool "$bt/apksigner.bat" verify --verbose sync.apk
    New-Item -ItemType Directory -Force "$repo/.verify" | Out-Null
    Copy-Item sync.apk "$repo/.verify/Atlet-Steps-1.0.apk" -Force
} finally { $env:ATLET_SIGN=$null; Pop-Location }
