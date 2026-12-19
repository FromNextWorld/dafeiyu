param(
    [Parameter(Mandatory = $true)][string]$OutPath,
    [Parameter(Mandatory = $true)][string]$SpecBase64
)

$ErrorActionPreference = 'Stop'

# Guard: never write test images inside the project directory
$fullOut = [System.IO.Path]::GetFullPath($OutPath)
$tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
if (-not $fullOut.StartsWith($tempRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to write sample image outside TEMP directory: $fullOut"
}

$specJson = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($SpecBase64))
$spec = $specJson | ConvertFrom-Json

Add-Type -AssemblyName System.Drawing

$w = 1920
$h = 1080
$bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)

try {
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

    # 1. Rich palace night banquet backdrop (warm vermilion/amber/deep indigo gradient + architectural lines & lanterns)
    $bgRect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
    $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $bgRect,
        [System.Drawing.Color]::FromArgb(255, 28, 16, 22),
        [System.Drawing.Color]::FromArgb(255, 78, 34, 24),
        45.0
    )
    $g.FillRectangle($bgBrush, $bgRect)
    $bgBrush.Dispose()

    # Palace wooden lattice & crimson pillars for realistic FMV texture density
    $pillarBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 102, 24, 20))
    $goldPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(140, 218, 174, 96), 3)
    $latticePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(75, 198, 152, 84), 2)

    foreach ($px in @(90, 420, 1480, 1780)) {
        $g.FillRectangle($pillarBrush, $px, 0, 56, $h)
        $g.DrawRectangle($goldPen, $px, 0, 56, $h)
    }

    for ($gx = 160; $gx -lt 1460; $gx += 90) {
        $g.DrawLine($latticePen, $gx, 80, $gx, 760)
    }
    for ($gy = 120; $gy -lt 760; $gy += 80) {
        $g.DrawLine($latticePen, 160, $gy, 1460, $gy)
    }

    # Glowing palace lanterns & bokeh
    $rand = New-Object System.Random(4148240)
    for ($i = 0; $i -lt 55; $i++) {
        $lx = $rand.Next(40, 1860)
        $ly = $rand.Next(40, 780)
        $lr = $rand.Next(18, 72)
        $alpha = $rand.Next(25, 80)
        $glow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($alpha, 255, 188, 92))
        $g.FillEllipse($glow, $lx, $ly, $lr, $lr)
        $glow.Dispose()
    }

    # Subtle fabric & palace floor detail waves
    $wavePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(55, 240, 195, 120), 2)
    for ($k = 0; $k -lt 28; $k++) {
        $yBase = 160 + $k * 24
        $g.DrawBezier($wavePen, 120, $yBase, 520, $yBase - 35, 920, $yBase + 40, 1420, $yBase - 15)
    }
    $wavePen.Dispose()

    # Stylized palace character silhouette on the left-center
    $robeBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(225, 132, 30, 38))
    $goldTrim = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(210, 232, 192, 108), 4)
    $g.FillEllipse($robeBrush, 360, 210, 180, 210)
    $g.FillPolygon($robeBrush, @(
        (New-Object System.Drawing.Point(250, 860)),
        (New-Object System.Drawing.Point(345, 420)),
        (New-Object System.Drawing.Point(560, 420)),
        (New-Object System.Drawing.Point(675, 860))
    ))
    $g.DrawPolygon($goldTrim, @(
        (New-Object System.Drawing.Point(250, 860)),
        (New-Object System.Drawing.Point(345, 420)),
        (New-Object System.Drawing.Point(560, 420)),
        (New-Object System.Drawing.Point(675, 860))
    ))
    $robeBrush.Dispose()
    $goldTrim.Dispose()
    $pillarBrush.Dispose()
    $goldPen.Dispose()
    $latticePen.Dispose()

    # 2. Top-left chapter HUD badge
    $hudBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(185, 18, 14, 22))
    $g.FillRectangle($hudBg, 48, 30, 520, 54)
    $hudFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 22, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $hudTextBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 240, 212, 152))
    $g.DrawString($spec.chapterHud, $hudFont, $hudTextBrush, 68, 42)
    $hudBg.Dispose()
    $hudFont.Dispose()
    $hudTextBrush.Dispose()

    # 3. Three distinct clickable palace choice buttons on the right side
    $btnBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(228, 26, 22, 36))
    $btnBorder = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 226, 186, 108), 3)
    $btnFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 30, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $btnTextBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 248, 232))

    $btnX = 1120
    $btnW = 680
    $btnH = 88
    $btnYs = @(260, 396, 532)
    for ($idx = 0; $idx -lt $spec.choices.Count; $idx++) {
        $by = $btnYs[$idx]
        $g.FillRectangle($btnBg, $btnX, $by, $btnW, $btnH)
        $g.DrawRectangle($btnBorder, $btnX, $by, $btnW, $btnH)
        $g.DrawString($spec.choices[$idx], $btnFont, $btnTextBrush, ($btnX + 34), ($by + 24))
    }
    $btnBg.Dispose()
    $btnBorder.Dispose()
    $btnFont.Dispose()
    $btnTextBrush.Dispose()

    # 4. Bottom drama subtitle bar (high-contrast crisp Chinese dialogue)
    $subBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(215, 10, 10, 16))
    $g.FillRectangle($subBg, 140, 870, 1640, 152)
    $subBorder = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(160, 220, 180, 100), 2)
    $g.DrawRectangle($subBorder, 140, 870, 1640, 152)

    $subFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 36, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $subBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 255, 255))
    $g.DrawString($spec.subtitleLine1, $subFont, $subBrush, 200, 898)
    if (-not [string]::IsNullOrEmpty($spec.subtitleLine2)) {
        $g.DrawString($spec.subtitleLine2, $subFont, $subBrush, 200, 954)
    }

    $subBg.Dispose()
    $subBorder.Dispose()
    $subFont.Dispose()
    $subBrush.Dispose()

    $bmp.Save($fullOut, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Output "CREATED:$fullOut"
} finally {
    $g.Dispose()
    $bmp.Dispose()
}
