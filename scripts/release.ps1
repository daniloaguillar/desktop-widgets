# Publica uma nova versão do Widgets.
#   1. confere se a versão do package.json ainda não foi publicada
#   2. gera o instalador (dist\)
#   3. cria a release no GitHub com o instalador + latest.yml + blockmap
#      (o latest.yml é o que o app instalado lê para saber que há versão nova)
#
# Uso:  npm run release      (depois de mudar "version" no package.json e fazer commit/push)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$pkg = Get-Content package.json -Raw | ConvertFrom-Json
$v = $pkg.version
$tag = "v$v"
$repo = 'daniloaguillar/desktop-widgets'

# (no PowerShell 5.1, a mensagem "release not found" do gh conta como erro; por isso o try)
$exists = $false
try { $ErrorActionPreference = 'Continue'; gh release view $tag --repo $repo 2>&1 | Out-Null; $exists = ($LASTEXITCODE -eq 0) } finally { $ErrorActionPreference = 'Stop' }
if ($exists) { throw "A versão $v já foi publicada. Aumente o campo ""version"" no package.json." }

$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
npx electron-builder --win nsis --publish never
if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar o instalador.' }

$exe = "dist\Widgets-Setup-$v.exe"
$files = @($exe, "$exe.blockmap", 'dist\latest.yml')
foreach ($f in $files) { if (-not (Test-Path $f)) { throw "Arquivo não encontrado: $f" } }

$notes = if ($args.Count -gt 0) { $args -join ' ' } else { "Versão $v" }
gh release create $tag @files --repo $repo --title "Widgets $v" --notes $notes
Write-Host "Publicado: https://github.com/$repo/releases/tag/$tag"
