param([string]$InputPath, [string]$OutputPath, [string]$Format)
$ErrorActionPreference = 'Stop'
$InputPath = [IO.Path]::GetFullPath($InputPath)
$OutputPath = [IO.Path]::GetFullPath($OutputPath)
$word = $null
$document = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $word.AutomationSecurity = 3
  $word.Options.UpdateLinksAtOpen = $false
  $document = $word.Documents.Open($InputPath, $false, $true, $false)
  if ($Format -eq 'pdf') { $document.ExportAsFixedFormat($OutputPath, 17) }
  elseif ($Format -eq 'docx') { $document.SaveAs2($OutputPath, 16) }
  else { throw 'Unsupported export format' }
} finally {
  if ($null -ne $document) { $document.Close(0); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($document) }
  if ($null -ne $word) { $word.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
}
