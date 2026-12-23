// Prebuilt interop for scripts/powerpoint-daemon.ps1, loaded from scripts/lib/Pdm.PsNative.dll by
// scripts/build-powershell-assembly.mjs. Keep every type, member and signature that
// the PowerShell script relies on unchanged.

// The using directives and the class shell reproduce what Add-Type -MemberDefinition
// generated before: implicit System / System.Runtime.InteropServices imports plus the
// -UsingNamespace list, wrapped as "namespace PptDaemon { public class Native { ... } }".
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Collections.Generic;

namespace PptDaemon
{
    public class Native
    {
        [System.Runtime.InteropServices.DllImport("winmm.dll", EntryPoint = "timeBeginPeriod")]
        public static extern uint TimeBeginPeriod(uint uPeriod);
        [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
        public static extern int DwmFlush();
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowPos(System.IntPtr hWnd, System.IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern System.IntPtr BeginDeferWindowPos(int count);
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern System.IntPtr DeferWindowPos(System.IntPtr batch, System.IntPtr hwnd, System.IntPtr after, int x, int y, int width, int height, uint flags);
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern bool EndDeferWindowPos(System.IntPtr batch);
        public static bool PromoteWarmedOutput(System.IntPtr next, System.IntPtr previous) {
            if (next == System.IntPtr.Zero || previous == System.IntPtr.Zero || next == previous ||
                !IsWindow(next) || !IsWindow(previous)) return false;
            System.IntPtr batch = BeginDeferWindowPos(2);
            if (batch == System.IntPtr.Zero) return false;
            // NOACTIVATE | NOMOVE | NOSIZE: change only prepared windows' Z-order,
            // together in one screen-refreshing cycle.
            batch = DeferWindowPos(batch, next, System.IntPtr.Zero, 0, 0, 0, 0, 0x13);
            if (batch == System.IntPtr.Zero) return false;
            batch = DeferWindowPos(batch, previous, new System.IntPtr(1), 0, 0, 0, 0, 0x13);
            return batch != System.IntPtr.Zero && EndDeferWindowPos(batch);
        }
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern int SetWindowRgn(System.IntPtr hWnd, System.IntPtr hRgn, bool bRedraw);
        [System.Runtime.InteropServices.DllImport("gdi32.dll", SetLastError = true)]
        public static extern System.IntPtr CreateRectRgn(int left, int top, int right, int bottom);
        [System.Runtime.InteropServices.DllImport("gdi32.dll", SetLastError = true)]
        public static extern System.IntPtr CreateRoundRectRgn(int left, int top, int right, int bottom, int width, int height);
        [System.Runtime.InteropServices.DllImport("gdi32.dll")]
        public static extern bool DeleteObject(System.IntPtr hObject);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern System.IntPtr SetThreadDpiAwarenessContext(System.IntPtr dpiContext);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool ShowWindow(System.IntPtr hWnd, int nCmdShow);
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true, CharSet = System.Runtime.InteropServices.CharSet.Auto)]
        public static extern int GetClassName(System.IntPtr hWnd, System.Text.StringBuilder lpClassName, int nMaxCount);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool IsWindowVisible(System.IntPtr hWnd);
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint processId);
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern int GetWindowLong(System.IntPtr hWnd, int nIndex);
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern int SetWindowLong(System.IntPtr hWnd, int nIndex, int value);
        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetLayeredWindowAttributes(System.IntPtr hwnd, uint key, byte alpha, uint flags);
        private static readonly object _transparentEditorLock = new object();
        private static long _transparentEditorHwnd;
        private static long _transparentEditorPid;
        private static int _transparentEditorStyle;
        private static long _linkedPicturesScope;
        private static long _linkedPicturesScopePid;
        public static long BeginLinkedPicturesEditorScope(long processId) {
            lock (_transparentEditorLock) { _linkedPicturesScopePid = processId; return ++_linkedPicturesScope; }
        }
        public static bool ExposeEditorForLinkedPictures(long hwnd, long processId, long scope) {
            lock (_transparentEditorLock) {
                if (scope <= 0 || scope != _linkedPicturesScope || processId != _linkedPicturesScopePid) return false;
                var window = (System.IntPtr)hwnd;
                if (hwnd == 0 || processId <= 0 || !IsWindow(window) || GetWindowProcessId(hwnd) != processId) return false;
                var name = new System.Text.StringBuilder(64);
                GetClassName(window, name, name.Capacity);
                if (name.ToString() != "PPTFrameClass") return false;
                if (_transparentEditorHwnd == hwnd) {
                    // Open/Run can hide the editor again after the scope was armed.
                    // Keep its alpha=0 frame accessible until command completion.
                    return SetWindowPos(window, new System.IntPtr(1), 0, 0, 0, 0, 0x53);
                }
                if (_transparentEditorHwnd != 0) return false;
                int style = GetWindowLong(window, -20);
                // Do not overwrite pre-existing transparency from Office/add-ins.
                if ((style & 0x80000) != 0) return false;
                ShowWindow(window, 0);
                SetWindowLong(window, -20, style | 0x80000);
                if (!SetLayeredWindowAttributes(window, 0, 0, 2)) {
                    SetWindowLong(window, -20, style);
                    return false;
                }
                _transparentEditorPid = processId;
                _transparentEditorStyle = style;
                System.Threading.Interlocked.Exchange(ref _transparentEditorHwnd, hwnd);
                // Visible to accessibility, alpha=0 to the operator/audience; bottom
                // Z-order, no activation, no geometry changes, no slideshow HWNDs.
                if (SetWindowPos(window, new System.IntPtr(1), 0, 0, 0, 0, 0x53)) return true;
                RestoreLinkedPicturesEditor();
                return false;
            }
        }
        public static void RestoreLinkedPicturesEditor() {
            lock (_transparentEditorLock) {
                _linkedPicturesScope++;
                _linkedPicturesScopePid = 0;
                long hwnd = System.Threading.Interlocked.Read(ref _transparentEditorHwnd);
                if (hwnd == 0) return;
                var window = (System.IntPtr)hwnd;
                if (IsWindow(window) && GetWindowProcessId(hwnd) == _transparentEditorPid) {
                    ShowWindow(window, 0); // hide BEFORE removing alpha=0
                    SetWindowLong(window, -20, _transparentEditorStyle);
                }
                System.Threading.Interlocked.Exchange(ref _transparentEditorHwnd, 0);
                _transparentEditorPid = 0;
            }
        }
        public delegate bool EnumWindowsProc(System.IntPtr hWnd, System.IntPtr lParam);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, System.IntPtr lParam);

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        public struct POINT { public int X; public int Y; }
        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        public struct WINDOWPLACEMENT {
            public int length;
            public int flags;
            public int showCmd;
            public POINT ptMinPosition;
            public POINT ptMaxPosition;
            public RECT rcNormalPosition;
        }
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool GetWindowRect(System.IntPtr hWnd, out RECT lpRect);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool GetWindowPlacement(System.IntPtr hWnd, ref WINDOWPLACEMENT lpwndpl);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool GetClientRect(System.IntPtr hWnd, out RECT lpRect);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool ClientToScreen(System.IntPtr hWnd, ref POINT lpPoint);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool GetCursorPos(out POINT lpPoint);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool SetCursorPos(int X, int Y);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern System.IntPtr GetForegroundWindow();
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(System.IntPtr hWnd);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool IsWindow(System.IntPtr hWnd);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, System.UIntPtr dwExtraInfo);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        public static extern bool PrintWindow(System.IntPtr hWnd, System.IntPtr hdcBlt, uint nFlags);

        // Find all visible "screenClass" (PP slideshow) top-level HWNDs. Used by
        // parallel poller to catch the NEWLY-created slideshow window the instant
        // PP spawns it during Run(), before the DWM compositor paints a frame with
        // it topmost above our overlay.
        public static System.Collections.Generic.List<long> FindSlideShowHwnds() {
            var result = new System.Collections.Generic.List<long>();
            EnumWindows((hWnd, lParam) => {
                var sb = new System.Text.StringBuilder(64);
                GetClassName(hWnd, sb, sb.Capacity);
                if (sb.ToString() == "screenClass" && IsWindowVisible(hWnd)) {
                    result.Add(hWnd.ToInt64());
                }
                return true;
            }, System.IntPtr.Zero);
            return result;
        }

        // Application.HWND is 0 on some 32-bit Office builds when automated from a
        // 64-bit PowerShell host. Enumerate the real editor frame as a fallback so its
        // visibility and placement can still be captured/restored reliably.
        public static System.Collections.Generic.List<long> FindPowerPointEditorHwnds() {
            var result = new System.Collections.Generic.List<long>();
            EnumWindows((hWnd, lParam) => {
                var sb = new System.Text.StringBuilder(64);
                GetClassName(hWnd, sb, sb.Capacity);
                if (sb.ToString() == "PPTFrameClass") result.Add(hWnd.ToInt64());
                return true;
            }, System.IntPtr.Zero);
            return result;
        }

        // Hide PDM's editor frames before DWM can paint them. New-Object -ComObject
        // PowerPoint.Application can create and show PPTFrameClass before PowerShell
        // gets the COM object back, so setting WindowState/Visible afterwards is too
        // late on slower machines. During creation processId=0 and existingHwnds are
        // protected; once the PDM PowerPoint PID is known the guard filters by PID and
        // can safely stay active without touching a user's independent PowerPoint.
        private static volatile bool _editorGuardStop = true;
        private static System.Threading.Thread _editorGuardThread;
        public static long EditorGuardFoundHwnd = 0;
        public static int EditorGuardHideCount = 0;
        public static string EditorGuardError = "";

        public static long GetWindowProcessId(long hwnd) {
            uint pid;
            GetWindowThreadProcessId((System.IntPtr)hwnd, out pid);
            return pid;
        }

        public static bool IsOwnedSlideShowWindow(long hwnd, long processId) {
            if (hwnd == 0 || processId <= 0 || !IsWindow((System.IntPtr)hwnd) ||
                GetWindowProcessId(hwnd) != processId) return false;
            var name = new System.Text.StringBuilder(64);
            GetClassName((System.IntPtr)hwnd, name, name.Capacity);
            return name.ToString() == "screenClass";
        }

        public static void StartPowerPointEditorGuard(long processId, long[] existingHwnds) {
            StopPowerPointEditorGuard();
            var protectedWindows = new System.Collections.Generic.HashSet<long>(existingHwnds ?? new long[0]);
            EditorGuardFoundHwnd = 0;
            EditorGuardHideCount = 0;
            EditorGuardError = "";
            _editorGuardStop = false;
            _editorGuardThread = new System.Threading.Thread(() => {
                try { SetThreadDpiAwarenessContext((System.IntPtr)(-4)); } catch {}
                while (!_editorGuardStop) {
                    try {
                        foreach (var hwnd in FindPowerPointEditorHwnds()) {
                            if (processId > 0) {
                                if (GetWindowProcessId(hwnd) != processId) continue;
                            } else if (protectedWindows.Contains(hwnd)) {
                                continue;
                            }
                            if (hwnd == System.Threading.Interlocked.Read(ref _transparentEditorHwnd)) continue;
                            EditorGuardFoundHwnd = hwnd;
                            if (IsWindowVisible((System.IntPtr)hwnd)) {
                                ShowWindow((System.IntPtr)hwnd, 0);
                                EditorGuardHideCount++;
                            }
                        }
                    } catch (System.Exception ex) {
                        EditorGuardError = ex.Message;
                    }
                    System.Threading.Thread.Sleep(1);
                }
            });
            _editorGuardThread.IsBackground = true;
            _editorGuardThread.Priority = System.Threading.ThreadPriority.Highest;
            _editorGuardThread.Start();
        }

        public static void StopPowerPointEditorGuard() {
            _editorGuardStop = true;
            var thread = _editorGuardThread;
            if (thread != null && thread != System.Threading.Thread.CurrentThread && thread.IsAlive) {
                try { thread.Join(100); } catch {}
            }
            _editorGuardThread = null;
        }

        // A dedicated CLR thread starts synchronously before the blocking COM Run().
        // PowerShell runspaces can be scheduled too late (observed iterations=0),
        // allowing PowerPoint's new topmost HWND to reach DWM for one frame. This
        // guard is already running before Run(), hides the new screenClass immediately,
        // then drops topmost and positions it. PowerShell reveals it only after setup.
        private static volatile bool _slideGuardStop = true;
        private static volatile bool _slideGuardStarted = false;
        private static System.Threading.Thread _slideGuardThread;
        public static long SlideGuardFoundHwnd = 0;
        public static long SlideGuardCaughtTicks = 0;
        public static int SlideGuardIterations = 0;
        public static int SlideGuardExStyleBefore = 0;
        public static string SlideGuardError = "";

        public static void StartSlideShowGuard(long[] oldHwnds, int x, int y, int width, int height) {
            StopSlideShowGuard();
            var oldWindows = new System.Collections.Generic.HashSet<long>(oldHwnds ?? new long[0]);
            SlideGuardFoundHwnd = 0;
            SlideGuardCaughtTicks = 0;
            SlideGuardIterations = 0;
            SlideGuardExStyleBefore = 0;
            SlideGuardError = "";
            _slideGuardStop = false;
            _slideGuardStarted = false;
            _slideGuardThread = new System.Threading.Thread(() => {
                _slideGuardStarted = true;
                try { SetThreadDpiAwarenessContext((System.IntPtr)(-4)); } catch {}
                var deadline = System.DateTime.UtcNow.AddSeconds(10);
                while (!_slideGuardStop && System.DateTime.UtcNow < deadline) {
                    try {
                        SlideGuardIterations++;
                        foreach (var hwnd in FindSlideShowHwnds()) {
                            if (oldWindows.Contains(hwnd)) continue;
                            var h = (System.IntPtr)hwnd;
                            try { SlideGuardExStyleBefore = GetWindowLong(h, -20); } catch {}
                            // SW_HIDE synchronously prevents the first slideshow frame.
                            ShowWindow(h, 0);
                            if (width > 0 && height > 0) {
                                SetWindowPos(h, (System.IntPtr)(-2), x, y, width, height, 0x10);
                            } else {
                                SetWindowPos(h, (System.IntPtr)(-2), 0, 0, 0, 0, 0x13);
                            }
                            SlideGuardFoundHwnd = hwnd;
                            SlideGuardCaughtTicks = System.DateTime.UtcNow.Ticks;
                            // PowerPoint may call ShowWindow again near the end of
                            // Run(). Keep suppressing that same HWND until PowerShell
                            // explicitly stops the guard and performs the final reveal.
                            while (!_slideGuardStop && System.DateTime.UtcNow < deadline) {
                                try {
                                    if (IsWindowVisible(h)) ShowWindow(h, 0);
                                    if (width > 0 && height > 0) {
                                        SetWindowPos(h, (System.IntPtr)(-2), x, y, width, height, 0x10);
                                    }
                                } catch {}
                                System.Threading.Thread.Sleep(1);
                            }
                            return;
                        }
                    } catch (System.Exception ex) {
                        SlideGuardError = ex.Message;
                    }
                    System.Threading.Thread.Sleep(1);
                }
            });
            _slideGuardThread.IsBackground = true;
            _slideGuardThread.Priority = System.Threading.ThreadPriority.Highest;
            _slideGuardThread.Start();

            // Yield until the polling thread is definitely running before COM Run().
            var startWait = System.Diagnostics.Stopwatch.StartNew();
            while (!_slideGuardStarted && startWait.ElapsedMilliseconds < 250) {
                System.Threading.Thread.Sleep(0);
            }
        }

        public static void StopSlideShowGuard() {
            _slideGuardStop = true;
            var thread = _slideGuardThread;
            if (thread != null && thread != System.Threading.Thread.CurrentThread && thread.IsAlive) {
                try { thread.Join(100); } catch {}
            }
            _slideGuardThread = null;
        }

        // Capture a WINDOW's pixels directly via PrintWindow, bypassing the DWM
        // screen composite. Works even when the target window is covered by other
        // windows (our overlay). PW_RENDERFULLCONTENT=0x2 (Win8.1+) forces PP's
        // DirectWrite/DirectX-accelerated slideshow content to render into the
        // bitmap — without this flag PP returns a mostly-blank image.
        // Saves PNG to outPath. Returns true on success.
        public static bool SnapshotWindowToPng(long hwnd, string outPath) {
            System.IntPtr h = (System.IntPtr)hwnd;
            RECT r;
            if (!GetWindowRect(h, out r)) return false;
            int w = r.Right - r.Left;
            int hh = r.Bottom - r.Top;
            if (w <= 0 || hh <= 0) return false;
            using (var bmp = new System.Drawing.Bitmap(w, hh, System.Drawing.Imaging.PixelFormat.Format32bppArgb)) {
                using (var g = System.Drawing.Graphics.FromImage(bmp)) {
                    System.IntPtr hdc = g.GetHdc();
                    try { PrintWindow(h, hdc, 0x00000002); }
                    finally { g.ReleaseHdc(hdc); }
                }
                bmp.Save(outPath, System.Drawing.Imaging.ImageFormat.Png);
            }
            return true;
        }
    }
}
