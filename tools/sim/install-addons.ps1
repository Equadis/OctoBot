<#
.SYNOPSIS
  Copies the OctoSim capture addons into a 1.12 client's AddOns folder.
.DESCRIPTION
  Copies tools/sim/OctoCombatCapture and tools/sim/OctoStatCapture (and, with -IncludeSpellbook, tools/sim/evidence-capture as OctoSimCapture).
  Only those three folders are touched. An existing copy of the same addon is replaced; nothing else in AddOns is read or changed.
  Nothing is uploaded anywhere. Close the game before running it.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\sim\install-addons.ps1 -AddOns "D:\Octowow\Interface\AddOns"
  powershell -ExecutionPolicy Bypass -File tools\sim\install-addons.ps1 -AddOns "D:\Octowow\Interface\AddOns" -Remove
#>
param(
  [Parameter(Mandatory=$true)][string]$AddOns,
  [switch]$IncludeSpellbook,
  [switch]$Remove
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $AddOns -PathType Container)) { throw "AddOns folder not found: $AddOns" }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$items = @(
  @{ Source = Join-Path $here 'OctoCombatCapture'; Name = 'OctoCombatCapture' },
  @{ Source = Join-Path $here 'OctoStatCapture';   Name = 'OctoStatCapture' }
)
if ($IncludeSpellbook) { $items += @{ Source = Join-Path $here 'evidence-capture'; Name = 'OctoSimCapture' } }
foreach ($item in $items) {
  $target = Join-Path $AddOns $item.Name
  if ($Remove) {
    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force; Write-Host "removed $($item.Name)" } else { Write-Host "not installed: $($item.Name)" }
    continue
  }
  if (-not (Test-Path -LiteralPath $item.Source -PathType Container)) { throw "Source folder missing: $($item.Source)" }
  if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
  New-Item -ItemType Directory -Path $target | Out-Null
  Get-ChildItem -LiteralPath $item.Source -File | Where-Object { $_.Extension -in '.lua', '.toc' } | Copy-Item -Destination $target
  Write-Host "installed $($item.Name) -> $target"
}
if (-not $Remove) {
  Write-Host ''
  Write-Host 'Start the game, then type /octocombat status and /octostat. After a session, log out and look in'
  Write-Host '  <game folder>\WTF\Account\<ACCOUNT>\SavedVariables\ for OctoCombatCapture.lua and OctoStatCapture.lua.'
}
