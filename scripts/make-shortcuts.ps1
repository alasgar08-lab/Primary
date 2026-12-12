# Creates the "Precast Crane Optimizer (PCO)" program shortcuts (red crane icon) in the project folder and on the Desktop.
# Run by scripts/launch.bat on every start, so the shortcuts follow the folder if it is moved or copied.
# WScript.Shell cannot save non-ASCII names, so each shortcut is saved under a temp name and renamed.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path (Join-Path $root 'scripts') 'launch.bat'
$icon = Join-Path (Join-Path $root 'public') 'pco.ico'
$name = 'Precast Crane Optimizer (PCO).lnk'
$oldNames = @('PCO - เปิดโปรแกรม.lnk')
$places = @($root, [Environment]::GetFolderPath('Desktop')) | Select-Object -Unique
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in $places) {
  $tmp = Join-Path $dir 'pco-shortcut.tmp.lnk'
  $s = $shell.CreateShortcut($tmp)
  $s.TargetPath = $target
  $s.WorkingDirectory = $root
  $s.IconLocation = "$icon,0"
  $s.WindowStyle = 7
  $s.Description = 'PCO - Precast Crane Optimizer'
  $s.Save()
  Move-Item -LiteralPath $tmp -Destination (Join-Path $dir $name) -Force
  foreach ($old in $oldNames) { $p = Join-Path $dir $old; if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force } }
}
