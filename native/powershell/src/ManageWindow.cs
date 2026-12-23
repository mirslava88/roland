// Prebuilt interop for scripts/manage-window.ps1, loaded from scripts/lib/Pdm.PsNative.dll by
// scripts/build-powershell-assembly.mjs. Keep every type, member and signature that
// the PowerShell script relies on unchanged.

using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class WinMgr {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr dpiContext);

    // Electron sends physical display coordinates. GetWindowRect from an
    // ordinary PowerShell helper is DPI-virtualized on a scaled operator
    // monitor, so the secondary taskbar can appear to intersect that monitor.
    public static bool GetPhysicalWindowRect(IntPtr hWnd, out RECT rect) {
        IntPtr previous = SetThreadDpiAwarenessContext(new IntPtr(-4));
        if (previous == IntPtr.Zero) {
            rect = new RECT();
            return false;
        }
        try { return GetWindowRect(hWnd, out rect); }
        finally { SetThreadDpiAwarenessContext(previous); }
    }

    [DllImport("user32.dll")]
    public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);

    // Explorer owns these windows on another UI thread. Never block waiting
    // for that thread inside synchronous ShowWindow during monitor hot-plug.
    public static bool SetTaskbarVisible(IntPtr hWnd, bool visible) {
        if (IsWindowVisible(hWnd) == visible) return true;
        if (!ShowWindowAsync(hWnd, visible ? 5 : 0)) return false;
        for (int attempt = 0; attempt < 25; attempt++) {
            if (!IsWindow(hWnd)) return false;
            if (IsWindowVisible(hWnd) == visible) return true;
            System.Threading.Thread.Sleep(20);
        }
        return IsWindowVisible(hWnd) == visible;
    }

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    [DllImport("user32.dll")]
    public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);

    [DllImport("gdi32.dll")]
    public static extern IntPtr CreateRoundRectRgn(int left, int top, int right, int bottom, int widthEllipse, int heightEllipse);

    [DllImport("gdi32.dll")]
    public static extern bool DeleteObject(IntPtr hObject);

    [DllImport("dwmapi.dll")]
    public static extern int DwmSetWindowAttribute(IntPtr hWnd, int attribute, ref int value, int valueSize);

    [DllImport("user32.dll")]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left, Top, Right, Bottom;
    }

    public const int SW_HIDE = 0;
    public const int SW_SHOWNORMAL = 1;
    public const int SW_SHOWMAXIMIZED = 3;
    public const int SW_SHOW = 5;
    public const int SW_MINIMIZE = 6;
    public const int SW_RESTORE = 9;
    public const uint WM_CLOSE = 0x0010;

    public static void ClearWindowRegion(IntPtr hWnd) {
        SetWindowRgn(hWnd, IntPtr.Zero, true);
    }

    public static bool ApplyRoundedWindowRegion(IntPtr hWnd, int width, int height, int radius) {
        // On Windows 11 use the compositor's native corner preference. A GDI
        // region set by this PowerShell helper is DPI-virtualized against the
        // 150% control display even when the Office HWND lives on a 100%
        // output display (for example 1354x762 became a 903x509 visible
        // region). DWM rounds the real HWND without changing its dimensions.
        const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        const int DWMWCP_DONOTROUND = 1;
        const int DWMWCP_ROUND = 2;
        int preference = radius > 0 ? DWMWCP_ROUND : DWMWCP_DONOTROUND;
        ClearWindowRegion(hWnd);
        int dwmResult = DwmSetWindowAttribute(
            hWnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            ref preference,
            Marshal.SizeOf(typeof(int))
        );
        if (dwmResult >= 0) return true;

        // Windows 10 does not expose the DWM corner preference. Keep a GDI
        // fallback there; mixed-DPI correction can be added if that platform
        // is used for a program-scene output.
        if (radius <= 0) {
            return true;
        }
        int diameter = Math.Max(2, radius * 2);
        IntPtr region = CreateRoundRectRgn(0, 0, Math.Max(1, width) + 1, Math.Max(1, height) + 1, diameter, diameter);
        if (region == IntPtr.Zero) return false;
        int applied = SetWindowRgn(hWnd, region, true);
        // After a successful SetWindowRgn Windows owns the HRGN. Delete it
        // only when ownership was not transferred.
        if (applied == 0) DeleteObject(region);
        return applied != 0;
    }

    // Move window to target monitor and maximize (fills entire screen).
    public static void MoveToMonitorAndMaximize(IntPtr hWnd, int monX, int monY, int monW, int monH) {
        ClearWindowRegion(hWnd);
        int cx = monX + (monW / 2) - 400;
        int cy = monY + (monH / 2) - 300;
        bool wasIconic = IsIconic(hWnd);
        ShowWindow(hWnd, wasIconic ? SW_RESTORE : SW_SHOWNORMAL);
        // Word applies its saved normal placement asynchronously while
        // leaving the minimized state. Moving before that completes appears
        // to work, then Word overwrites the position back to the primary
        // monitor. Wait only on the minimized path before routing the HWND.
        if (wasIconic) System.Threading.Thread.Sleep(350);
        MoveWindow(hWnd, cx, cy, 800, 600, true);
        System.Threading.Thread.Sleep(250);
        ShowWindow(hWnd, SW_SHOWMAXIMIZED);
    }

    // Place a native Office document inside the independent content pane of
    // the program scene. It must remain a normal window: maximizing would make
    // Word/Excel cover the backdrop and participant again.
    public static bool MoveToRectAndShow(IntPtr hWnd, int x, int y, int width, int height, int cornerRadius) {
        bool wasIconic = IsIconic(hWnd);
        ShowWindow(hWnd, wasIconic ? SW_RESTORE : SW_SHOWNORMAL);
        if (wasIconic) System.Threading.Thread.Sleep(350);
        ClearWindowRegion(hWnd);
        bool moved = MoveWindow(hWnd, x, y, Math.Max(1, width), Math.Max(1, height), true);
        System.Threading.Thread.Sleep(200);
        bool clipped = ApplyRoundedWindowRegion(hWnd, width, height, cornerRadius);
        ShowWindow(hWnd, SW_SHOW);
        return moved && clipped;
    }

    // Move window to target monitor with margin so backdrop is visible behind.
    public static void MoveToMonitorWithMargin(IntPtr hWnd, int monX, int monY, int monW, int monH, int margin) {
        ShowWindow(hWnd, SW_SHOWNORMAL);
        // First move small window to target monitor center
        int cx = monX + (monW / 2) - 400;
        int cy = monY + (monH / 2) - 300;
        MoveWindow(hWnd, cx, cy, 800, 600, true);
        System.Threading.Thread.Sleep(200);
        // Now resize with margin on all sides
        MoveWindow(hWnd, monX + margin, monY + margin, monW - margin * 2, monH - margin * 2, true);
    }

    public static List<IntPtr> FindWindowsByTitle(string search) {
        var result = new List<IntPtr>();
        string lower = search.ToLower();
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            int len = GetWindowTextLength(hWnd);
            if (len == 0) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            if (sb.ToString().ToLower().Contains(lower)) {
                result.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);
        return result;
    }

    public static List<IntPtr> FindTaskbars() {
        var result = new List<IntPtr>();
        var main = FindWindow("Shell_TrayWnd", null);
        if (main != IntPtr.Zero) result.Add(main);
        EnumWindows((hWnd, lParam) => {
            var sb = new StringBuilder(256);
            GetClassName(hWnd, sb, sb.Capacity);
            if (sb.ToString() == "Shell_SecondaryTrayWnd") {
                result.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);
        return result;
    }
}
