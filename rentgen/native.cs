// Fast device list via SetupAPI (WMI takes about 8 seconds to think on some laptops).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class RentgenPnp
{
    [StructLayout(LayoutKind.Sequential)]
    struct SP_DEVINFO_DATA { public int cbSize; public Guid ClassGuid; public int DevInst; public IntPtr Reserved; }

    [StructLayout(LayoutKind.Sequential)]
    struct DEVPROPKEY { public Guid fmtid; public int pid; }

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr SetupDiGetClassDevsW(IntPtr classGuid, string enumerator, IntPtr hwndParent, int flags);

    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiEnumDeviceInfo(IntPtr set, int index, ref SP_DEVINFO_DATA data);

    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDeviceInstanceIdW(IntPtr set, ref SP_DEVINFO_DATA data, StringBuilder id, int size, out int required);

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDeviceRegistryPropertyW(IntPtr set, ref SP_DEVINFO_DATA data, int property, out int regType, byte[] buffer, int size, out int required);

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDevicePropertyW(IntPtr set, ref SP_DEVINFO_DATA data, ref DEVPROPKEY key, out int propType, byte[] buffer, int size, out int required, int flags);

    [DllImport("cfgmgr32.dll")]
    static extern int CM_Get_DevNode_Status(out int status, out int problem, int devInst, int flags);

    const int DIGCF_PRESENT = 0x2, DIGCF_ALLCLASSES = 0x4;
    const int SPDRP_DEVICEDESC = 0x0, SPDRP_HARDWAREID = 0x1, SPDRP_COMPATIBLEIDS = 0x2, SPDRP_CLASS = 0x7, SPDRP_FRIENDLYNAME = 0xC, SPDRP_LOCATION_INFORMATION = 0xD;
    const int DN_HAS_PROBLEM = 0x400;

    public class Dev
    {
        public string Id;
        public string Name;
        public string Class;
        public string Location;
        public string HardwareId;
        public string Ids;      // all Hardware IDs + Compatible IDs joined with "|" (the PCI class code CC_xxxx is in here too)
        public string BusDesc;
        public int Problem;
        public bool HasProblem;
    }

    static string FirstString(byte[] buf, int len)
    {
        if (len <= 0) return null;
        string s = Encoding.Unicode.GetString(buf, 0, Math.Min(len, buf.Length));
        int z = s.IndexOf('\0');
        if (z >= 0) s = s.Substring(0, z);
        s = s.Trim();
        return s.Length == 0 ? null : s;
    }

    static string Prop(IntPtr set, ref SP_DEVINFO_DATA d, int prop)
    {
        byte[] buf = new byte[4096];
        int type, req;
        if (!SetupDiGetDeviceRegistryPropertyW(set, ref d, prop, out type, buf, buf.Length, out req)) return null;
        return FirstString(buf, req);
    }

    static string Multi(IntPtr set, ref SP_DEVINFO_DATA d, int prop)
    {
        byte[] buf = new byte[8192];
        int type, req;
        if (!SetupDiGetDeviceRegistryPropertyW(set, ref d, prop, out type, buf, buf.Length, out req)) return "";
        string s = Encoding.Unicode.GetString(buf, 0, Math.Min(req, buf.Length));
        return string.Join("|", s.Split(new char[] { '\0' }, StringSplitOptions.RemoveEmptyEntries));
    }

    static string BusReported(IntPtr set, ref SP_DEVINFO_DATA d)
    {
        // DEVPKEY_Device_BusReportedDeviceDesc - the name the device reports for itself (e.g. "Cruzer Blade").
        DEVPROPKEY k = new DEVPROPKEY();
        k.fmtid = new Guid("540b947e-8b40-45bc-a8a2-6a0b894cbda2");
        k.pid = 4;
        byte[] buf = new byte[2048];
        int type, req;
        try
        {
            if (!SetupDiGetDevicePropertyW(set, ref d, ref k, out type, buf, buf.Length, out req, 0)) return null;
        }
        catch (EntryPointNotFoundException) { return null; }
        return FirstString(buf, req);
    }

    public static Dev[] List(string enumerator, bool withBusDesc)
    {
        List<Dev> result = new List<Dev>();
        if (string.IsNullOrEmpty(enumerator)) enumerator = null; // PowerShell turns $null into ""
        IntPtr set = SetupDiGetClassDevsW(IntPtr.Zero, enumerator, IntPtr.Zero, DIGCF_PRESENT | DIGCF_ALLCLASSES);
        if (set == IntPtr.Zero || set == new IntPtr(-1)) return result.ToArray();
        try
        {
            for (int i = 0; ; i++)
            {
                SP_DEVINFO_DATA d = new SP_DEVINFO_DATA();
                d.cbSize = Marshal.SizeOf(typeof(SP_DEVINFO_DATA));
                if (!SetupDiEnumDeviceInfo(set, i, ref d)) break;
                StringBuilder sb = new StringBuilder(1024);
                int req;
                SetupDiGetDeviceInstanceIdW(set, ref d, sb, sb.Capacity, out req);
                Dev dev = new Dev();
                dev.Id = sb.ToString();
                dev.Name = Prop(set, ref d, SPDRP_FRIENDLYNAME) ?? Prop(set, ref d, SPDRP_DEVICEDESC);
                dev.Class = Prop(set, ref d, SPDRP_CLASS);
                dev.Location = Prop(set, ref d, SPDRP_LOCATION_INFORMATION);
                dev.HardwareId = Prop(set, ref d, SPDRP_HARDWAREID);
                dev.Ids = Multi(set, ref d, SPDRP_HARDWAREID) + "|" + Multi(set, ref d, SPDRP_COMPATIBLEIDS);
                if (withBusDesc) dev.BusDesc = BusReported(set, ref d);
                int st, pr;
                if (CM_Get_DevNode_Status(out st, out pr, d.DevInst, 0) == 0)
                {
                    dev.HasProblem = (st & DN_HAS_PROBLEM) != 0;
                    dev.Problem = dev.HasProblem ? pr : 0;
                }
                result.Add(dev);
            }
        }
        finally { SetupDiDestroyDeviceInfoList(set); }
        return result.ToArray();
    }
}
