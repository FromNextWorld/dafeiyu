param(
    [string]$WindowPattern = 'Empress',
    [string]$SampleImage = '',
    [int]$TargetWidth = 512,
    [int]$TargetHeight = 288,
    [int]$JpegQuality = 72,
    [int]$MaxBytes = 40960,
    [switch]$FullScreenFallback
)

$ErrorActionPreference = 'Stop'

if (-not [string]::IsNullOrEmpty($env:EMPRESS_WINDOW_PATTERN)) {
    $WindowPattern = $env:EMPRESS_WINDOW_PATTERN
}

if ($TargetWidth -ne 512 -or $TargetHeight -ne 288) {
    throw "v1 protocol requires fixed 512x288, got ${TargetWidth}x${TargetHeight}"
}
if ($JpegQuality -lt 10 -or $JpegQuality -gt 100) {
    throw "JpegQuality must be in [10, 100], got $JpegQuality"
}
if ($MaxBytes -lt 1024 -or $MaxBytes -gt 40960) {
    throw "MaxBytes must be in [1024, 40960], got $MaxBytes"
}

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient

Import-Module (Join-Path $PSScriptRoot 'winrt-ocr-lib.psm1') -Force

function Write-FramedOutput {
    param(
        [hashtable]$MetaObject,
        [byte[]]$JpegBytes
    )
    $jsonText = $MetaObject | ConvertTo-Json -Depth 8 -Compress
    $jsonBytes = [System.Text.Encoding]::UTF8.GetBytes($jsonText)
    $jpegLen = if ($null -ne $JpegBytes) { [uint32]$JpegBytes.Length } else { [uint32]0 }

    $magic = [byte[]](0x45, 0x4D, 0x50, 0x52) # "EMPR"
    $metaLenBytes = [BitConverter]::GetBytes([uint32]$jsonBytes.Length)
    $jpegLenBytes = [BitConverter]::GetBytes($jpegLen)
    if ([BitConverter]::IsLittleEndian) {
        [Array]::Reverse($metaLenBytes)
        [Array]::Reverse($jpegLenBytes)
    }
    $stdout = [Console]::OpenStandardOutput()
    $stdout.Write($magic, 0, 4)
    $stdout.Write($metaLenBytes, 0, 4)
    $stdout.Write($jpegLenBytes, 0, 4)
    $stdout.Write($jsonBytes, 0, $jsonBytes.Length)
    if ($jpegLen -gt 0) {
        $stdout.Write($JpegBytes, 0, $JpegBytes.Length)
    }
    $stdout.Flush()
}

function Find-TargetWindowManaged {
    param([string]$Pattern)
    $regex = New-Object System.Text.RegularExpressions.Regex(
        $Pattern,
        ([System.Text.RegularExpressions.RegexOptions]::IgnoreCase -bor [System.Text.RegularExpressions.RegexOptions]::CultureInvariant)
    )
    $best = $null
    $bestArea = [long]-1

    foreach ($proc in [System.Diagnostics.Process]::GetProcesses()) {
        try {
            if ($proc.MainWindowHandle -eq [IntPtr]::Zero) { continue }
            $title = $proc.MainWindowTitle
            if ([string]::IsNullOrWhiteSpace($title)) { continue }
            if (-not $regex.IsMatch($title)) { continue }

            $elem = [System.Windows.Automation.AutomationElement]::FromHandle($proc.MainWindowHandle)
            if ($null -eq $elem) { continue }
            $rect = $elem.Current.BoundingRectangle
            if ([double]::IsInfinity($rect.Width) -or [double]::IsInfinity($rect.Height)) { continue }
            $w = [int][Math]::Round($rect.Width)
            $h = [int][Math]::Round($rect.Height)
            if ($w -le 64 -or $h -le 64) { continue }

            $area = [long]$w * [long]$h
            if ($area -gt $bestArea) {
                $bestArea = $area
                $best = @{
                    Handle = $proc.MainWindowHandle.ToInt64()
                    Title  = $title
                    Left   = [int][Math]::Round($rect.X)
                    Top    = [int][Math]::Round($rect.Y)
                    Width  = $w
                    Height = $h
                }
            }
        } catch {
            continue
        }
    }
    return $best
}

$swTotal = [System.Diagnostics.Stopwatch]::StartNew()
$bitmap = $null
$originX = 0
$originY = 0
$sourceMode = 'window'
$windowTitle = ''
$windowHandle = 0

try {
    if (-not [string]::IsNullOrEmpty($SampleImage)) {
        if (-not (Test-Path -LiteralPath $SampleImage)) {
            throw "Sample image not found: $SampleImage"
        }
        $fileBytes = [System.IO.File]::ReadAllBytes($SampleImage)
        $imgStream = New-Object System.IO.MemoryStream(, $fileBytes)
        try {
            $tmpImg = [System.Drawing.Bitmap]::FromStream($imgStream)
            try {
                $bitmap = New-Object System.Drawing.Bitmap($tmpImg.Width, $tmpImg.Height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
                $g = [System.Drawing.Graphics]::FromImage($bitmap)
                try {
                    $g.DrawImage($tmpImg, 0, 0, $tmpImg.Width, $tmpImg.Height)
                } finally {
                    $g.Dispose()
                }
            } finally {
                $tmpImg.Dispose()
            }
        } finally {
            $imgStream.Dispose()
        }
        $sourceMode = 'sample-image'
        $windowTitle = "[SampleImage] $([System.IO.Path]::GetFileName($SampleImage))"
        $originX = 0
        $originY = 0
    } else {
        $match = Find-TargetWindowManaged -Pattern $WindowPattern
        if ($null -eq $match) {
            if ($FullScreenFallback) {
                $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
                $originX = $bounds.Left
                $originY = $bounds.Top
                $capW = $bounds.Width
                $capH = $bounds.Height
                $sourceMode = 'fullscreen-fallback'
                $windowTitle = '[PrimaryScreen]'
            } else {
                Write-FramedOutput -MetaObject @{
                    ok      = $false
                    error   = 'TARGET_WINDOW_NOT_FOUND'
                    message = "No visible non-minimized window matched pattern: $WindowPattern"
                } -JpegBytes $null
                exit 2
            }
        } else {
            $originX = $match.Left
            $originY = $match.Top
            $capW = $match.Width
            $capH = $match.Height
            $windowTitle = $match.Title
            $windowHandle = $match.Handle
        }

        $bitmap = New-Object System.Drawing.Bitmap($capW, $capH, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $g = [System.Drawing.Graphics]::FromImage($bitmap)
        try {
            $g.CopyFromScreen($originX, $originY, 0, 0, (New-Object System.Drawing.Size($capW, $capH)), [System.Drawing.CopyPixelOperation]::SourceCopy)
        } finally {
            $g.Dispose()
        }
    }

    $ocr = Run-WinRtOcrInMemory -SourceBitmap $bitmap -OriginX $originX -OriginY $originY
    $visualHash = Compute-VisualHash -SourceBitmap $bitmap
    $encoded = Encode-JpegInMemory -SourceBitmap $bitmap -TargetWidth $TargetWidth -TargetHeight $TargetHeight -Quality $JpegQuality -MaxBytes $MaxBytes
    $swTotal.Stop()

    $meta = @{
        ok           = $true
        capturedAt   = (Get-Date).ToString('o')
        elapsedMs    = $swTotal.ElapsedMilliseconds
        sourceMode   = $sourceMode
        windowTitle  = $windowTitle
        windowHandle = $windowHandle
        sourceRect   = @{
            x      = $originX
            y      = $originY
            width  = $bitmap.Width
            height = $bitmap.Height
        }
        visualHash   = $visualHash
        ocr          = $ocr
        imageMeta    = @{
            mediaType = $encoded.mediaType
            width     = $encoded.width
            height    = $encoded.height
            byteSize  = $encoded.byteSize
            quality   = $encoded.quality
            attempts  = $encoded.attempts
        }
    }

    Write-FramedOutput -MetaObject $meta -JpegBytes $encoded.bytes
} finally {
    if ($null -ne $bitmap) { $bitmap.Dispose() }
}
