# Proje Yönetimi - klasik Outlook eklentisini kaldırır.
# Görev verileri (%LOCALAPPDATA%\ProjeYonetimi) silinmez; silmek isterseniz o klasörü elle silin.
$ErrorActionPreference = 'SilentlyContinue'
Remove-Item 'HKCU:\Software\Microsoft\Office\Outlook\Addins\ProjeYonetimi.Connect' -Recurse
foreach ($k in 'ProjeYonetimi.Connect', 'ProjeYonetimi.TaskPane',
               'CLSID\{7D3A9E52-1B64-4C8F-9E27-5A0B3C6D8F14}', 'CLSID\{4E2B7C1A-9D35-4F60-8A1E-3C5D7B9F2A61}') {
    Remove-Item "HKCU:\Software\Classes\$k" -Recurse
}
Remove-Item (Join-Path $env:LOCALAPPDATA 'Programs\ProjeYonetimi') -Recurse -Force
Write-Host 'Eklenti kaldırıldı. Görev verileri korunuyor: %LOCALAPPDATA%\ProjeYonetimi'
