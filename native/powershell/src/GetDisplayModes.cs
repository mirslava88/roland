// Prebuilt interop for scripts/get-display-modes.ps1, loaded from scripts/lib/Pdm.PsNative.dll by
// scripts/build-powershell-assembly.mjs. Keep every type, member and signature that
// the PowerShell script relies on unchanged.

using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class DispQuery {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DEVMODE {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string dmDeviceName;
        public short dmSpecVersion;
        public short dmDriverVersion;
        public short dmSize;
        public short dmDriverExtra;
        public int dmFields;
        public int dmPositionX;
        public int dmPositionY;
        public int dmDisplayOrientation;
        public int dmDisplayFixedOutput;
        public short dmColor;
        public short dmDuplex;
        public short dmYResolution;
        public short dmTTOption;
        public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel;
        public int dmPelsWidth;
        public int dmPelsHeight;
        public int dmDisplayFlags;
        public int dmDisplayFrequency;
        public int dmICMMethod;
        public int dmICMIntent;
        public int dmMediaType;
        public int dmDitherType;
        public int dmReserved1;
        public int dmReserved2;
        public int dmPanningWidth;
        public int dmPanningHeight;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "EnumDisplaySettingsW", ExactSpelling = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

    // Monitor names per display device. The display configuration says which monitor sits on which
    // GDI device ("\\.\DISPLAY1"); neither the WMI monitor list nor the screen list keeps that order.
    [StructLayout(LayoutKind.Sequential)]
    public struct LUID {
        public int LowPart;
        public int HighPart;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct DISPLAYCONFIG_DEVICE_INFO_HEADER {
        public int type;
        public ushort size;
        public LUID adapterId;
        public uint id;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DISPLAYCONFIG_SOURCE_DEVICE_NAME {
        public DISPLAYCONFIG_DEVICE_INFO_HEADER header;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string viewGdiDeviceName;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1, CharSet = CharSet.Unicode)]
    public struct DISPLAYCONFIG_TARGET_DEVICE_NAME {
        public DISPLAYCONFIG_DEVICE_INFO_HEADER header;
        public uint flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)]
        public string monitorFriendlyDeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string monitorDevicePath;
    }

    // Newer Windows expects three more fields (output technology and two ids) before the name and
    // rejects the shorter request with ERROR_INVALID_PARAMETER; older Windows rejects the longer one.
    [StructLayout(LayoutKind.Sequential, Pack = 1, CharSet = CharSet.Unicode)]
    public struct DISPLAYCONFIG_TARGET_DEVICE_NAME_WIDE {
        public DISPLAYCONFIG_DEVICE_INFO_HEADER header;
        public uint flags;
        public uint outputTechnology;
        public uint extraId0;
        public uint extraId1;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)]
        public string monitorFriendlyDeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string monitorDevicePath;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    public struct DISPLAYCONFIG_RATIONAL {
        public uint Numerator;
        public uint Denominator;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    public struct DISPLAYCONFIG_PATH_SOURCE_INFO {
        public LUID adapterId;
        public uint id;
        public uint modeInfoIdx;
        public uint statusFlags;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    public struct DISPLAYCONFIG_PATH_TARGET_INFO {
        public LUID adapterId;
        public uint id;
        public uint modeInfoIdx;
        public int outputTechnology;
        public int rotation;
        public int scaling;
        public DISPLAYCONFIG_RATIONAL refreshRate;
        public int scanLineOrdering;
        public int targetAvailable;
        public uint statusFlags;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    public struct DISPLAYCONFIG_PATH_INFO {
        public DISPLAYCONFIG_PATH_SOURCE_INFO source;
        public DISPLAYCONFIG_PATH_TARGET_INFO target;
        public uint flags;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    public struct DISPLAYCONFIG_MODE_INFO {
        public int infoType;
        public uint id;
        public LUID adapterId;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 48)]
        public byte[] u;
    }

    public class MonitorTarget {
        public string deviceName;
        public string friendlyName;
        public string monitorPath;
    }

    [DllImport("user32.dll")]
    private static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPathsArrayElements, out uint numModesArrayElements);

    [DllImport("user32.dll")]
    private static extern int QueryDisplayConfig(uint flags, ref uint numPathsArrayElements, [Out] DISPLAYCONFIG_PATH_INFO[] pathArray, ref uint numModesArrayElements, [Out] DISPLAYCONFIG_MODE_INFO[] modeArray, IntPtr currentTopologyId);

    [DllImport("user32.dll", EntryPoint = "DisplayConfigGetDeviceInfo")]
    private static extern int GetSourceDeviceName(ref DISPLAYCONFIG_SOURCE_DEVICE_NAME request);

    [DllImport("user32.dll", EntryPoint = "DisplayConfigGetDeviceInfo")]
    private static extern int GetTargetDeviceName(ref DISPLAYCONFIG_TARGET_DEVICE_NAME request);

    [DllImport("user32.dll", EntryPoint = "DisplayConfigGetDeviceInfo")]
    private static extern int GetTargetDeviceNameWide(ref DISPLAYCONFIG_TARGET_DEVICE_NAME_WIDE request);

    // One entry per active display path. Empty when the configuration cannot be read.
    public static MonitorTarget[] MonitorTargets() {
        const uint QDC_ONLY_ACTIVE_PATHS = 2;
        const int ERROR_INSUFFICIENT_BUFFER = 122;
        uint pathCount;
        uint modeCount;
        int error = GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, out pathCount, out modeCount);
        if (error != 0) return new MonitorTarget[0];
        for (int attempt = 0; attempt < 4; attempt++) {
            DISPLAYCONFIG_PATH_INFO[] paths = new DISPLAYCONFIG_PATH_INFO[pathCount];
            DISPLAYCONFIG_MODE_INFO[] modes = new DISPLAYCONFIG_MODE_INFO[modeCount];
            uint pathElements = pathCount;
            uint modeElements = modeCount;
            error = QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, ref pathElements, paths, ref modeElements, modes, IntPtr.Zero);
            if (error == ERROR_INSUFFICIENT_BUFFER) {
                // The configuration changed between the two calls: ask for the sizes again.
                error = GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, out pathCount, out modeCount);
                if (error == 0) continue;
            }
            if (error != 0) return new MonitorTarget[0];
            List<MonitorTarget> result = new List<MonitorTarget>();
            for (int index = 0; index < pathElements; index++) {
                DISPLAYCONFIG_SOURCE_DEVICE_NAME source = new DISPLAYCONFIG_SOURCE_DEVICE_NAME();
                source.header.type = 1; // DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME
                source.header.size = (ushort)Marshal.SizeOf(typeof(DISPLAYCONFIG_SOURCE_DEVICE_NAME));
                source.header.adapterId = paths[index].source.adapterId;
                source.header.id = paths[index].source.id;
                if (GetSourceDeviceName(ref source) != 0 || String.IsNullOrEmpty(source.viewGdiDeviceName)) continue;
                MonitorTarget target = new MonitorTarget();
                target.deviceName = source.viewGdiDeviceName;
                DISPLAYCONFIG_TARGET_DEVICE_NAME_WIDE wide = new DISPLAYCONFIG_TARGET_DEVICE_NAME_WIDE();
                wide.header.type = 2; // DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME
                wide.header.size = (ushort)Marshal.SizeOf(typeof(DISPLAYCONFIG_TARGET_DEVICE_NAME_WIDE));
                wide.header.adapterId = paths[index].target.adapterId;
                wide.header.id = paths[index].target.id;
                if (GetTargetDeviceNameWide(ref wide) == 0) {
                    target.friendlyName = wide.monitorFriendlyDeviceName ?? "";
                    target.monitorPath = wide.monitorDevicePath ?? "";
                } else {
                    DISPLAYCONFIG_TARGET_DEVICE_NAME narrow = new DISPLAYCONFIG_TARGET_DEVICE_NAME();
                    narrow.header.type = 2;
                    narrow.header.size = (ushort)Marshal.SizeOf(typeof(DISPLAYCONFIG_TARGET_DEVICE_NAME));
                    narrow.header.adapterId = paths[index].target.adapterId;
                    narrow.header.id = paths[index].target.id;
                    if (GetTargetDeviceName(ref narrow) == 0) {
                        target.friendlyName = narrow.monitorFriendlyDeviceName ?? "";
                        target.monitorPath = narrow.monitorDevicePath ?? "";
                    }
                }
                result.Add(target);
            }
            return result.ToArray();
        }
        return new MonitorTarget[0];
    }
}
