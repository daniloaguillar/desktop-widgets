# Gera o ícone do app (build/icon.png e build/icon.ico) a partir do desenho da grade de widgets.
# Uso: powershell -ExecutionPolicy Bypass -File build\make-icon.ps1
Add-Type -AssemblyName System.Drawing
$dir = $PSScriptRoot

function Draw([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  function RoundRect($x, $y, $w, $h, $r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure(); return $p
  }
  $s = $size
  # Fundo: quadrado arredondado grafite
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point $s, $s),
    [System.Drawing.Color]::FromArgb(255, 38, 41, 50), [System.Drawing.Color]::FromArgb(255, 22, 24, 30))
  $g.FillPath($bg, (RoundRect 0 0 $s $s ($s * 0.22)))
  # Quatro blocos (widgets); o de baixo à direita em destaque azul
  $pad = $s * 0.2; $gap = $s * 0.08; $cell = ($s - 2 * $pad - $gap) / 2; $rr = $s * 0.07
  $light = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 236, 238, 243))
  $accent = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 124, 196, 255))
  foreach ($cy in 0, 1) { foreach ($cx in 0, 1) {
    $brush = if ($cx -eq 1 -and $cy -eq 1) { $accent } else { $light }
    $g.FillPath($brush, (RoundRect ($pad + $cx * ($cell + $gap)) ($pad + $cy * ($cell + $gap)) $cell $cell $rr))
  } }
  $g.Dispose()
  return $bmp
}

$big = Draw 512
$big.Save((Join-Path $dir 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)

# ICO com várias resoluções (cada uma guardada como PNG dentro do ICO)
$sizes = 16, 24, 32, 48, 64, 128, 256
$pngs = foreach ($sz in $sizes) { $b = Draw $sz; $ms = New-Object System.IO.MemoryStream; $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); ,$ms.ToArray() }
$out = New-Object System.IO.MemoryStream
$w = New-Object System.IO.BinaryWriter $out
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $sz = $sizes[$i]; $len = $pngs[$i].Length
  $w.Write([byte]($(if ($sz -ge 256) { 0 } else { $sz }))); $w.Write([byte]($(if ($sz -ge 256) { 0 } else { $sz })))
  $w.Write([byte]0); $w.Write([byte]0); $w.Write([uint16]1); $w.Write([uint16]32)
  $w.Write([uint32]$len); $w.Write([uint32]$offset); $offset += $len
}
foreach ($p in $pngs) { $w.Write($p) }
[System.IO.File]::WriteAllBytes((Join-Path $dir 'icon.ico'), $out.ToArray())
"icon.png e icon.ico gerados em $dir"
