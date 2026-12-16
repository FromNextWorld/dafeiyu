/**
 * Win32 Foreground Window Tracker (`src/win-dock.js`)
 * Uses a persistent lightweight hidden PowerShell + Add-Type User32 helper subprocess
 * (zero native node-gyp addons!) to track the active foreground window rectangle.
 */
const { spawn } = require('child_process');
const EventEmitter = require('events');

const PS_HELPER_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

public static class WinDockNative {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    private const int GWL_STYLE = -16;
    private const int GWL_EXSTYLE = -20;
    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    private const int DWMWA_CLOAKED = 14;
    private const uint WS_DISABLED = 0x08000000;
    private const uint WS_CAPTION = 0x00C00000;
    private const uint WS_EX_TRANSPARENT = 0x00000020;
    private const uint WS_EX_TOOLWINDOW = 0x00000080;
    private const uint WS_EX_NOACTIVATE = 0x08000000;

    private static readonly HashSet<string> IgnoredClasses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "NotifyIconOverflowWindow",
        "TaskListThumbnailWnd",
        "Windows.UI.Core.CoreWindow",
        "MultitaskingViewFrame",
        "XamlExplorerHostIslandWindow",
        "Xaml_WindowedPopupClass",
        "ForegroundStaging",
        "ApplicationManager_DesktopShellWindow",
        "EdgeUiInputTopWndClass",
        "EdgeUiInputWndClass",
        "CEF-OSC-WIDGET",
        "DummyDWMListenerWindow",
        "TopLevelWindowForOverflowXamlIsland",
        "IME",
        "MSCTFIME UI",
        "Windows.UI.Composition.DesktopWindowContentBridge"
    };

    private static readonly HashSet<string> IgnoredProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "NVIDIA Overlay",
        "NVIDIA Share",
        "NVDisplay.Container",
        "TextInputHost",
        "SearchHost",
        "SearchApp",
        "StartMenuExperienceHost",
        "ShellExperienceHost",
        "LockApp",
        "GameBar",
        "GameBarFTServer",
        "GameBarPresenceWriter",
        "dwm",
        "sihost",
        "ctfmon",
        "iFlyInput",
        "RivaTunerStatisticsServer"
    };

    private static readonly HashSet<string> IgnoredTitles = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "NVIDIA GeForce Overlay",
        "Windows 输入体验",
        "Program Manager"
    };

    [DllImport("user32.dll")]
    public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("shcore.dll")]
    public static extern int SetProcessDpiAwareness(int value);

    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("shcore.dll")]
    public static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("dwmapi.dll")]
    public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")]
    public static extern int DwmGetWindowAttributeInt(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    public static void EnablePerMonitorDpi() {
        try {
            if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return;
        } catch {}
        try {
            if (SetProcessDpiAwarenessContext(new IntPtr(-3))) return;
        } catch {}
        try {
            if (SetProcessDpiAwareness(2) == 0) return;
        } catch {}
        try {
            SetProcessDPIAware();
        } catch {}
    }

    private static string JsonEscape(string s) {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Replace("\\\\", "\\\\\\\\").Replace("\\"", "\\\\\\"").Replace("\\r", "").Replace("\\n", " ");
    }

    public static bool TryGetBounds(IntPtr hWnd, out RECT dwmRect, out RECT winRect) {
        dwmRect = new RECT();
        winRect = new RECT();
        bool hasWin = GetWindowRect(hWnd, out winRect);
        int hr = -1;
        try {
            hr = DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out dwmRect, Marshal.SizeOf(typeof(RECT)));
        } catch {
            hr = -1;
        }
        if (hr == 0 && (dwmRect.Right - dwmRect.Left) > 0 && (dwmRect.Bottom - dwmRect.Top) > 0) {
            if (!hasWin) winRect = dwmRect;
            return true;
        }
        dwmRect = winRect;
        return hasWin;
    }

    public static string QueryForeground(uint ignorePid) {
        IntPtr hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return "{\\"valid\\":false,\\"reason\\":\\"none\\",\\"fullscreen\\":false}";
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return "{\\"valid\\":false,\\"reason\\":\\"minimized\\",\\"fullscreen\\":false}";

        int cloaked = 0;
        try {
            if (DwmGetWindowAttributeInt(hwnd, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0) {
                return "{\\"valid\\":false,\\"reason\\":\\"cloaked\\",\\"fullscreen\\":false}";
            }
        } catch {}

        uint pid = 0;
        GetWindowThreadProcessId(hwnd, out pid);
        if (pid == ignorePid || pid == 0) return "{\\"valid\\":false,\\"reason\\":\\"self\\",\\"fullscreen\\":false}";

        uint style = unchecked((uint)GetWindowLong(hwnd, GWL_STYLE));
        uint exStyle = unchecked((uint)GetWindowLong(hwnd, GWL_EXSTYLE));
        if ((style & WS_DISABLED) != 0) {
            return "{\\"valid\\":false,\\"reason\\":\\"disabled\\",\\"fullscreen\\":false}";
        }
        if ((exStyle & (WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE)) != 0) {
            return "{\\"valid\\":false,\\"reason\\":\\"overlay_exstyle\\",\\"fullscreen\\":false}";
        }

        StringBuilder cls = new StringBuilder(128);
        GetClassName(hwnd, cls, cls.Capacity);
        string className = cls.ToString();

        StringBuilder titleSb = new StringBuilder(256);
        GetWindowText(hwnd, titleSb, titleSb.Capacity);
        string title = titleSb.ToString().Trim();

        string procName = "";
        try {
            using (Process p = Process.GetProcessById((int)pid)) {
                procName = p.ProcessName ?? "";
            }
        } catch {
            procName = "";
        }

        if (IgnoredClasses.Contains(className) ||
            (!string.IsNullOrEmpty(procName) && IgnoredProcesses.Contains(procName)) ||
            (!string.IsNullOrEmpty(title) && IgnoredTitles.Contains(title))) {
            return "{\\"valid\\":false,\\"reason\\":\\"shell\\",\\"className\\":\\"" + JsonEscape(className) + "\\",\\"processName\\":\\"" + JsonEscape(procName) + "\\",\\"fullscreen\\":false}";
        }

        RECT r;
        RECT wr;
        if (!TryGetBounds(hwnd, out r, out wr)) return "{\\"valid\\":false,\\"reason\\":\\"norect\\",\\"fullscreen\\":false}";

        double dpiScale = 1.0;
        int monW = 0;
        int monH = 0;
        int workW = 0;
        int workH = 0;
        bool coversMonitor = false;

        try {
            IntPtr hMon = MonitorFromWindow(hwnd, 2); // MONITOR_DEFAULTTONEAREST
            if (hMon != IntPtr.Zero) {
                try {
                    uint dpiX = 96;
                    uint dpiY = 96;
                    if (GetDpiForMonitor(hMon, 0, out dpiX, out dpiY) == 0 && dpiX > 0) {
                        dpiScale = dpiX / 96.0;
                    }
                } catch {}

                MONITORINFO mi = new MONITORINFO();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
                if (GetMonitorInfo(hMon, ref mi)) {
                    monW = mi.rcMonitor.Right - mi.rcMonitor.Left;
                    monH = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                    workW = mi.rcWork.Right - mi.rcWork.Left;
                    workH = mi.rcWork.Bottom - mi.rcWork.Top;
                    if (monW > 0 && monH > 0 &&
                        r.Left <= mi.rcMonitor.Left &&
                        r.Top <= mi.rcMonitor.Top &&
                        r.Right >= mi.rcMonitor.Right &&
                        r.Bottom >= mi.rcMonitor.Bottom &&
                        wr.Left <= mi.rcMonitor.Left &&
                        wr.Top <= mi.rcMonitor.Top &&
                        wr.Right >= mi.rcMonitor.Right &&
                        wr.Bottom >= mi.rcMonitor.Bottom) {
                        coversMonitor = true;
                    }
                }
            }
        } catch {
            coversMonitor = false;
        }

        int w = r.Right - r.Left;
        int h = r.Bottom - r.Top;
        int minW = (int)Math.Round(260 * dpiScale);
        int minH = (int)Math.Round(180 * dpiScale);
        if (w < minW || h < minH) {
            return "{\\"valid\\":false,\\"reason\\":\\"tiny\\",\\"width\\":" + w + ",\\"height\\":" + h + ",\\"fullscreen\\":false}";
        }

        bool isZoomed = IsZoomed(hwnd);
        bool hasCaption = (style & WS_CAPTION) == WS_CAPTION;
        bool isFullscreen = coversMonitor && !(isZoomed && hasCaption);

        return String.Format(
            CultureInfo.InvariantCulture,
            "{{\\"valid\\":true,\\"hwnd\\":\\"{0}\\",\\"pid\\":{1},\\"className\\":\\"{2}\\",\\"processName\\":\\"{3}\\",\\"left\\":{4},\\"top\\":{5},\\"right\\":{6},\\"bottom\\":{7},\\"width\\":{8},\\"height\\":{9},\\"dpiScale\\":{10:0.###},\\"isZoomed\\":{11},\\"monWidth\\":{12},\\"monHeight\\":{13},\\"workWidth\\":{14},\\"workHeight\\":{15},\\"fullscreen\\":{16}}}",
            hwnd.ToInt64(),
            pid,
            JsonEscape(className),
            JsonEscape(procName),
            r.Left,
            r.Top,
            r.Right,
            r.Bottom,
            w,
            h,
            dpiScale,
            isZoomed ? "true" : "false",
            monW,
            monH,
            workW,
            workH,
            isFullscreen ? "true" : "false"
        );
    }
}
"@
[WinDockNative]::EnablePerMonitorDpi()
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ignorePid = [uint32]$env:PET_IGNORE_PID
Write-Output '{"ready":true}'
[Console]::Out.Flush()
while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line -or $line -eq 'EXIT') { break }
    $json = [WinDockNative]::QueryForeground($ignorePid)
    Write-Output $json
    [Console]::Out.Flush()
}
`;

class WinDockTracker extends EventEmitter {
  constructor(ownPid) {
    super();
    this.ownPid = ownPid || process.pid;
    this.proc = null;
    this.ready = false;
    this.buffer = '';
    this.pollTimer = null;
    this.inFlight = false;
    this.lastRect = null;
    this.pendingResolvers = [];
    this.disposed = false;
  }

  _spawnHelper() {
    if (this.proc || this.disposed) return;
    const encoded = Buffer.from(PS_HELPER_SCRIPT, 'utf16le').toString('base64');
    const childEnv = { ...process.env, PET_IGNORE_PID: String(this.ownPid) };
    this.proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        env: childEnv,
      }
    );

    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let nl;
      while ((nl = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, nl).trim();
        this.buffer = this.buffer.slice(nl + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.ready) {
            this.ready = true;
            this.emit('ready');
            continue;
          }
          this.inFlight = false;
          if (msg.valid) {
            this.lastRect = msg;
          }
          this.emit('sample', msg);
          if (this.pendingResolvers.length > 0) {
            const resolve = this.pendingResolvers.shift();
            resolve(msg);
          }
        } catch {
          this.inFlight = false;
        }
      }
    });

    this.proc.on('exit', () => {
      this.proc = null;
      this.ready = false;
      this.inFlight = false;
      while (this.pendingResolvers.length > 0) {
        const resolve = this.pendingResolvers.shift();
        resolve({ valid: false, reason: 'exited' });
      }
    });

    this.proc.on('error', () => {
      this.proc = null;
      this.ready = false;
      this.inFlight = false;
    });
  }

  start(intervalMs = 130) {
    if (this.disposed) return;
    this._spawnHelper();
    if (this.pollTimer && this.currentIntervalMs === intervalMs) return;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.currentIntervalMs = intervalMs;
    this.pollTimer = setInterval(() => {
      if (!this.proc || !this.ready || this.inFlight) return;
      this.inFlight = true;
      try {
        this.proc.stdin.write('POLL\n');
      } catch {
        this.inFlight = false;
      }
    }, intervalMs);
  }

  stop() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this._killHelper();
  }

  _killHelper() {
    if (!this.proc) return;
    const p = this.proc;
    this.proc = null;
    this.ready = false;
    this.inFlight = false;
    try {
      p.stdin.write('EXIT\n');
      p.stdin.end();
    } catch {}
    setTimeout(() => {
      try {
        if (!p.killed) p.kill();
      } catch {}
    }, 150);
  }

  queryOnce(timeoutMs = 3500) {
    return new Promise((resolve) => {
      if (this.disposed) return resolve({ valid: false, reason: 'disposed' });
      this._spawnHelper();
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(val);
      };
      const timer = setTimeout(() => finish({ valid: false, reason: 'timeout' }), timeoutMs);
      const sendPoll = () => {
        if (!this.proc) return finish({ valid: false, reason: 'no_proc' });
        this.pendingResolvers.push(finish);
        try {
          this.proc.stdin.write('POLL\n');
        } catch {
          finish({ valid: false, reason: 'write_err' });
        }
      };
      if (this.ready) {
        sendPoll();
      } else {
        this.once('ready', sendPoll);
      }
    });
  }

  dispose() {
    this.disposed = true;
    this.stop();
  }
}

function clampVal(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Compute target window top-left for `screen-bottom` docking so that:
 * - Character shoe bottom (`winY + stageH`) sits cleanly on `workArea.y + workArea.height`
 * - Character body horizontally stays within `[workArea.x, workArea.x + workArea.width]`
 *   while allowing transparent stage side wings to extend smoothly into screen corners.
 */
function computeScreenBottomDockPosition(currentX, workArea, layout) {
  const stageW = layout.stageW;
  const stageH = layout.stageH;
  const petW = layout.petW;
  const petOffsetX = Math.round((stageW - petW) / 2);
  let minX = workArea.x - petOffsetX;
  let maxX = workArea.x + workArea.width - petOffsetX - petW;
  if (minX > maxX) {
    const mid = Math.round(workArea.x + (workArea.width - stageW) / 2);
    minX = mid;
    maxX = mid;
  }
  return {
    x: Math.round(clampVal(currentX, minX, maxX)),
    y: Math.round(workArea.y + workArea.height - stageH),
  };
}

/**
 * Compute target window top-left for `window-top` docking so that:
 * - Character horizontal center (`winX + stageW / 2`) sits cleanly near `rect.right - 28 - petW / 2`
 * - Character shoe sole (`winY + stageH - petH * 0.08`) perches on `rect.top` without floating or sinking
 * - Character body stays inside `workArea` while allowing transparent stage wings/top bubble pad to fit cleanly.
 */
function computeWindowTopDockPosition(rect, workArea, layout) {
  const stageW = layout.stageW;
  const stageH = layout.stageH;
  const petW = layout.petW;
  const petH = layout.petH;
  const petOffsetX = Math.round((stageW - petW) / 2);
  const topPad = Math.max(0, stageH - petH);

  // Align character right edge 28px inside foreground window right edge
  const rawX = rect.right - petW - petOffsetX - 28;
  // Character feet sit around ~92% of petH canvas height, so +8% petH rests shoe soles cleanly on rect.top
  const rawY = rect.top - stageH + Math.round(petH * 0.08);

  let minX = workArea.x - petOffsetX + 4;
  let maxX = workArea.x + workArea.width - petOffsetX - petW - 4;
  if (minX > maxX) {
    const mid = Math.round(workArea.x + (workArea.width - stageW) / 2);
    minX = mid;
    maxX = mid;
  }
  let minY = workArea.y - topPad;
  let maxY = workArea.y + workArea.height - stageH;
  if (minY > maxY) {
    minY = workArea.y;
    maxY = workArea.y;
  }

  return {
    x: Math.round(clampVal(rawX, minX, maxX)),
    y: Math.round(clampVal(rawY, minY, maxY)),
  };
}

function physicalRectToDip(rect, screenApi) {
  if (!rect || typeof rect !== 'object') return rect;
  const left = Number(rect.left) || 0;
  const top = Number(rect.top) || 0;
  const right = Number(rect.right) || 0;
  const bottom = Number(rect.bottom) || 0;
  if (screenApi && typeof screenApi.screenToDipPoint === 'function') {
    try {
      const tl = screenApi.screenToDipPoint({ x: Math.round(left), y: Math.round(top) });
      const br = screenApi.screenToDipPoint({ x: Math.round(right), y: Math.round(bottom) });
      return {
        ...rect,
        left: tl.x,
        top: tl.y,
        right: br.x,
        bottom: br.y,
        width: Math.max(0, br.x - tl.x),
        height: Math.max(0, br.y - tl.y),
      };
    } catch {}
  }
  const scale = Number(rect.dpiScale) > 0 ? Number(rect.dpiScale) : 1;
  const dl = Math.round(left / scale);
  const dt = Math.round(top / scale);
  const dr = Math.round(right / scale);
  const db = Math.round(bottom / scale);
  return {
    ...rect,
    left: dl,
    top: dt,
    right: dr,
    bottom: db,
    width: Math.max(0, dr - dl),
    height: Math.max(0, db - dt),
  };
}

module.exports = {
  WinDockTracker,
  computeScreenBottomDockPosition,
  computeWindowTopDockPosition,
  physicalRectToDip,
};
