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
foreach ($folder in 'js','css','assets','icons') { Copy-Item "$repo/$folder" "$work/assets" -Recurse }
$profile="$work/assets/js/views/profile.js"
Set-Content $profile ((Get-Content $profile -Raw).Replace('2.9.8','2.9.9-personal')) -NoNewline -Encoding utf8
$html=(Get-Content "$repo/index.html" -Raw) -replace '<script src="js/app-update[^<]+</script>',''
$html=$html.Replace('<head>',@"
<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; form-action 'none'">
"@)
Set-Content "$work/assets/index.html" $html -Encoding utf8
Push-Location $work
try {
    Invoke-BuildTool "$bt/aapt.exe" package -f -M "$PSScriptRoot/AndroidManifest.xml" -S res -A assets -I $jar -F base.apk
    $src=(Get-ChildItem "$PSScriptRoot/*.java").FullName
    Invoke-BuildTool javac.exe -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar;$bt/core-lambda-stubs.jar" -d classes @src
    Invoke-BuildTool jar.exe cf app.jar -C classes .
    Invoke-BuildTool "$bt/d8.bat" --lib $jar --min-api 26 --output . app.jar
    Invoke-BuildTool "$bt/aapt.exe" add base.apk classes.dex
    Invoke-BuildTool "$bt/zipalign.exe" -f 4 base.apk aligned.apk
    $ks="$Sdk/test-only.p12"
    if (!(Test-Path $ks)) {
        Invoke-BuildTool keytool.exe -genkeypair -keystore $ks -storepass android -alias test -keyalg RSA -keysize 3072 -validity 3650 -dname 'CN=Atlet Personal Test'
    }
    Invoke-BuildTool "$bt/apksigner.bat" sign --ks $ks --ks-pass pass:android --out personal.apk aligned.apk
    Invoke-BuildTool "$bt/apksigner.bat" verify --verbose personal.apk
    New-Item -ItemType Directory -Force "$repo/.verify" | Out-Null
    Copy-Item personal.apk "$repo/.verify/Atlet-Garmin-test.apk" -Force
} finally { Pop-Location }
