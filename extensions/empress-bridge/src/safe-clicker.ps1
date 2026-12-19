param(
    [Parameter(Mandatory = $true)][int]$X,
    [Parameter(Mandatory = $true)][int]$Y,
    [int]$FailsafeMargin = 12,
    [int]$SettleMs = 80
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Windows.Forms

$clickerCode = @'
using System;
using System.Runtime.InteropServices;

public static class SafeMouseWin32 {
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int X;
        public int Y;
    }

    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;

    [DllImport("user32.dll")]
    public static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int X, int Y);

    [DllImport("user32.dll")]
    public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    private static extern IntPtr SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    public static void EnableDpiAwareness() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
        catch { try { SetProcessDPIAware(); } catch {} }
    }
}
'@

Add-Type -TypeDefinition $clickerCode -Language CSharp
[SafeMouseWin32]::EnableDpiAwareness()

function Assert-NotTopLeftFailsafe {
    $pt = New-Object SafeMouseWin32+POINT
    [void][SafeMouseWin32]::GetCursorPos([ref]$pt)
    if ($pt.X -le $FailsafeMargin -and $pt.Y -le $FailsafeMargin) {
        $abort = @{
            ok = $false
            aborted = $true
            reason = 'FAILSAFE_TOPLEFT_CORNER'
            cursor = @{ x = $pt.X; y = $pt.Y }
        }
        Write-Output ($abort | ConvertTo-Json -Compress)
        exit 42
    }
}

# Pre-move failsafe check
Assert-NotTopLeftFailsafe

# Reject target inside failsafe corner itself
if ($X -le $FailsafeMargin -and $Y -le $FailsafeMargin) {
    $abortTarget = @{
        ok = $false
        aborted = $true
        reason = 'TARGET_IN_FAILSAFE_CORNER'
        target = @{ x = $X; y = $Y }
    }
    Write-Output ($abortTarget | ConvertTo-Json -Compress)
    exit 42
}

$vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($X -lt $vs.Left -or $X -gt $vs.Right -or $Y -lt $vs.Top -or $Y -gt $vs.Bottom) {
    throw "Target coordinate ($X, $Y) outside virtual screen bounds ($($vs.Left),$($vs.Top),$($vs.Width)x$($vs.Height))"
}

[void][SafeMouseWin32]::SetCursorPos($X, $Y)
Start-Sleep -Milliseconds ([Math]::Max(20, $SettleMs))

# Re-check failsafe right before mouse click in case user slammed cursor to (0,0)
Assert-NotTopLeftFailsafe

[SafeMouseWin32]::mouse_event([SafeMouseWin32]::MOUSEEVENTF_LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 35
[SafeMouseWin32]::mouse_event([SafeMouseWin32]::MOUSEEVENTF_LEFTUP, 0, 0, 0, [UIntPtr]::Zero)

$result = @{
    ok = $true
    clicked = $true
    target = @{ x = $X; y = $Y }
}
Write-Output ($result | ConvertTo-Json -Compress)
exit 0
