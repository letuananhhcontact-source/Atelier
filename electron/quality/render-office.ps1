param([Parameter(Mandatory=$true)][string]$Source,[Parameter(Mandatory=$true)][string]$Destination,[int]$MaxPages=12,[string]$OwnerFile)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new()
$sourcePath=[IO.Path]::GetFullPath($Source)
$destPath=[IO.Path]::GetFullPath($Destination)
$extension=[IO.Path]::GetExtension($sourcePath).ToLowerInvariant()
if($extension -notin @('.pptx','.docx')){throw 'Only PPTX and DOCX are supported.'}
New-Item -ItemType Directory -Path $destPath -Force | Out-Null
$MaxPages=[Math]::Max(1,[Math]::Min(100,$MaxPages))
$app=$null;$document=$null;$ownsApplication=$false
Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class AtelierWindowOwner{[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr hWnd,out uint processId);}'
function Record-Owner($application,[string]$ExpectedName){
 [uint32]$ownerId=0
 if($ExpectedName -eq 'WINWORD'){
  $candidates=@(Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object {$_.StartTime.ToUniversalTime() -ge $launchTime.AddSeconds(-1)})
  if($candidates.Count -ne 1){throw 'Cannot identify a unique new Word renderer process.'}
  $ownerProcess=$candidates[0];$ownerId=$ownerProcess.Id
 }else{
  [void][AtelierWindowOwner]::GetWindowThreadProcessId([IntPtr]$application.HWND,[ref]$ownerId)
  $ownerProcess=Get-Process -Id $ownerId
 }
 if($ownerProcess.ProcessName -ne $ExpectedName -or $ownerProcess.StartTime.ToUniversalTime() -lt $launchTime.AddSeconds(-1)){throw 'The Office application was not created by this renderer; no existing application will be changed.'}
 if($OwnerFile){@{pid=$ownerId;processName=$ExpectedName;createdUtc=$ownerProcess.StartTime.ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress|Set-Content -LiteralPath $OwnerFile -Encoding UTF8}
}
function Write-RenderStage([string]$Stage){if($OwnerFile){Set-Content -LiteralPath ($OwnerFile+'.stage') -Value $Stage -Encoding UTF8}}
$launchTime=[DateTime]::UtcNow
try{
 if($extension -eq '.pptx'){
  # PowerPoint COM is a singleton; never attach to or close a user's existing instance.
  if(Get-Process POWERPNT -ErrorAction SilentlyContinue){throw 'PowerPoint is already open. Close it when convenient, then render again. No existing application was changed.'}
  $app=New-Object -ComObject PowerPoint.Application
  Record-Owner $app 'POWERPNT';$ownsApplication=$true
  $app.AutomationSecurity=3
  $document=$app.Presentations.Open($sourcePath,$true,$false,$false)
  $count=$document.Slides.Count;$images=@();$width=1600;$height=[int][Math]::Round($width*$document.PageSetup.SlideHeight/$document.PageSetup.SlideWidth)
  for($i=1;$i -le [Math]::Min($count,$MaxPages);$i++){$name=('page-{0:000}.png' -f $i);$document.Slides.Item($i).Export((Join-Path $destPath $name),'PNG',$width,$height);$images+=$name}
  @{pageCount=$count;renderedCount=$images.Count;images=$images;partial=($count -gt $MaxPages);renderer='Microsoft PowerPoint'}|ConvertTo-Json -Compress
 }else{
  if(Get-Process WINWORD -ErrorAction SilentlyContinue){throw 'Word is already open. Close it when convenient, then render again. No existing application was changed.'}
  Write-RenderStage 'create-word'
  $app=New-Object -ComObject Word.Application
  Record-Owner $app 'WINWORD';$ownsApplication=$true
  Write-RenderStage 'configure-word'
  $app.Visible=$false;$app.DisplayAlerts=0;$app.AutomationSecurity=3
  $app.Options.UpdateLinksAtOpen=$false
  Write-RenderStage 'open-document'
  $document=$app.Documents.Open($sourcePath,$false,$true,$false)
  Write-RenderStage 'export-pdf'
  $pdf=Join-Path $destPath 'document.pdf'
  $document.ExportAsFixedFormat($pdf,17)
  Write-RenderStage 'exported-pdf'
  @{pdf='document.pdf';renderer='Microsoft Word PDF export'}|ConvertTo-Json -Compress
 }
}finally{
 if($document){try{$document.Close(0)}catch{};[Runtime.InteropServices.Marshal]::ReleaseComObject($document)|Out-Null}
 if($app){if($ownsApplication){try{$app.Quit()}catch{}};[Runtime.InteropServices.Marshal]::ReleaseComObject($app)|Out-Null}
 [GC]::Collect();[GC]::WaitForPendingFinalizers()
}
