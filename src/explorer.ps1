# Abre uma pasta como nova aba numa janela do Explorador já aberta (Windows 11).
# Protocolo (uma linha por pedido): "<hwnd>|<caminho>"
#   1. conta as abas daquela janela e responde "go" (o app então aperta Ctrl+T)
#   2. espera a aba nova aparecer e navega ela para o caminho
#   3. responde "ok" ou "fail"
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$shell = New-Object -ComObject Shell.Application
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)

function TabsOf([int64]$hwnd) { @($shell.Windows() | Where-Object { $_ -and [int64]$_.HWND -eq $hwnd }) }

while ($true) {
  $line = $stdin.ReadLine()
  if ($null -eq $line) { break }
  $parts = $line.Split('|', 2)
  if ($parts.Count -lt 2) { continue }
  $hwnd = [int64]$parts[0]; $path = $parts[1]

  $before = (TabsOf $hwnd).Count
  [Console]::Out.WriteLine('go'); [Console]::Out.Flush()

  $done = $false
  for ($i = 0; $i -lt 40 -and -not $done; $i++) {   # até ~2 s
    Start-Sleep -Milliseconds 50
    $tabs = TabsOf $hwnd
    if ($tabs.Count -gt $before) {
      try { $tabs[$tabs.Count - 1].Navigate2($path); $done = $true } catch {}
    }
  }
  [Console]::Out.WriteLine($(if ($done) { 'ok' } else { 'fail' })); [Console]::Out.Flush()
}
