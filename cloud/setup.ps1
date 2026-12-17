# Run once under the Windows account that will use Atlet.
$ErrorActionPreference = 'Stop'
$env:WRANGLER_SEND_METRICS = 'false'
$env:WRANGLER_HIDE_BANNER = 'true'
$env:NO_COLOR = '1'
Add-Type -AssemblyName System.Security
Add-Type -AssemblyName System.Windows.Forms
$root = Join-Path $env:LOCALAPPDATA 'Atlet\Cloud'
New-Item -ItemType Directory -Force -Path $root | Out-Null
$env:PNPM_HOME = Join-Path $root 'pnpm'
$node = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node'
$pnpm = Join-Path $node 'node_modules\pnpm\bin\pnpm.cjs'
$js = Join-Path $node 'bin\node.exe'
function Invoke-AtletWrangler {
    if ((Test-Path -LiteralPath $pnpm) -and (Test-Path -LiteralPath $js)) {
        $env:Path = (Split-Path $js) + ';' + $env:Path
        & $js $pnpm --config.cache-dir="$root\cache" --config.store-dir="$root\store" dlx wrangler@4.175.0 @args
    } else {
        & npx.cmd --yes wrangler@4.175.0 @args
    }
    if ($LASTEXITCODE) { throw 'Cloudflare не завершил настройку. Проверьте подключение и вход.' }
}
function ConvertTo-AtletHex([byte[]]$bytes) {
    return [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
}
$vault = Join-Path $root 'pairing.dpapi'
$hostFile = Join-Path $root 'server.txt'
if (Test-Path -LiteralPath $vault) {
    $secret = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($vault),$null,'CurrentUser')
} else {
    $secret = New-Object byte[] 32
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($secret)
    [IO.File]::WriteAllBytes($vault,[Security.Cryptography.ProtectedData]::Protect($secret,$null,'CurrentUser'))
}
$key = ConvertTo-AtletHex $secret
$access = ConvertTo-AtletHex ([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes('atlet-access-v1:' + $key)))
$name = 'atlet-diary-' + $access.Substring(0,10)
if (!(Test-Path -LiteralPath $hostFile)) {
    $answer = [Windows.Forms.MessageBox]::Show("Создать в вашем аккаунте Cloudflare отдельный Worker $name и хранилище для зашифрованного дневника? В браузере потребуется вход. Подключайте только аккаунт Workers Free, если хотите избежать расходов.",'Атлет · личное облако','YesNo','Question')
    if ($answer -ne 'Yes') { return }
    Copy-Item -LiteralPath "$PSScriptRoot\worker.js","$PSScriptRoot\wrangler.toml" -Destination $root -Force
    Push-Location $root
    $tokenFile = Join-Path $root ('access-' + [guid]::NewGuid().ToString('N') + '.json')
    try {
        Invoke-AtletWrangler login
        [IO.File]::WriteAllText($tokenFile,(@{ACCESS=$access} | ConvertTo-Json -Compress))
        $result = Invoke-AtletWrangler deploy --name $name --secrets-file $tokenFile
        $endpoint = [regex]::Match(($result -join ' '),"https://($name\.[a-z0-9-]+\.workers\.dev)").Groups[1].Value
        if (!$endpoint) { throw 'Не удалось получить адрес workers.dev. Проверьте, что он включён в аккаунте Cloudflare.' }
        [IO.File]::WriteAllText($hostFile,$endpoint)
    } finally {
        if (Test-Path -LiteralPath $tokenFile) { Remove-Item -LiteralPath $tokenFile -Force }
        Pop-Location
    }
}
$server = [IO.File]::ReadAllText($hostFile)
if ($server -notmatch "^$name\.[a-z0-9-]+\.workers\.dev$") { throw 'Некорректный адрес' }
$dialog = New-Object Windows.Forms.Form
$dialog.Text = 'Атлет · код подключения'
$dialog.Width = 580
$dialog.Height = 270
$dialog.StartPosition = 'CenterScreen'
$info = New-Object Windows.Forms.Label
$info.SetBounds(18,18,520,74)
$info.Text = 'Вставьте один и тот же код на телефоне и ПК в разделе «Профиль → Синхронизация». Сначала подключите устройство с основной историей. Код открывает доступ ко всему дневнику. Храните его в безопасном месте и не присылайте в чат.'
$box = New-Object Windows.Forms.TextBox
$box.SetBounds(18,98,520,58)
$box.Multiline = $true
$box.ReadOnly = $true
$box.Text = $server + '#' + $key
$copy = New-Object Windows.Forms.Button
$copy.SetBounds(18,166,200,34)
$copy.Text = 'Скопировать код'
$copy.Add_Click({[Windows.Forms.Clipboard]::SetText($box.Text); $copy.Text = 'Код скопирован'})
$dialog.Controls.AddRange(@($info,$box,$copy))
[void]$dialog.ShowDialog()
