Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataWriter, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType = WindowsRuntime]

$script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT {
    param(
        [Parameter(Mandatory = $true)]$WinRtTask,
        [Parameter(Mandatory = $true)][Type]$ResultType
    )
    $asTask = $script:AsTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

function Compute-VisualHash {
    param([System.Drawing.Bitmap]$SourceBitmap)
    $w = 17
    $h = 9
    $thumb = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    try {
        $g = [System.Drawing.Graphics]::FromImage($thumb)
        try {
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::Bilinear
            $g.DrawImage($SourceBitmap, 0, 0, $w, $h)
        } finally {
            $g.Dispose()
        }
        $bits = New-Object System.Text.StringBuilder
        for ($y = 0; $y -lt $h; $y++) {
            for ($x = 0; $x -lt ($w - 1); $x++) {
                $c1 = $thumb.GetPixel($x, $y)
                $c2 = $thumb.GetPixel($x + 1, $y)
                $l1 = (299 * $c1.R + 587 * $c1.G + 114 * $c1.B)
                $l2 = (299 * $c2.R + 587 * $c2.G + 114 * $c2.B)
                if ($l1 -ge $l2) { [void]$bits.Append('1') } else { [void]$bits.Append('0') }
            }
        }
        $bitStr = $bits.ToString()
        $hex = New-Object System.Text.StringBuilder
        for ($i = 0; $i -lt $bitStr.Length; $i += 4) {
            $nibble = [Convert]::ToInt32($bitStr.Substring($i, 4), 2)
            [void]$hex.Append($nibble.ToString('x'))
        }
        return $hex.ToString()
    } finally {
        $thumb.Dispose()
    }
}

function Encode-JpegInMemory {
    param(
        [System.Drawing.Bitmap]$SourceBitmap,
        [int]$TargetWidth = 512,
        [int]$TargetHeight = 288,
        [int]$Quality = 72,
        [int]$MaxBytes = 40960
    )
    # Finalized v1 protocol: fixed 512x288 3-channel baseline JPEG (SOF0 0xFFC0), <= 40,960 bytes.
    # For non-16:9 sources, aspect-preserving letterbox onto 512x288 canvas; for 16:9, exact full-frame scale.
    $dstW = $TargetWidth
    $dstH = $TargetHeight
    $srcW = [double]$SourceBitmap.Width
    $srcH = [double]$SourceBitmap.Height
    $scale = [Math]::Min($dstW / $srcW, $dstH / $srcH)
    $drawW = [int][Math]::Round($srcW * $scale)
    $drawH = [int][Math]::Round($srcH * $scale)
    $offsetX = [int][Math]::Floor(($dstW - $drawW) / 2.0)
    $offsetY = [int][Math]::Floor(($dstH - $drawH) / 2.0)

    $jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
    if ($null -eq $jpegCodec) {
        throw 'JPEG ImageCodecInfo not available'
    }

    $resized = New-Object System.Drawing.Bitmap($dstW, $dstH, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    try {
        $g = [System.Drawing.Graphics]::FromImage($resized)
        try {
            $g.Clear([System.Drawing.Color]::Black)
            $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
            $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $g.DrawImage($SourceBitmap, $offsetX, $offsetY, $drawW, $drawH)
        } finally {
            $g.Dispose()
        }

        # Adaptive in-memory quality step-down until JPEG <= MaxBytes (40,960B); never truncate.
        $q = [Math]::Min(100, [Math]::Max(10, $Quality))
        $attempts = 0
        $bytes = $null
        while ($true) {
            $attempts += 1
            $encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
            $encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$q)
            $ms = New-Object System.IO.MemoryStream
            try {
                # GDI+ System.Drawing JPEG encoder always produces 3-channel baseline SOF0 (0xFFC0) for Format24bppRgb
                $resized.Save($ms, $jpegCodec, $encParams)
                $bytes = $ms.ToArray()
            } finally {
                $ms.Dispose()
                $encParams.Dispose()
            }
            if ($bytes.Length -le $MaxBytes -or $q -le 12) {
                break
            }
            $q = [Math]::Max(12, $q - 8)
        }

        if ($bytes.Length -gt $MaxBytes) {
            throw "Unable to compress 512x288 baseline JPEG within $MaxBytes bytes even at quality $q (got $($bytes.Length))"
        }

        return @{
            mediaType = 'image/jpeg'
            width     = $dstW
            height    = $dstH
            bytes     = $bytes
            byteSize  = $bytes.Length
            quality   = $q
            attempts  = $attempts
        }
    } finally {
        $resized.Dispose()
    }
}

function Run-WinRtOcrInMemory {
    param(
        [System.Drawing.Bitmap]$SourceBitmap,
        [int]$OriginX,
        [int]$OriginY
    )
    $lang = [Windows.Globalization.Language]::new('zh-Hans-CN')
    $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
    if ($null -eq $ocrEngine) {
        throw 'WinRT OcrEngine for zh-Hans-CN is unavailable on this machine'
    }

    $bmpMs = New-Object System.IO.MemoryStream
    $ras = $null
    $writer = $null
    $softBmp = $null
    try {
        $SourceBitmap.Save($bmpMs, [System.Drawing.Imaging.ImageFormat]::Bmp)
        $rawBytes = $bmpMs.ToArray()

        $ras = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
        $writer = New-Object Windows.Storage.Streams.DataWriter($ras.GetOutputStreamAt(0))
        $writer.WriteBytes($rawBytes)
        $null = Await-WinRT -WinRtTask ($writer.StoreAsync()) -ResultType ([uint32])
        $null = $ras.Seek(0)

        $decoder = Await-WinRT -WinRtTask ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) -ResultType ([Windows.Graphics.Imaging.BitmapDecoder])
        $softBmp = Await-WinRT -WinRtTask ($decoder.GetSoftwareBitmapAsync()) -ResultType ([Windows.Graphics.Imaging.SoftwareBitmap])
        $ocrResult = Await-WinRT -WinRtTask ($ocrEngine.RecognizeAsync($softBmp)) -ResultType ([Windows.Media.Ocr.OcrResult])

        $lines = @()
        $lineIdx = 0
        foreach ($line in $ocrResult.Lines) {
            $minX = [double]::MaxValue
            $minY = [double]::MaxValue
            $maxX = [double]::MinValue
            $maxY = [double]::MinValue
            $wordsOut = @()
            foreach ($w in $line.Words) {
                $r = $w.BoundingRect
                if ($r.X -lt $minX) { $minX = $r.X }
                if ($r.Y -lt $minY) { $minY = $r.Y }
                if (($r.X + $r.Width) -gt $maxX) { $maxX = ($r.X + $r.Width) }
                if (($r.Y + $r.Height) -gt $maxY) { $maxY = ($r.Y + $r.Height) }
                $wordsOut += @{
                    text = $w.Text
                    x    = [int][Math]::Round($OriginX + $r.X)
                    y    = [int][Math]::Round($OriginY + $r.Y)
                    w    = [int][Math]::Round($r.Width)
                    h    = [int][Math]::Round($r.Height)
                }
            }
            if ($minX -eq [double]::MaxValue) { continue }
            $relX = [int][Math]::Round($minX)
            $relY = [int][Math]::Round($minY)
            $boxW = [int][Math]::Max(1, [Math]::Round($maxX - $minX))
            $boxH = [int][Math]::Max(1, [Math]::Round($maxY - $minY))
            $absX = $OriginX + $relX
            $absY = $OriginY + $relY

            $lines += @{
                index   = $lineIdx
                rawText = $line.Text
                x       = $absX
                y       = $absY
                width   = $boxW
                height  = $boxH
                relX    = $relX
                relY    = $relY
                nx      = [Math]::Round($relX / [double]$SourceBitmap.Width, 4)
                ny      = [Math]::Round($relY / [double]$SourceBitmap.Height, 4)
                nw      = [Math]::Round($boxW / [double]$SourceBitmap.Width, 4)
                nh      = [Math]::Round($boxH / [double]$SourceBitmap.Height, 4)
                centerX = [int][Math]::Round($absX + ($boxW / 2.0))
                centerY = [int][Math]::Round($absY + ($boxH / 2.0))
                words   = $wordsOut
            }
            $lineIdx++
        }

        return @{
            language = $ocrEngine.RecognizerLanguage.LanguageTag
            rawText  = $ocrResult.Text
            lines    = $lines
        }
    } finally {
        if ($null -ne $softBmp) { $softBmp.Dispose() }
        if ($null -ne $writer) { $writer.Dispose() }
        if ($null -ne $ras) { $ras.Dispose() }
        $bmpMs.Dispose()
    }
}

Export-ModuleMember -Function Compute-VisualHash, Encode-JpegInMemory, Run-WinRtOcrInMemory
