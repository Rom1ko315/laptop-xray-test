'use strict';
/* Расшифровка сырых сведений о железе: короткие имена, износ, «сюрпризы». */

const HW = (() => {
  const arr = x => (x == null ? [] : Array.isArray(x) ? x : (typeof x === 'object' && !Object.keys(x).length) ? [] : [x]);
  const num = (n, d = 0) => (n == null || isNaN(n) ? '—' : Number(n).toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d }));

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
  const CHASSIS = { 3: 'настольный', 8: 'портативный', 9: 'ноутбук', 10: 'ноутбук', 13: 'моноблок', 14: 'ультрабук', 30: 'планшет', 31: 'трансформер', 32: 'съёмный экран', 35: 'мини-ПК' };
  const LIC = { 0: 'не лицензирована', 1: 'активирована', 2: 'льготный период', 3: 'льготный период (после смены железа)', 4: 'льготный период (неподлинная)', 5: 'режим уведомлений — не активирована', 6: 'продлённый льготный период' };
  const BL = { 0: 'шифрование не поддерживается', 1: 'включён', 2: 'выключен', 3: 'идёт шифрование', 4: 'идёт расшифровка', 5: 'приостановлен', 6: 'включён, диск заблокирован', 8: 'ждёт активации (шифрование устройства)' };
  const PROB = {
    1: 'не настроено', 3: 'драйвер повреждён', 10: 'не запускается', 12: 'конфликт ресурсов', 14: 'нужна перезагрузка', 18: 'переустановить драйвер',
    19: 'ошибка реестра', 21: 'удаляется', 22: 'отключено', 28: 'нет драйвера', 29: 'отключено в BIOS', 31: 'драйвер не загрузился',
    32: 'служба отключена', 37: 'драйвер вернул ошибку', 39: 'драйвер не найден или повреждён', 43: 'устройство сообщило об ошибке',
    48: 'драйвер заблокирован', 52: 'драйвер без подписи',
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
  const sizeStr = gb => (gb >= 1000 ? `${num(gb / 1000, gb % 1000 ? 1 : 0)} ТБ` : `${num(gb)} ГБ`);

  function batHealth(b) {
    if (!b || !b.design || !b.full) return null;
    return Math.max(0, Math.min(120, Math.round(b.full / b.design * 100)));
  }

  /* ---------- батарея: сколько банок последовательно, процент по напряжению, зоны разряда */
  // Win32_Battery.DesignVoltage на многих ноутбуках (например, Dell) отдаёт ТЕКУЩЕЕ напряжение,
  // поэтому верим ему, только если оно похоже на паспортное (3,6–3,85 В × число банок).
  // Иначе подбираем число банок, при котором напряжение лучше всего согласуется с процентом:
  // у разряженной «в ноль» 3S-батареи 8,5 В — это 2,8 В на банку, а не «полная 2S».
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
    if (v < 2.5) return ['fail', 'критический разряд'];
    if (v < 3.0) return ['fail', 'глубокий разряд'];
    if (v < 3.3) return ['warn', 'почти пустая'];
    if (v > 4.45) return ['fail', 'перезаряд'];
    return ['ok', 'норма'];
  }

  function diag(m) {
    // EDID хранит размер в целых сантиметрах (обычно с отбрасыванием дробной части),
    // поэтому берём середину сантиметра и пропорции из разрешения, а потом
    // притягиваем к ближайшей стандартной диагонали для такого соотношения сторон.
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
  // Модель по коду PCI из выборки pci.ids (pci-gpu.js) — работает и без драйвера.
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

  /* ---------- характеристики для паспорта: [название, значение] */
  function specs(p) {
    const out = [];
    const cpu = p.cpu || {};
    if (cpu.name) out.push(['Процессор', `${cpuShort(cpu.name)} · ${cpu.cores} ядер / ${cpu.threads} потоков`]);
    const mem = p.memory || {};
    if (mem.totalGB) {
      const mods = arr(mem.modules);
      const t = mods[0] || {};
      out.push(['Память', `${num(mem.totalGB)} ГБ ${t.type || ''}${t.mhz ? ' ' + t.mhz + ' МГц' : ''}${mods.length > 1 ? ` (${mods.map(m => num(m.gb) + '').join('+')})` : ''}`.replace(/\s+/g, ' ')]);
    }
    disks(p).forEach((d, i) => out.push([i ? 'Накопитель ' + (i + 1) : 'Накопитель', `${sizeStr(d.sizeGB)} ${d.type} · ${d.name}`]));
    const pn = internalPanel(p);
    if (pn) {
      const dg = diag(pn);
      out.push(['Экран', [dg ? `${String(dg).replace('.', ',')}″` : '', pn.w ? `${pn.w}×${pn.h}${resName(pn.w, pn.h) ? ' ' + resName(pn.w, pn.h) : ''}` : '', pn.hz ? `${pn.hz} Гц` : '', pn.maker ? `матрица ${PANEL[pn.maker] || pn.maker}` : ''].filter(Boolean).join(' · ')]);
    }
    const g = gpus(p);
    if (g.length) out.push(['Видео', g.map(x => gpuShort(x.name) + (x.noDriver ? ' (без драйвера)' : '') + (x.vramMB >= 1024 && !/\d\s?GB|UHD|Iris|Radeon\(TM\) Graphics|Radeon Graphics|HD Graphics/i.test(x.name) ? ` ${num(x.vramMB / 1024)} ГБ` : '')).join(' + ')]);
    arr(p.battery).forEach((b, i) => {
      const h = batHealth(b);
      out.push([i ? 'Батарея 2' : 'Батарея', `${h != null ? h + '% ёмкости' : 'нет данных'}${b.design ? ` · ${num(b.full / 1000, 1)} из ${num(b.design / 1000, 1)} Вт·ч` : ''}${b.cycles ? ` · ${b.cycles} циклов` : ''}`]);
    });
    const net = [];
    const w = wifi(p); if (w) net.push(/Wi-?Fi/i.test(w.desc) ? wifiShort(w.desc) : 'Wi-Fi ' + wifiShort(w.desc));
    if (arr(p.devices && p.devices.bluetooth).length) net.push('Bluetooth');
    if (wwan(p)) net.push('LTE/5G-модем');
    if (eth(p)) net.push('Ethernet');
    if (net.length) out.push(['Связь', net.join(' · ')]);
    const extra = [];
    const dv = p.devices || {};
    const cams = arr(dv.cameras);
    if (cams.length) extra.push(cams.some(c => /IR/i.test(c)) ? 'веб-камера + ИК (Windows Hello)' : 'веб-камера');
    if (arr(dv.biometric).length) extra.push('сканер отпечатка');
    if (arr(dv.smartcard).length) extra.push('смарт-карты');
    if (arr(dv.cardreader).length) extra.push('кардридер');
    if (arr(dv.touch).length) extra.push('сенсорный экран');
    if (extra.length) out.push(['Оснащение', extra.join(' · ')]);
    const os = p.os || {};
    if (os.caption) {
      const lic = p.license || {};
      const act = lic.status === 1 ? (/KMS/.test(lic.channel || '') ? 'KMS (корпоративная)' : 'активирована') : lic.status != null ? 'не активирована' : '';
      out.push(['Windows', `${os.caption.replace(/^Microsoft\s+|^Майкрософт\s+/i, '')}${os.display ? ' ' + os.display : ''}${act ? ' · ' + act : ''}${lic.oa3 ? ' · ключ в BIOS' : ''}`]);
    }
    return out;
  }

  /* ---------- автоматические проверки (по данным, без участия человека) */
  function autoChecks(p, isAdmin) {
    const out = [];
    const bats = arr(p.battery);
    if (bats.length) {
      const hs = bats.map(batHealth).filter(h => h != null);
      const h = hs.length ? Math.min(...hs) : null;
      const b = bats[0];
      out.push({ key: 'battery', label: 'Износ батареи', status: h == null ? 'warn' : h >= 80 ? 'ok' : h >= 60 ? 'warn' : 'fail',
        text: h == null ? 'ёмкость не сообщает' : `${h}% от заводской ёмкости${b.cycles ? ', ' + b.cycles + ' циклов' : ''}` });
    } else if (isLaptop(p)) {
      out.push({ key: 'battery', label: 'Износ батареи', status: 'fail', text: 'батарея не обнаружена' });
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
        if (d.health) bits.push(d.health === 'Healthy' ? 'исправен' : d.health === 'Warning' ? 'предупреждение' : 'неисправен');
        if (d.wear != null) bits.push(`износ ${d.wear}%`);
        if (d.hours != null) bits.push(`${num(d.hours)} ч`);
        return `${sizeStr(d.sizeGB)} ${d.type}: ${bits.join(', ') || 'нет данных'}`;
      });
      out.push({ key: 'disk', label: 'Накопитель', status: st, text: parts.join('; ') + (ds.some(d => !d.smart) && !isAdmin ? ' (SMART — нужны права админа)' : '') });
    }
    const pr = arr(p.devices && p.devices.problems);
    out.push({ key: 'drivers', label: 'Драйверы', status: pr.length ? 'warn' : 'ok', text: pr.length ? `${pr.length} устр. с проблемами` : 'все устройства в порядке' });
    const pw = p.security && p.security.biosPwd;
    if (pw) {
      const set = [pw.admin && 'администратора', pw.poweron && 'на включение', pw.hdd && 'на диск'].filter(Boolean);
      out.push({ key: 'bios', label: 'Пароль BIOS', status: set.length ? 'fail' : 'ok', text: set.length ? 'установлен: ' + set.join(', ') : 'не установлен' });
    }
    if (arr(p.security && p.security.absolute).length) out.push({ key: 'absolute', label: 'Computrace', status: 'fail', text: 'активен агент Absolute' });
    return out;
  }

  /* ---------- «сюрпризы» для сводки */
  function flags(p, opt) {
    const f = [];
    const add = (level, t, text) => f.push({ level, title: t, text });
    arr(opt.seen).forEach(s => add('info', 'Этот ноутбук уже проходил проверку', `${s.batch}, ${s.date}${s.verdict ? ' — ' + s.verdict : ''}`));

    const pw = p.security && p.security.biosPwd;
    if (pw) {
      const set = [pw.admin && 'администратора (Setup)', pw.poweron && 'на включение', pw.hdd && 'на жёсткий диск', pw.sysmgmt && 'системного управления'].filter(Boolean);
      if (set.length) add('fail', 'Установлен пароль BIOS', `Пароль ${set.join(', ')}. Проверено через ${pw.source}.`);
      else add('ok', 'Паролей BIOS нет', `Проверено через ${pw.source}.`);
    }
    const abs = arr(p.security && p.security.absolute);
    if (abs.length) add('fail', 'Активен Absolute (Computrace)', `Найдено: ${abs.join(', ')}. Модуль слежения в BIOS включён прежним владельцем — ноутбук может быть в розыске или его заблокируют удалённо.`);

    const lic = p.license || {};
    if (lic.status === 1 && /KMS/.test(lic.channel || '')) add('warn', 'Windows активирована корпоративным KMS', 'Без сервера компании активация слетит примерно через 180 дней. Нужна своя лицензия' + (lic.oa3 ? ' — ключ из BIOS подойдёт.' : '.'));
    else if (lic.status != null && lic.status !== 1) add('warn', 'Windows не активирована', LIC[lic.status] || `статус ${lic.status}`);
    if (lic.oa3) add('ok', 'В BIOS зашит ключ Windows', `${(lic.oa3desc || '').replace(/^\[[\d.]+\]\s*/, '')} · …${lic.oa3.slice(-5)}. После чистой установки той же редакции активация пройдёт сама.`);

    const bl = p.security && p.security.bitlocker;
    if ([1, 3, 5, 6, 8].includes(bl)) add('warn', 'BitLocker на диске C: ' + BL[bl], 'Перед продажей диск лучше расшифровать или стереть — иначе новый владелец может упереться в ключ восстановления.');

    const pr = arr(p.devices && p.devices.problems);
    if (pr.length) add('warn', `Проблемы в диспетчере устройств: ${pr.length}`, pr.slice(0, 4).map(d => `${d.name || d.hw || d.id} — ${PROB[d.code] || 'код ' + d.code}`).join('; ') + (pr.length > 4 ? '; …' : ''));
    const nod = gpus(p).filter(g => g.noDriver || /Basic Display|Базовый видеоадаптер/i.test(g.name));
    if (nod.length) add('warn', `Видеокарта без драйвера: ${nod.map(g => g.name).join(', ')}`,
      'Карта отвечает на шине PCI (то есть не «отвалилась»), но под нагрузкой без драйвера её не проверить. Точная модель и объём памяти появятся после установки драйвера; по коду DEV_xxxx модель находится поиском.' +
      (nod.some(g => g.basic) ? ' Сейчас картинку выводит «Базовый видеоадаптер Microsoft» — тест экрана и охлаждения будет неточным.' : ''));

    arr(p.battery).forEach((b, i) => {
      const h = batHealth(b);
      const nm = arr(p.battery).length > 1 ? `Батарея ${i + 1}` : 'Батарея';
      if (h == null) return;
      if (h < 60) add('fail', `${nm} изношена: ${h}% ёмкости`, `${num(b.full / 1000, 1)} из ${num(b.design / 1000, 1)} Вт·ч — под замену.`);
      else if (h < 80) add('warn', `${nm}: ${h}% от заводской ёмкости`, `${num(b.full / 1000, 1)} из ${num(b.design / 1000, 1)} Вт·ч${b.cycles ? `, ${b.cycles} циклов` : ''}.`);
    });
    if (!arr(p.battery).length && isLaptop(p) && p.battery) add('fail', 'Батарея не найдена', 'ACPI не сообщает о батарее: она отключена, отсутствует или неисправна.');

    disks(p).forEach(d => {
      if (d.health && d.health !== 'Healthy') add('fail', `Накопитель ${d.name}: ${d.health}`, 'Windows считает диск неисправным — под замену.');
      else if (d.wear != null && d.wear >= 50) add(d.wear >= 80 ? 'fail' : 'warn', `Износ SSD ${d.name}: ${d.wear}%`, `Отработано ${num(d.hours)} ч.`);
      if ((d.readErr || 0) > 0) add('warn', `Ошибки чтения на ${d.name}`, `Неисправленных ошибок: ${d.readErr}.`);
    });

    const tag = assetTag(p);
    if (tag) add('info', 'Метка прежнего владельца в BIOS', `Asset tag: «${tag}». Стирается утилитой производителя.`);

    const mem = p.memory || {};
    const mods = arr(mem.modules);
    if (mem.slots > mods.length && mods.length) add('info', 'Есть свободный слот памяти', `Занято ${mods.length} из ${mem.slots}; максимум по данным BIOS — ${mem.maxGB} ГБ.`);

    if (!opt.isAdmin) add('info', 'Запущено без прав администратора', 'SMART дисков, TPM, Secure Boot и пароли BIOS не проверены. Запустите СТАРТ.cmd и согласитесь на запрос Windows.');
    const order = { fail: 0, warn: 1, info: 2, ok: 3 };
    return f.sort((a, b) => order[a.level] - order[b.level]);
  }

  return { arr, num, pciName, cells, socFromCell, cellZone, cpuShort, memMaker, disks, sizeStr, batHealth, diag, internalPanel, resName, gpus, gpuShort, wifi, wwan, eth, wifiShort,
    title, isLaptop, assetTag, specs, autoChecks, flags, PANEL, CHASSIS, LIC, BL, PROB };
})();
