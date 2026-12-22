# Proje Yönetimi - klasik Outlook eklentisini bu kullanıcı için kurar (yönetici izni gerekmez).
# Kullanım:  powershell -ExecutionPolicy Bypass -File classic\install.ps1
# Kurulum yeri: %LOCALAPPDATA%\Programs\ProjeYonetimi   Veriler: %LOCALAPPDATA%\ProjeYonetimi
$ErrorActionPreference = 'Stop'
$repo   = Split-Path -Parent $PSScriptRoot
$build  = Join-Path $PSScriptRoot 'bin\out'
$target = Join-Path $env:LOCALAPPDATA 'Programs\ProjeYonetimi'

if (-not (Test-Path (Join-Path $build 'ProjeYonetimi.dll'))) {
    Write-Host 'Eklenti derleniyor...'
    dotnet build (Join-Path $PSScriptRoot 'ProjeYonetimi.csproj') -c Release -o $build | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Derleme başarısız. .NET SDK kurulu mu?' }
}

if (Get-Process OUTLOOK -ErrorAction SilentlyContinue) {
    Write-Host 'Uyarı: klasik Outlook açık. Kurulum bitince Outlook''u kapatıp yeniden açın.' -ForegroundColor Yellow
}

# Dosyaları kopyala: eklenti + web arayüzü
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item (Join-Path $build '*') $target -Recurse -Force
$web = Join-Path $target 'web'
if (Test-Path $web) { Remove-Item $web -Recurse -Force }
Copy-Item (Join-Path $repo 'docs') $web -Recurse -Force

# COM kaydı (HKCU, yönetici izni gerekmez)
$dll = Join-Path $target 'ProjeYonetimi.dll'
$asm = [System.Reflection.AssemblyName]::GetAssemblyName($dll).FullName
$codeBase = ([Uri]$dll).AbsoluteUri
function Register-ComClass($clsid, $progId, $type) {
    $cls = "HKCU:\Software\Classes\CLSID\$clsid"
    New-Item -Force "HKCU:\Software\Classes\$progId\CLSID" | Out-Null
    Set-Item "HKCU:\Software\Classes\$progId" $type
    Set-Item "HKCU:\Software\Classes\$progId\CLSID" $clsid
    New-Item -Force "$cls\InprocServer32" | Out-Null
    New-Item -Force "$cls\ProgId" | Out-Null
    New-Item -Force "$cls\Implemented Categories\{62C8FE65-4EBB-45e7-B440-6E39B2CDBF29}" | Out-Null
    Set-Item "$cls" $type
    Set-Item "$cls\ProgId" $progId
    Set-Item "$cls\InprocServer32" 'mscoree.dll'
    Set-ItemProperty "$cls\InprocServer32" -Name ThreadingModel -Value 'Both'
    Set-ItemProperty "$cls\InprocServer32" -Name Class -Value $type
    Set-ItemProperty "$cls\InprocServer32" -Name Assembly -Value $asm
    Set-ItemProperty "$cls\InprocServer32" -Name RuntimeVersion -Value 'v4.0.30319'
    Set-ItemProperty "$cls\InprocServer32" -Name CodeBase -Value $codeBase
}
Register-ComClass '{7D3A9E52-1B64-4C8F-9E27-5A0B3C6D8F14}' 'ProjeYonetimi.Connect' 'ProjeYonetimi.Connect'
Register-ComClass '{4E2B7C1A-9D35-4F60-8A1E-3C5D7B9F2A61}' 'ProjeYonetimi.TaskPane' 'ProjeYonetimi.TaskPaneControl'

# Outlook'a eklentiyi tanıt
$addin = 'HKCU:\Software\Microsoft\Office\Outlook\Addins\ProjeYonetimi.Connect'
New-Item -Force $addin | Out-Null
Set-ItemProperty $addin -Name FriendlyName -Value 'Proje Yönetimi'
Set-ItemProperty $addin -Name Description -Value 'Maili göreve çevir, Gantt, durum raporu. Veriler bu bilgisayarda kalır.'
Set-ItemProperty $addin -Name LoadBehavior -Value 3 -Type DWord

# Outlook eklentiyi daha önce sorun çıkardığı için kapattıysa, o kaydı temizle (yeni sürüm yeniden denensin).
foreach ($list in 'DisabledItems', 'CrashingAddinList') {
    $key = "HKCU:\Software\Microsoft\Office\16.0\Outlook\Resiliency\$list"
    if (-not (Test-Path $key)) { continue }
    $item = Get-Item $key
    foreach ($name in $item.GetValueNames()) {
        $val = $item.GetValue($name)
        $text = if ($val -is [byte[]]) { [Text.Encoding]::Unicode.GetString($val) } else { "$name $val" }
        if ($text -match 'projeyonetimi') { Remove-ItemProperty $key -Name $name; Write-Host "Outlook'un devre dışı listesinden çıkarıldı ($list)." }
    }
}

Write-Host "Kuruldu: $target" -ForegroundColor Green
Write-Host 'Klasik Outlook''u açın: Giriş sekmesinde "Proje Yönetimi" grubu görünür.'
