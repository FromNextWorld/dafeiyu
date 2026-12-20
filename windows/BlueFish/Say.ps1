[CmdletBinding()]
param(
    [Parameter(Position=0,Mandatory=$true)][string]$Text,
    [ValidateSet('CALM','HAPPY','CURIOUS','SLEEPY','DISLIKE','SURPRISED')][string]$Mood,
    [ValidateSet('watch','idle','tap','greet','push','sleep','wake')][string]$State,
    [string]$Badge,
    [string[]]$Highlight,
    [ValidateRange(-1,1)][double]$GazeX,
    [ValidateRange(-1,1)][double]$GazeY,
    [ValidateRange(1500,20000)][int]$DurationMs,
    [ValidateSet('compact','stream')][string]$ScalePreset,
    [ValidateSet(-1,1)][int]$Facing
)
$ErrorActionPreference = 'Stop'
if ($env:BLUEFISH_CHANNEL -cnotmatch '\A[a-f0-9]{32}\z') { throw 'Set BLUEFISH_CHANNEL first' }
$payload = [ordered]@{ text = $Text }
foreach ($key in 'badge','highlight','gazeX','gazeY','durationMs','facing') {
    if ($PSBoundParameters.ContainsKey($key)) { $payload[$key] = $PSBoundParameters[$key] }
}
if ($Mood) { $payload.mood = $Mood.ToUpperInvariant() }
if ($State) { $payload.state = $State.ToLowerInvariant() }
if ($ScalePreset) { $payload.scalePreset = $ScalePreset.ToLowerInvariant() }
$json = $payload | ConvertTo-Json -Compress -Depth 3
$bytes = [Text.UTF8Encoding]::new($false,$true).GetBytes($json + [char]10)
if ($bytes.Length -gt 2049) { throw 'Message too large' }
$pipe = [IO.Pipes.NamedPipeClientStream]::new('.', "BlueFish-$env:BLUEFISH_CHANNEL",
    [IO.Pipes.PipeDirection]::InOut, [IO.Pipes.PipeOptions]::Asynchronous,
    [Security.Principal.TokenImpersonationLevel]::Identification)
try {
    $pipe.Connect(1200)
    $pipe.Write($bytes,0,$bytes.Length)
    $reader = [IO.StreamReader]::new($pipe)
    $reply = $reader.ReadLineAsync()
    if (-not $reply.Wait(2500) -or $reply.Result -cne 'ok') { throw 'Message rejected' }
} finally { $pipe.Dispose() }
