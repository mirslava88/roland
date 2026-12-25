param([string]$AssemblyPath = (Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'))
$ErrorActionPreference = 'Stop'

# The window daemon starts with a hidden window (Node's windowsHide). Windows then replaces the
# very first ShowWindow of such a process, including the one inside SetWindowPlacement, with
# SW_HIDE. Run the way the main process runs the daemon (node spawnSync with windowsHide), this
# checks that after WindowApi.PrimeShowWindow a placement put back shows a window instead of
# hiding it. Only a private, never displayed window of this process is touched.
[void][System.Reflection.Assembly]::LoadFrom($AssemblyPath)
Add-Type -ReferencedAssemblies System.dll @"
using System;
using System.Runtime.InteropServices;
public static class FirstShowProbe {
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
    [StructLayout(LayoutKind.Sequential)] public struct WINDOWPLACEMENT { public int length; public int flags; public int showCmd; public POINT ptMinPosition; public POINT ptMaxPosition; public RECT rcNormalPosition; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr CreateWindowEx(uint ex, string cls, string name, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
    [DllImport("user32.dll")] public static extern bool DestroyWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT placement);
    [DllImport("user32.dll")] public static extern bool SetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT placement);
    // 1 when the placement made the fresh window visible, 0 when it stayed hidden, -1 on a Win32 failure.
    public static int ApplyPlacementToFreshWindow() {
        // WS_EX_TOOLWINDOW keeps the zero-sized window out of the taskbar for the moment it is shown.
        IntPtr h = CreateWindowEx(0x80, "Static", "Pdm.NativeWindows first-show probe", 0, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        if (h == IntPtr.Zero) return -1;
        try {
            if (IsWindowVisible(h)) return -1;
            WINDOWPLACEMENT placement = new WINDOWPLACEMENT();
            placement.length = Marshal.SizeOf(placement);
            if (!GetWindowPlacement(h, ref placement)) return -1;
            placement.showCmd = 1;
            if (!SetWindowPlacement(h, ref placement)) return -1;
            return IsWindowVisible(h) ? 1 : 0;
        } finally { DestroyWindow(h); }
    }
}
"@

[Pdm.NativeWindows.WindowApi]::PrimeShowWindow()
[Pdm.NativeWindows.WindowApi]::PrimeShowWindow()
$shown = [FirstShowProbe]::ApplyPlacementToFreshWindow()
if ($shown -ne 1) { throw "A placement put back after PrimeShowWindow did not show the window (result=$shown)" }
Write-Output 'PASS: after PrimeShowWindow a placement put back shows the window'
