param([Parameter(Mandatory=$true)][string]$OwnerFile)
$ErrorActionPreference='Stop'
if(-not (Test-Path -LiteralPath $OwnerFile)){Write-Output '{"stopped":false}';exit}
$record=Get-Content -LiteralPath $OwnerFile -Raw | ConvertFrom-Json
if($record.processName -notin @('POWERPNT','WINWORD') -or $record.pid -le 0){throw 'Invalid renderer owner record.'}
$process=Get-Process -Id ([int]$record.pid) -ErrorAction SilentlyContinue
$stopped=$false
if($process -and $process.ProcessName -eq $record.processName -and $process.StartTime.ToUniversalTime().ToString('o') -eq $record.createdUtc){Stop-Process -Id $process.Id -ErrorAction Stop;$stopped=$true}
@{stopped=$stopped}|ConvertTo-Json -Compress
