// Wi-Fi via the WLAN API (wlanapi.dll): radio state, current connection, list of nearby networks.
// Independent of the Windows display language, unlike parsing netsh output.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class RentgenWifi
{
    [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(int clientVersion, IntPtr reserved, out int negotiatedVersion, out IntPtr handle);
    [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr handle, IntPtr reserved);
    [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr handle, IntPtr reserved, out IntPtr list);
    [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr memory);
    [DllImport("wlanapi.dll")] static extern int WlanQueryInterface(IntPtr handle, ref Guid iface, int opCode, IntPtr reserved, out int dataSize, out IntPtr data, out int valueType);
    [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr handle, ref Guid iface, IntPtr ssid, IntPtr ieData, IntPtr reserved);
    [DllImport("wlanapi.dll")] static extern int WlanGetNetworkBssList(IntPtr handle, ref Guid iface, IntPtr ssid, int bssType, bool securityEnabled, IntPtr reserved, out IntPtr bssList);

    const int OP_RADIO = 4, OP_CONNECTION = 7, OP_CHANNEL = 8, OP_RSSI = 0x10000102;
    const int IFACE_INFO_SIZE = 532;   // GUID 16 + WCHAR[256] 512 + state 4
    const int BSS_ENTRY_SIZE = 360;

    public class Iface
    {
        public string Guid, Desc, Ssid, Bssid;
        public int State, RadioSw, RadioHw, Phy, Quality, RxKbps, TxKbps, Channel, Rssi, ConnErr, RssiErr;
        public bool Connected;
    }
    public class Bss { public string Ssid, Bssid; public int Rssi, Quality, FreqKHz, Phy; }
    public class Result { public int OpenErr, EnumErr, BssErr, ScanErr; public Iface[] Ifaces; public Bss[] Networks; }

    static string Ssid(IntPtr p)
    {
        int len = Marshal.ReadInt32(p);
        if (len < 0 || len > 32) len = 0;
        byte[] b = new byte[len];
        Marshal.Copy(IntPtr.Add(p, 4), b, 0, len);
        return Encoding.UTF8.GetString(b);
    }

    static string Mac(IntPtr p)
    {
        byte[] b = new byte[6];
        Marshal.Copy(p, b, 0, 6);
        return BitConverter.ToString(b).Replace('-', ':');
    }

    public static Result Query(bool scan, bool withNetworks)
    {
        Result r = new Result();
        List<Iface> ifs = new List<Iface>();
        List<Bss> nets = new List<Bss>();
        IntPtr h;
        int ver;
        r.OpenErr = WlanOpenHandle(2, IntPtr.Zero, out ver, out h);
        if (r.OpenErr != 0) { r.Ifaces = ifs.ToArray(); r.Networks = nets.ToArray(); return r; }
        try
        {
            IntPtr list;
            r.EnumErr = WlanEnumInterfaces(h, IntPtr.Zero, out list);
            if (r.EnumErr == 0)
            {
                try
                {
                    int n = Marshal.ReadInt32(list);
                    for (int i = 0; i < n; i++)
                    {
                        IntPtr item = IntPtr.Add(list, 8 + i * IFACE_INFO_SIZE);
                        Guid g = (Guid)Marshal.PtrToStructure(item, typeof(Guid));
                        Iface f = new Iface();
                        f.Guid = g.ToString();
                        f.Desc = Marshal.PtrToStringUni(IntPtr.Add(item, 16));
                        f.State = Marshal.ReadInt32(IntPtr.Add(item, 16 + 512));
                        int size, vt;
                        IntPtr data;

                        // radio: software and hardware switch (1 = on, 2 = off)
                        if (WlanQueryInterface(h, ref g, OP_RADIO, IntPtr.Zero, out size, out data, out vt) == 0)
                        {
                            int phys = Marshal.ReadInt32(data);
                            for (int j = 0; j < phys && j < 64; j++)
                            {
                                int sw = Marshal.ReadInt32(IntPtr.Add(data, 4 + j * 12 + 4));
                                int hw = Marshal.ReadInt32(IntPtr.Add(data, 4 + j * 12 + 8));
                                if (f.RadioSw != 1) f.RadioSw = sw;
                                if (f.RadioHw != 1) f.RadioHw = hw;
                            }
                            WlanFreeMemory(data);
                        }

                        if (f.State == 1)   // connected
                        {
                            f.ConnErr = WlanQueryInterface(h, ref g, OP_CONNECTION, IntPtr.Zero, out size, out data, out vt);
                            if (f.ConnErr == 0)
                            {
                                f.Connected = true;
                                IntPtr a = IntPtr.Add(data, 520);          // WLAN_ASSOCIATION_ATTRIBUTES
                                f.Ssid = Ssid(a);
                                f.Bssid = Mac(IntPtr.Add(a, 40));
                                f.Phy = Marshal.ReadInt32(IntPtr.Add(a, 48));
                                f.Quality = Marshal.ReadInt32(IntPtr.Add(a, 56));
                                f.RxKbps = Marshal.ReadInt32(IntPtr.Add(a, 60));
                                f.TxKbps = Marshal.ReadInt32(IntPtr.Add(a, 64));
                                WlanFreeMemory(data);
                            }
                            if (WlanQueryInterface(h, ref g, OP_CHANNEL, IntPtr.Zero, out size, out data, out vt) == 0)
                            {
                                f.Channel = Marshal.ReadInt32(data);
                                WlanFreeMemory(data);
                            }
                            f.RssiErr = WlanQueryInterface(h, ref g, OP_RSSI, IntPtr.Zero, out size, out data, out vt);
                            if (f.RssiErr == 0) { f.Rssi = Marshal.ReadInt32(data); WlanFreeMemory(data); }
                        }

                        if (scan)
                        {
                            int e = WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
                            if (e != 0) r.ScanErr = e;
                        }

                        if (withNetworks)
                        {
                            IntPtr bl;
                            int e = WlanGetNetworkBssList(h, ref g, IntPtr.Zero, 3, false, IntPtr.Zero, out bl);
                            if (e != 0) r.BssErr = e;
                            else
                            {
                                try
                                {
                                    int cnt = Marshal.ReadInt32(IntPtr.Add(bl, 4));
                                    for (int k = 0; k < cnt; k++)
                                    {
                                        IntPtr en = IntPtr.Add(bl, 8 + k * BSS_ENTRY_SIZE);
                                        Bss b = new Bss();
                                        b.Ssid = Ssid(en);
                                        b.Bssid = Mac(IntPtr.Add(en, 40));
                                        b.Phy = Marshal.ReadInt32(IntPtr.Add(en, 52));
                                        b.Rssi = Marshal.ReadInt32(IntPtr.Add(en, 56));
                                        b.Quality = Marshal.ReadInt32(IntPtr.Add(en, 60));
                                        b.FreqKHz = Marshal.ReadInt32(IntPtr.Add(en, 92));
                                        nets.Add(b);
                                    }
                                }
                                finally { WlanFreeMemory(bl); }
                            }
                        }
                        ifs.Add(f);
                    }
                }
                finally { WlanFreeMemory(list); }
            }
        }
        finally { WlanCloseHandle(h, IntPtr.Zero); }
        r.Ifaces = ifs.ToArray();
        r.Networks = nets.ToArray();
        return r;
    }
}
