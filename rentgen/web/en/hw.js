'use strict';
/* Decoding raw hardware facts: short names, wear, "surprises". */

const HW = (() => {
  const arr = x => (x == null ? [] : Array.isArray(x) ? x : (typeof x === 'object' && !Object.keys(x).length) ? [] : [x]);
  const num = (n, d = 0) => (n == null || isNaN(n) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));

  const JEDEC = {
    '80AD': 'SK hynix', 'AD00': 'SK hynix', '80CE': 'Samsung', 'CE00': 'Samsung', '802C': 'Micron', '2C00': 'Micron',
    '859B': 'Crucial', '9B05': 'Crucial', '0198': 'Kingston', '9801': 'Kingston', '04CB': 'ADATA', 'CB04': 'ADATA',
    '8551': 'Qimonda', '0443': 'Ramaxel', '4304': 'Ramaxel', '8A76': 'Lexar', '0215': 'Kingmax', '017A': 'Apacer',
    '7A01': 'Apacer', '830B': 'Nanya', '0B83': 'Nanya', '8C4F': 'Hynix?', '8325': 'Smart Modular', '01F7': 'G.Skill', '04CD': 'G.Skill',
    '0194': 'Corsair', '9E02': 'Corsair', '8551 ': 'Qimonda',
  };
  const PANEL = {
    AUO: 'AU Optronics', LGD: 'LG Display', LPL: 'LG Philips', BOE: 'BOE', SHP: 'Sharp', CMN: 'Innolux', INX: 'Innolux',
    SDC: 'Samsung Display', SEC: 'Samsung', IVO: 'InfoVision', CSO: 'CSOT', HSD: 'HannStar', CPT: 'Chunghwa', NCP: 'Nanjing CEC Panda',
    TMX: 'Tianma', MS_: 'Sharp', APP: 'Apple', LEN: 'Lenovo', DEL: 'Dell', HWP: 'HP', SAM: 'Samsung', KDB: 'Kyocera', BOE_: 'BOE',
  };
  const CHASSIS = { 3: 'desktop', 8: 'portable', 9: 'laptop', 10: 'notebook', 13: 'all-in-one', 14: 'ultrabook', 30: 'tablet', 31: 'convertible', 32: 'detachable', 35: 'mini PC' };
  const LIC = { 0: 'unlicensed', 1: 'activated', 2: 'grace period', 3: 'grace period (after hardware change)', 4: 'grace period (non-genuine)', 5: 'notification mode — not activated', 6: 'extended grace period' };
  const BL = { 0: 'encryption not supported', 1: 'on', 2: 'off', 3: 'encrypting', 4: 'decrypting', 5: 'suspended', 6: 'on, drive locked', 8: 'awaiting activation (device encryption)' };
  const PROB = {
    1: 'not configured', 3: 'driver corrupted', 10: 'will not start', 12: 'resource conflict', 14: 'restart required', 18: 'reinstall the driver',
    19: 'registry error', 21: 'being removed', 22: 'disabled', 28: 'no driver', 29: 'disabled in BIOS', 31: 'driver failed to load',
    32: 'service disabled', 37: 'driver returned an error', 39: 'driver missing or corrupted', 43: 'device reported a problem',
    48: 'driver blocked', 52: 'driver has no signature',
  };

  function cpuShort(name) {
    if (!name) return '';
    return String(name)
      .replace(/\((R|TM)\)|®|™/gi, '')
      .replace(/\b\d+(st|nd|rd|th) Gen\b/i, '')
      .replace(/\bCPU\b/i, '')
      .replace(/@.*$/, '')
      .replace(/\bwith Radeon.*$/i, '')
      .replace(/\bIntel\s+Core\s+/i, 'Core ')
      .replace(/\bIntel\s+/i, '')
      .replace(/\s+Processor\b/i, '')
      .replace(/\s+/g, ' ').trim();
  }

  function memMaker(code) {
    if (!code) return '';
    const c = String(code).trim().toUpperCase();
    if (!/^[0-9A-F]{4,}$/.test(c)) return code;
    for (let i = 0; i + 4 <= c.length; i += 4) { const k = c.substr(i, 4); if (JEDEC[k]) return JEDEC[k]; }
    return code;
  }

  const MEDIA = { 3: 'HDD', 4: 'SSD', 5: 'SCM' };
  const BUS = { 17: 'NVMe', 11: 'SATA', 7: 'USB', 8: 'RAID', 10: 'SAS', 3: 'ATA', 12: 'SD', 13: 'MMC' };
  const HEALTH = { 0: 'Healthy', 1: 'Warning', 2: 'Unhealthy' };
  function diskNorm(d) {
    const media = MEDIA[d.media] || d.media || '';
    const bus = BUS[d.bus] || d.bus || '';
    const health = HEALTH[d.health] || d.health || '';
    const type = bus === 'NVMe' ? 'NVMe SSD' : media === 'Unspecified' || !media ? (d.rpm > 0 ? 'HDD' : bus) : `${bus === 'SATA' ? 'SATA ' : ''}${media}`;
    return { ...d, media, bus, health, type: type.trim(), name: String(d.name || '').trim(), serial: String(d.serial || '').replace(/[.\s]+$/, '') };
  }
  function disks(p) {
    return arr(p.disks && p.disks.list).map(diskNorm).filter(d => d.bus !== 'USB' && d.bus !== 'SD' && d.bus !== 'MMC' && d.sizeGB > 0);
  }
  const sizeStr = gb => (gb >= 1000 ? `${num(gb / 1000, gb % 1000 ? 1 : 0)} TB` : `${num(gb)} GB`);

  function batHealth(b) {
    if (!b || !b.design || !b.full) return null;
    return Math.max(0, Math.min(120, Math.round(b.full / b.design * 100)));
  }

  /* ---------- battery: how many cells in series, state of charge by voltage, discharge zones */
  // Win32_Battery.DesignVoltage on many laptops (e.g. Dell) reports the CURRENT voltage,
  // so we trust it only if it looks like a nominal value (3.6–3.85 V per cell).
  // Otherwise we pick the cell count whose voltage best agrees with the reported charge:
  // a fully-drained 3S pack at 8.5 V is 2.8 V per cell, not a "full 2S".
  const NOMINAL = [3600, 3700, 3750, 3800, 3850];
  function cells(b, mV, pct) {
    const d = b && b.designMV;
    if (d > 2500) {
      for (let s = 1; s <= 6; s++) {
        const per = d / s;
        if (NOMINAL.some(n => Math.abs(per - n) <= 30)) return { s, est: false, hv: per >= 3790 };
      }
    }
    if (!mV) return { s: 0, est: true, hv: false };
    const V = mV / 1000;
    let best = null;
    for (let s = 1; s <= 6; s++) {
      const c = V / s;
      if (c < 2.0 || c > 4.45) continue;
      const score = pct == null ? Math.abs(c - 3.8) * 100 : Math.abs(socFromCell(c, false) - pct);
      if (!best || score < best.score) best = { s, score };
    }
    return { s: best ? best.s : 0, est: true, hv: false };
  }
  const CURVE = [[3.0, 0], [3.3, 2], [3.45, 5], [3.6, 12], [3.68, 20], [3.74, 30], [3.78, 40], [3.82, 50], [3.87, 60], [3.93, 70], [4.0, 80], [4.08, 90], [4.18, 100]];
  const CURVE_HV = [[3.0, 0], [3.3, 2], [3.5, 6], [3.65, 14], [3.72, 22], [3.78, 32], [3.83, 42], [3.88, 52], [3.95, 62], [4.03, 72], [4.12, 82], [4.22, 91], [4.32, 100]];
  function socFromCell(v, hv) {
    const c = hv ? CURVE_HV : CURVE;
    if (v <= c[0][0]) return 0;
    for (let i = 1; i < c.length; i++) {
      if (v <= c[i][0]) return Math.round(c[i - 1][1] + (v - c[i - 1][0]) / (c[i][0] - c[i - 1][0]) * (c[i][1] - c[i - 1][1]));
    }
    return 100;
  }
  function cellZone(v) {
    if (v < 2.5) return ['fail', 'critically discharged'];
    if (v < 3.0) return ['fail', 'deep discharge'];
    if (v < 3.3) return ['warn', 'almost empty'];
    if (v > 4.45) return ['fail', 'overcharged'];
    return ['ok', 'normal'];
  }

  function diag(m) {
    // EDID stores the size in whole centimetres (usually truncated), so we take the middle of the
    // centimetre and the aspect ratio from the resolution, then snap to the nearest standard
    // diagonal for that aspect ratio.
    if (!m || !m.cmW || !m.cmH) return null;
    const ar = m.w && m.h ? m.w / m.h : m.cmW / m.cmH;
    const w = m.cmW + 0.25, h = m.cmH + 0.25;
    const d = (w * w * Math.sqrt(1 + 1 / (ar * ar)) + h * h * Math.sqrt(1 + ar * ar)) / (w + h) / 2.54;
    const lists = ar > 1.7 ? [10.1, 11.6, 12.5, 13.3, 14.0, 15.6, 17.3, 18.4] : ar > 1.55 ? [12.0, 13.3, 13.4, 14.0, 14.5, 15.0, 16.0, 17.0, 18.0] : [10.5, 12.3, 13.0, 13.5, 14.4, 15.0];
    let best = null;
    lists.forEach(s => { if (Math.abs(s - d) <= 0.5 && (best == null || Math.abs(s - d) < Math.abs(best - d))) best = s; });
    return best != null ? best : Math.round(d * 10) / 10;
  }
  function internalPanel(p) {
    const ms = arr(p.display && p.display.monitors);
    return ms.find(m => m.internal) || (ms.length === 1 ? ms[0] : null);
  }
  function resName(w, h) {
    const n = { '1366x768': 'HD', '1600x900': 'HD+', '1920x1080': 'Full HD', '1920x1200': 'WUXGA', '2560x1440': 'QHD', '2560x1600': 'WQXGA', '2880x1800': '2.8K', '3840x2160': '4K UHD', '3840x2400': 'WQUXGA', '1280x800': 'WXGA', '2256x1504': '3:2', '3000x2000': '3:2' };
    return n[`${w}x${h}`] || '';
  }
  // Model by PCI code from the pci.ids subset (pci-gpu.js) — works even without a driver.
  function pciName(ven, dev) {
    if (typeof PCI_GPU === 'undefined' || !ven || !dev) return '';
    const V = String(ven).toUpperCase();
    const raw = (PCI_GPU[V] || {})[String(dev).toUpperCase()];
    if (!raw) return '';
    const m = /\[([^\]]+)\]/.exec(raw);
    let n = (m ? m[1] : raw).trim();
    const vn = { '8086': 'Intel', '10DE': 'NVIDIA', '1002': 'AMD' }[V] || '';
    if (vn && !n.toLowerCase().startsWith(vn.toLowerCase())) n = vn + ' ' + n;
    return n;
  }
  function gpus(p) {
    return arr(p.display && p.display.gpus)
      .filter(g => g.name && !/Remote|Virtual|Mirage|DisplayLink|Meta|Parsec|Indirect/i.test(g.name))
      .map(g => {
        if (!g.noDriver) return g;
        const n = pciName(g.ven, g.dev);
        return n ? { ...g, name: n, fromDb: true } : g;
      });
  }
  const gpuShort = n => String(n || '').replace(/\((R|TM)\)|®|™/gi, '').replace(/\bNVIDIA\b\s*/i, 'NVIDIA ').replace(/\s+Laptop GPU/i, '').replace(/\s+/g, ' ').trim();

  function wifi(p) { return arr(p.network).find(n => n.kind === 'wifi'); }
  function wwan(p) { return arr(p.network).find(n => n.kind === 'wwan'); }
  function eth(p) { return arr(p.network).find(n => n.kind === 'eth'); }
  const wifiShort = n => String(n || '').replace(/\((R|TM)\)|®|™/gi, '').replace(/\s+\d+\s?MHz\b/i, '').replace(/\s+(Wireless Network Adapter|Network Adapter|Adapter)$/i, '').replace(/\s+/g, ' ').trim();

  function title(p) {
    const s = p.system || {};
    const v = s.vendor || '';
    const m = s.model || '';
    return m.toLowerCase().startsWith(v.toLowerCase()) ? m : `${v} ${m}`.trim();
  }
  function isLaptop(p) {
    const ch = arr(p.system && p.system.chassis);
    return !ch.length || ch.some(c => [8, 9, 10, 14, 30, 31, 32].includes(c)) || arr(p.battery).length > 0;
  }
  function assetTag(p) {
    const t = String((p.system && p.system.assetTag) || '').trim();
    if (!t || /^(no asset|asset-?\d*|none|default|to be filled|not specified|n\/a|0+|\s*)$/i.test(t) || /^Asset-1234567890$/i.test(t)) return '';
    return t;
  }

  /* ---------- specs for the report sheet: [label, value] */
  function specs(p) {
    const out = [];
    const cpu = p.cpu || {};
    if (cpu.name) out.push(['Processor', `${cpuShort(cpu.name)} · ${cpu.cores} cores / ${cpu.threads} threads`]);
    const mem = p.memory || {};
    if (mem.totalGB) {
      const mods = arr(mem.modules);
      const t = mods[0] || {};
      out.push(['Memory', `${num(mem.totalGB)} GB ${t.type || ''}${t.mhz ? ' ' + t.mhz + ' MHz' : ''}${mods.length > 1 ? ` (${mods.map(m => num(m.gb) + '').join('+')})` : ''}`.replace(/\s+/g, ' ')]);
    }
    disks(p).forEach((d, i) => out.push([i ? 'Storage ' + (i + 1) : 'Storage', `${sizeStr(d.sizeGB)} ${d.type} · ${d.name}`]));
    const pn = internalPanel(p);
    if (pn) {
      const dg = diag(pn);
      out.push(['Display', [dg ? `${dg}″` : '', pn.w ? `${pn.w}×${pn.h}${resName(pn.w, pn.h) ? ' ' + resName(pn.w, pn.h) : ''}` : '', pn.hz ? `${pn.hz} Hz` : '', pn.maker ? `${PANEL[pn.maker] || pn.maker} panel` : ''].filter(Boolean).join(' · ')]);
    }
    const g = gpus(p);
    if (g.length) out.push(['Graphics', g.map(x => gpuShort(x.name) + (x.noDriver ? ' (no driver)' : '') + (x.vramMB >= 1024 && !/\d\s?GB|UHD|Iris|Radeon\(TM\) Graphics|Radeon Graphics|HD Graphics/i.test(x.name) ? ` ${num(x.vramMB / 1024)} GB` : '')).join(' + ')]);
    arr(p.battery).forEach((b, i) => {
      const h = batHealth(b);
      out.push([i ? 'Battery 2' : 'Battery', `${h != null ? h + '% of design capacity' : 'no data'}${b.design ? ` · ${num(b.full / 1000, 1)} of ${num(b.design / 1000, 1)} Wh` : ''}${b.cycles ? ` · ${b.cycles} cycles` : ''}`]);
    });
    const net = [];
    const w = wifi(p); if (w) net.push(/Wi-?Fi/i.test(w.desc) ? wifiShort(w.desc) : 'Wi-Fi ' + wifiShort(w.desc));
    if (arr(p.devices && p.devices.bluetooth).length) net.push('Bluetooth');
    if (wwan(p)) net.push('LTE/5G modem');
    if (eth(p)) net.push('Ethernet');
    if (net.length) out.push(['Connectivity', net.join(' · ')]);
    const extra = [];
    const dv = p.devices || {};
    const cams = arr(dv.cameras);
    if (cams.length) extra.push(cams.some(c => /IR/i.test(c)) ? 'webcam + IR (Windows Hello)' : 'webcam');
    if (arr(dv.biometric).length) extra.push('fingerprint reader');
    if (arr(dv.smartcard).length) extra.push('smart card');
    if (arr(dv.cardreader).length) extra.push('card reader');
    if (arr(dv.touch).length) extra.push('touchscreen');
    if (extra.length) out.push(['Features', extra.join(' · ')]);
    const os = p.os || {};
    if (os.caption) {
      const lic = p.license || {};
      const act = lic.status === 1 ? (/KMS/.test(lic.channel || '') ? 'KMS (corporate)' : 'activated') : lic.status != null ? 'not activated' : '';
      out.push(['Windows', `${os.caption.replace(/^Microsoft\s+|^Майкрософт\s+/i, '')}${os.display ? ' ' + os.display : ''}${act ? ' · ' + act : ''}${lic.oa3 ? ' · key in BIOS' : ''}`]);
    }
    return out;
  }

  /* ---------- automatic checks (from the data, no human involved) */
  function autoChecks(p, isAdmin) {
    const out = [];
    const bats = arr(p.battery);
    if (bats.length) {
      const hs = bats.map(batHealth).filter(h => h != null);
      const h = hs.length ? Math.min(...hs) : null;
      const b = bats[0];
      out.push({ key: 'battery', label: 'Battery wear', status: h == null ? 'warn' : h >= 80 ? 'ok' : h >= 60 ? 'warn' : 'fail',
        text: h == null ? 'capacity not reported' : `${h}% of design capacity${b.cycles ? ', ' + b.cycles + ' cycles' : ''}` });
    } else if (isLaptop(p)) {
      out.push({ key: 'battery', label: 'Battery wear', status: 'fail', text: 'no battery detected' });
    }
    const ds = disks(p);
    if (ds.length) {
      let st = 'ok';
      const parts = ds.map(d => {
        let s = 'ok';
        if (d.health && d.health !== 'Healthy') s = 'fail';
        if (d.wear != null && d.wear >= 80) s = 'fail'; else if (d.wear != null && d.wear >= 50 && s === 'ok') s = 'warn';
        if ((d.readErr || 0) > 0 && s === 'ok') s = 'warn';
        if (s === 'fail' || (s === 'warn' && st === 'ok')) st = s;
        const bits = [];
        if (d.health) bits.push(d.health === 'Healthy' ? 'healthy' : d.health === 'Warning' ? 'warning' : 'unhealthy');
        if (d.wear != null) bits.push(`${d.wear}% worn`);
        if (d.hours != null) bits.push(`${num(d.hours)} h`);
        return `${sizeStr(d.sizeGB)} ${d.type}: ${bits.join(', ') || 'no data'}`;
      });
      out.push({ key: 'disk', label: 'Storage', status: st, text: parts.join('; ') + (ds.some(d => !d.smart) && !isAdmin ? ' (SMART needs admin rights)' : '') });
    }
    const pr = arr(p.devices && p.devices.problems);
    out.push({ key: 'drivers', label: 'Drivers', status: pr.length ? 'warn' : 'ok', text: pr.length ? `${pr.length} device(s) with problems` : 'all devices OK' });
    const pw = p.security && p.security.biosPwd;
    if (pw) {
      const set = [pw.admin && 'administrator', pw.poweron && 'power-on', pw.hdd && 'hard-drive'].filter(Boolean);
      out.push({ key: 'bios', label: 'BIOS password', status: set.length ? 'fail' : 'ok', text: set.length ? 'set: ' + set.join(', ') : 'not set' });
    }
    if (arr(p.security && p.security.absolute).length) out.push({ key: 'absolute', label: 'Computrace', status: 'fail', text: 'Absolute agent active' });
    return out;
  }

  /* ---------- "surprises" for the summary */
  function flags(p, opt) {
    const f = [];
    const add = (level, t, text) => f.push({ level, title: t, text });
    arr(opt.seen).forEach(s => add('info', 'This laptop has been inspected before', `${s.batch}, ${s.date}${s.verdict ? ' — ' + s.verdict : ''}`));

    const pw = p.security && p.security.biosPwd;
    if (pw) {
      const set = [pw.admin && 'administrator (Setup)', pw.poweron && 'power-on', pw.hdd && 'hard-drive', pw.sysmgmt && 'system management'].filter(Boolean);
      if (set.length) add('fail', 'A BIOS password is set', `Password: ${set.join(', ')}. Checked via ${pw.source}.`);
      else add('ok', 'No BIOS password', `Checked via ${pw.source}.`);
    }
    const abs = arr(p.security && p.security.absolute);
    if (abs.length) add('fail', 'Absolute (Computrace) is active', `Found: ${abs.join(', ')}. The BIOS tracking module was switched on by a previous owner — the laptop may be flagged as stolen or be locked remotely.`);

    const lic = p.license || {};
    if (lic.status === 1 && /KMS/.test(lic.channel || '')) add('warn', 'Windows activated via corporate KMS', 'Without the company server the activation will drop in about 180 days. You need your own license' + (lic.oa3 ? ' — the key from BIOS will do.' : '.'));
    else if (lic.status != null && lic.status !== 1) add('warn', 'Windows is not activated', LIC[lic.status] || `status ${lic.status}`);
    if (lic.oa3) add('ok', 'A Windows key is embedded in BIOS', `${(lic.oa3desc || '').replace(/^\[[\d.]+\]\s*/, '')} · …${lic.oa3.slice(-5)}. After a clean install of the same edition activation happens on its own.`);

    const bl = p.security && p.security.bitlocker;
    if ([1, 3, 5, 6, 8].includes(bl)) add('warn', 'BitLocker on drive C: ' + BL[bl], 'Before selling, decrypt or wipe the drive — otherwise the new owner may hit a recovery-key prompt.');

    const pr = arr(p.devices && p.devices.problems);
    if (pr.length) add('warn', `Problems in Device Manager: ${pr.length}`, pr.slice(0, 4).map(d => `${d.name || d.hw || d.id} — ${PROB[d.code] || 'code ' + d.code}`).join('; ') + (pr.length > 4 ? '; …' : ''));
    const nod = gpus(p).filter(g => g.noDriver || /Basic Display|Базовый видеоадаптер/i.test(g.name));
    if (nod.length) add('warn', `GPU with no driver: ${nod.map(g => g.name).join(', ')}`,
      'The card answers on the PCI bus (so it has not "dropped off"), but without a driver it cannot be stress-tested. The exact model and memory size appear once the driver is installed; the model can be found by searching the DEV_xxxx code.' +
      (nod.some(g => g.basic) ? ' Right now the image is driven by the Microsoft Basic Display Adapter — the screen and cooling tests will be inexact.' : ''));

    arr(p.battery).forEach((b, i) => {
      const h = batHealth(b);
      const nm = arr(p.battery).length > 1 ? `Battery ${i + 1}` : 'Battery';
      if (h == null) return;
      if (h < 60) add('fail', `${nm} worn out: ${h}% capacity`, `${num(b.full / 1000, 1)} of ${num(b.design / 1000, 1)} Wh — due for replacement.`);
      else if (h < 80) add('warn', `${nm}: ${h}% of design capacity`, `${num(b.full / 1000, 1)} of ${num(b.design / 1000, 1)} Wh${b.cycles ? `, ${b.cycles} cycles` : ''}.`);
    });
    if (!arr(p.battery).length && isLaptop(p) && p.battery) add('fail', 'Battery not found', 'ACPI reports no battery: it is disabled, missing or faulty.');

    disks(p).forEach(d => {
      if (d.health && d.health !== 'Healthy') add('fail', `Drive ${d.name}: ${d.health}`, 'Windows considers the drive faulty — due for replacement.');
      else if (d.wear != null && d.wear >= 50) add(d.wear >= 80 ? 'fail' : 'warn', `SSD wear ${d.name}: ${d.wear}%`, `${num(d.hours)} h of use.`);
      if ((d.readErr || 0) > 0) add('warn', `Read errors on ${d.name}`, `Uncorrected errors: ${d.readErr}.`);
    });

    const tag = assetTag(p);
    if (tag) add('info', 'Previous owner tag in BIOS', `Asset tag: "${tag}". Cleared with the vendor's utility.`);

    const mem = p.memory || {};
    const mods = arr(mem.modules);
    if (mem.slots > mods.length && mods.length) add('info', 'A free memory slot is available', `${mods.length} of ${mem.slots} used; BIOS reports a maximum of ${mem.maxGB} GB.`);

    if (!opt.isAdmin) add('info', 'Running without administrator rights', 'Disk SMART, TPM, Secure Boot and BIOS passwords were not checked. Launch START.cmd and accept the Windows prompt.');
    const order = { fail: 0, warn: 1, info: 2, ok: 3 };
    return f.sort((a, b) => order[a.level] - order[b.level]);
  }

  return { arr, num, pciName, cells, socFromCell, cellZone, cpuShort, memMaker, disks, sizeStr, batHealth, diag, internalPanel, resName, gpus, gpuShort, wifi, wwan, eth, wifiShort,
    title, isLaptop, assetTag, specs, autoChecks, flags, PANEL, CHASSIS, LIC, BL, PROB };
})();
