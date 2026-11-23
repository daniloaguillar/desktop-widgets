# Lê o que está tocando no Windows (Spotify, YouTube no navegador, etc.)
# usando os controles de mídia do sistema, e aceita comandos pela entrada:
#   toggle | next | prev
# Escreve uma linha JSON por mudança de estado.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

function Await($op, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $null = $task.Wait(5000)
  $task.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$AsStreamForRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))
$MgrType =[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$PropsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]

$mgr = Await ($MgrType::RequestAsync()) $MgrType

# [Console]::In bloqueia mesmo no ReadLineAsync; um StreamReader próprio é assíncrono de verdade.
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$pending = $stdin.ReadLineAsync()
$lastJson = ''
$lastTrack = ''
$cover = ''

while ($true) {
  $session = $null
  try { $session = $mgr.GetCurrentSession() } catch {}

  # Comandos vindos do app
  if ($pending.IsCompleted) {
    $cmd = $pending.Result
    if ($null -eq $cmd) { break }  # app fechou
    if ($session) {
      try {
        switch ($cmd.Trim()) {
          'toggle' { $null = Await ($session.TryTogglePlayPauseAsync()) ([bool]) }
          'next'   { $null = Await ($session.TrySkipNextAsync()) ([bool]) }
          'prev'   { $null = Await ($session.TrySkipPreviousAsync()) ([bool]) }
        }
      } catch {}
    }
    $pending = $stdin.ReadLineAsync()
    Start-Sleep -Milliseconds 250
    continue
  }

  $state = @{ active = $false }
  if ($session) {
    try {
      $props = Await ($session.TryGetMediaPropertiesAsync()) $PropsType
      $info = $session.GetPlaybackInfo()
      $tl = $session.GetTimelineProperties()
      $track = "$($props.Title)|$($props.Artist)"
      if ($track -ne $lastTrack) {
        $lastTrack = $track
        $cover = ''
        if ($props.Thumbnail) {
          try {
            $stream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
            # Chamada por reflexão: o PowerShell não reconhece o objeto WinRT como IInputStream.
            $net = $AsStreamForRead.Invoke($null, @($stream))
            $ms = New-Object System.IO.MemoryStream
            $net.CopyTo($ms)
            $cover = 'data:image/jpeg;base64,' + [Convert]::ToBase64String($ms.ToArray())
            $net.Dispose(); $ms.Dispose()
          } catch { $cover = '' }
        }
      }
      $state = @{
        active   = $true
        title    = [string]$props.Title
        artist   = [string]$props.Artist
        album    = [string]$props.AlbumTitle
        app      = [string]$session.SourceAppUserModelId
        playing  = ([int]$info.PlaybackStatus -eq 4)
        canPrev  = [bool]$info.Controls.IsPreviousEnabled
        canNext  = [bool]$info.Controls.IsNextEnabled
        position = [math]::Round($tl.Position.TotalSeconds)
        duration = [math]::Round(($tl.EndTime - $tl.StartTime).TotalSeconds)
        cover    = $cover
      }
    } catch {
      $state = @{ active = $false }
    }
  }

  $json = $state | ConvertTo-Json -Compress
  if ($json -ne $lastJson) {
    $lastJson = $json
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
  }
  Start-Sleep -Milliseconds 700
}
