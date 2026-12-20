param(
  [string]$DataDirectory = (Join-Path $PSScriptRoot "..\data"),
  [string]$Output = (Join-Path $PSScriptRoot "..\js\cefrVocabulary.js")
)

$ErrorActionPreference = "Stop"
$levels = "A1", "A2", "B1", "B2", "C1", "C2"
$records = [System.Collections.Generic.List[object]]::new()
$availability = [ordered]@{}

foreach ($level in $levels) {
  $path = Join-Path $DataDirectory ("{0}-vocabulary.csv" -f $level.ToLowerInvariant())
  if (-not (Test-Path -LiteralPath $path)) { $availability[$level] = $false; continue }
  $rows = Import-Csv -LiteralPath $path -Encoding utf8
  $availability[$level] = $true
  foreach ($row in $rows) {
    $isLegacyA1Schema = $level -eq "A1" -and $row.PSObject.Properties.Name -contains "Thai"
    $entry = [ordered]@{
      id = $row.ID; word = $row.English
      pos = if ($isLegacyA1Schema) { "" } else { $row.POS }
      posThai = if ($isLegacyA1Schema) { "" } else { $row.POS_TH }
      meaningTh = if ($isLegacyA1Schema) { $row.Thai } else { $row.Meaning_TH }
      category = if ($isLegacyA1Schema) { $row.Topic } else { $row.Category }
      cefrLevel = if ($isLegacyA1Schema) { "A1" } else { $row.CEFR }
      examPriority = ""; source = (Split-Path -Leaf $path)
    }
    if ([string]::IsNullOrWhiteSpace($entry.id) -or [string]::IsNullOrWhiteSpace($entry.word) -or [string]::IsNullOrWhiteSpace($entry.meaningTh)) { throw "Invalid required data in $path" }
    if ($entry.cefrLevel -ne $level) { throw "CEFR mismatch for $($entry.id) in $path" }
    $records.Add([pscustomobject]$entry)
  }
}
if (($records.id | Select-Object -Unique).Count -ne $records.Count) { throw "Duplicate vocabulary IDs found across CSV files" }
$json = $records | ConvertTo-Json -Depth 3
$levelsJson = $availability | ConvertTo-Json -Compress
$banner = "// Generated from data/*-vocabulary.csv by tools/import-cefr-vocabulary.ps1. Do not edit manually.`r`n"
[IO.File]::WriteAllText($Output, "$banner`export const cefrLevelAvailability = $levelsJson;`r`nexport const cefrVocabulary = $json;`r`n", [Text.UTF8Encoding]::new($false))
Write-Output "Generated $($records.Count) vocabulary records"
