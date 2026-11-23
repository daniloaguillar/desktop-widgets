# Leitura contínua de GPU e rede para o widget Sistema.
# Usa classes WMI/CIM (nomes não mudam com o idioma do Windows).
# Parâmetros: -Gpu e/ou -Net. Escreve uma linha JSON por leitura.
param([switch]$Gpu, [switch]$Net, [int]$IntervalMs = 2000)

$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# Placa de vídeo: nome e memória total (Win32_VideoController.AdapterRAM trava em 4 GB; o registro tem o valor real)
$gpuName = ''; $gpuTotal = 0
if ($Gpu) {
  $gpuName = (Get-CimInstance Win32_VideoController | Where-Object { $_.Name -notmatch 'Basic|Remote|Virtual' } | Select-Object -First 1).Name
  $key = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
  Get-ChildItem $key | ForEach-Object {
    $p = Get-ItemProperty $_.PSPath
    if ($p.DriverDesc -eq $gpuName -and $p.'HardwareInformation.qwMemorySize') { $gpuTotal = [int64]$p.'HardwareInformation.qwMemorySize' }
  }
}

# Adaptadores de rede físicos (sem virtuais/loopback); atualiza a lista a cada minuto
$adapters = @(); $adaptersAt = [datetime]::MinValue
function PhysicalAdapters {
  @(Get-CimInstance -Namespace root/StandardCimv2 -ClassName MSFT_NetAdapter |
    Where-Object { $_.HardwareInterface -and -not $_.Virtual -and $_.MediaConnectState -eq 1 } | ForEach-Object { $_.Name })
}

$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$pending = $stdin.ReadLineAsync()
$lastGpu = [datetime]::MinValue
$gpuUse = $null; $gpuMem = $null

while ($true) {
  if ($pending.IsCompleted) { break } # app fechou a entrada: encerra
  $out = @{ at = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }

  if ($Net) {
    if (([datetime]::Now - $adaptersAt).TotalSeconds -gt 60) { $adapters = PhysicalAdapters; $adaptersAt = [datetime]::Now }
    $stats = Get-CimInstance -Namespace root/StandardCimv2 -ClassName MSFT_NetAdapterStatisticsSettingData | Where-Object { $adapters -contains $_.Name }
    $out.rx = [int64](($stats | Measure-Object ReceivedBytes -Sum).Sum)
    $out.tx = [int64](($stats | Measure-Object SentBytes -Sum).Sum)
  }

  if ($Gpu) {
    # GPU é a leitura mais cara (~300 ms): faz a cada 3 s
    if (([datetime]::Now - $lastGpu).TotalMilliseconds -ge 2900) {
      $eng = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter "Name LIKE '%engtype_3D%'"
      $gpuUse = [math]::Min(100, [int](($eng | Measure-Object UtilizationPercentage -Sum).Sum))
      $mem = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory
      $gpuMem = [int64](($mem | Measure-Object DedicatedUsage -Sum).Sum)
      $lastGpu = [datetime]::Now
    }
    $out.gpu = $gpuUse; $out.gpuMem = $gpuMem; $out.gpuTotal = $gpuTotal; $out.gpuName = $gpuName
  }

  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds $IntervalMs
}
