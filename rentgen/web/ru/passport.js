'use strict';
/* Паспорт ноутбука: самостоятельный HTML (печатается на A4, открывается без программы)
   и строка для таблицы партии (CSV с «;» — так её сразу понимает русский Excel). */

const PP = (() => {
  const e = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = { ok: '#12a36a', warn: '#d98a00', fail: '#d93347', skip: '#8a97a8', '': '#b8c2cf' };
  const ICON = { ok: '✓', warn: '!', fail: '✕', skip: '–', '': '·' };
  const GRADE_TEXT = { A: 'как новый', B: 'лёгкие следы использования', C: 'заметный износ', D: 'дефекты корпуса' };
  const fmtDate = d => d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

  function qrText(d) {
    const s = d.parts.system || {};
    const cpu = HW.cpuShort((d.parts.cpu || {}).name);
    const mem = (d.parts.memory || {}).totalGB;
    const disks = HW.disks(d.parts).map(x => HW.sizeStr(x.sizeGB) + ' ' + x.type).join(' + ');
    const bat = HW.batHealth(HW.arr(d.parts.battery)[0]);
    return [
      d.title,
      's/n ' + (s.serial || '—'),
      [cpu, mem ? mem + ' ГБ' : '', disks].filter(Boolean).join(' · '),
      bat != null ? 'Батарея ' + bat + '%' : '',
      'Итог: ' + d.verdict.title + (d.cosmetic.grade ? ' · класс ' + d.cosmetic.grade : ''),
      'Проверено ' + d.date.toLocaleDateString('ru-RU'),
    ].filter(Boolean).join('\n');
  }

  function screenMap(marks) {
    if (!marks.length) return '';
    return `<div class="smap">${marks.map(m => `<i style="left:${m.x * 100}%;top:${m.y * 100}%"></i>`).join('')}</div>`;
  }

  function build(d) {
    const s = d.parts.system || {};
    const v = d.verdict;
    let qr = '';
    try { qr = QR.svg(qrText(d)); } catch (err) { qr = ''; }
    const rows = d.auto.concat(d.manual);
    const cos = d.cosmetic;
    return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Паспорт — ${e(d.title)} — ${e(s.serial || '')}</title>
<style>
  @page { size: A4; margin: 11mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 12.5px/1.45 "Segoe UI", system-ui, -apple-system, sans-serif; color: #0b1220; background: #e9eef5; }
  .sheet { max-width: 190mm; margin: 0 auto; background: #fff; padding: 11mm 12mm; }
  @media screen { body { padding: 18px; } .sheet { border-radius: 8px; box-shadow: 0 12px 40px rgba(11,18,32,.14); } }
  @media print { body { background: #fff; } .sheet { padding: 0; max-width: none; } }
  .top { display: flex; justify-content: space-between; gap: 18px; align-items: flex-start; border-bottom: 2px solid #0b1220; padding-bottom: 12px; }
  .kicker { font-size: 10.5px; letter-spacing: .22em; text-transform: uppercase; color: #4b5b70; }
  h1 { font-size: 25px; margin: 4px 0 6px; letter-spacing: -.01em; line-height: 1.15; }
  .ids { display: flex; flex-wrap: wrap; gap: 4px 18px; color: #4b5b70; }
  .ids b { color: #0b1220; font-family: Consolas, "Cascadia Mono", monospace; font-weight: 600; }
  .qr { width: 33mm; flex: none; text-align: center; font-size: 9px; color: #6a7a8e; }
  .qr svg { width: 33mm; height: 33mm; display: block; }
  .verdict { margin: 14px 0; padding: 11px 14px; border-radius: 8px; display: flex; gap: 12px; align-items: center; border: 1.5px solid ${COLORS[v.level]}; background: ${COLORS[v.level]}12; }
  .verdict .big { font-size: 18px; font-weight: 700; color: ${COLORS[v.level]}; }
  .verdict .sm { color: #4b5b70; }
  .verdict .ic { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: ${COLORS[v.level]}; color: #fff; font-weight: 800; font-size: 16px; flex: none; }
  h2 { font-size: 11px; letter-spacing: .18em; text-transform: uppercase; color: #4b5b70; margin: 16px 0 6px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 5px 8px 5px 0; border-bottom: 1px solid #e3e8ef; vertical-align: top; }
  td:first-child { width: 31mm; color: #4b5b70; }
  .tests { display: grid; grid-template-columns: 1fr 1fr; gap: 0 18px; }
  .t { display: flex; gap: 8px; padding: 5px 0; border-bottom: 1px solid #e3e8ef; break-inside: avoid; }
  .t .i { width: 17px; height: 17px; border-radius: 50%; color: #fff; font-size: 10.5px; font-weight: 800; display: grid; place-items: center; flex: none; margin-top: 1px; }
  .t b { display: inline-block; min-width: 25mm; }
  .t span { color: #3a4a5e; }
  .cos { display: flex; gap: 16px; align-items: flex-start; }
  .grade { width: 15mm; height: 15mm; border-radius: 8px; border: 2px solid #0b1220; display: grid; place-items: center; font-size: 24px; font-weight: 800; flex: none; }
  .smap { position: relative; width: 44mm; aspect-ratio: 16/9; border: 1.5px solid #0b1220; border-radius: 3px; flex: none; background: #f6f8fb; }
  .smap i { position: absolute; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: #d93347; }
  .foot { margin-top: 16px; padding-top: 9px; border-top: 1px solid #c9d2de; display: flex; justify-content: space-between; gap: 12px; color: #6a7a8e; font-size: 11px; }
  .sign { margin-top: 18px; display: flex; gap: 30px; color: #6a7a8e; font-size: 11px; }
  .sign div { flex: 1; border-top: 1px solid #9aa7b8; padding-top: 3px; }
</style></head><body><div class="sheet">
  <div class="top">
    <div>
      <div class="kicker">Паспорт ноутбука · ${e(fmtDate(d.date))}${d.settings.batch ? ' · ' + e(d.settings.batch) : ''}</div>
      <h1>${e(d.title)}</h1>
      <div class="ids">
        <span>Серийный номер <b>${e(s.serial || '—')}</b></span>
        ${s.mtm ? `<span>Тип <b>${e(s.mtm)}</b></span>` : ''}
        <span>BIOS <b>${e(s.biosVersion || '—')}</b></span>
      </div>
    </div>
    ${qr ? `<div class="qr">${qr}отсканируйте телефоном</div>` : ''}
  </div>

  <div class="verdict"><span class="ic">${ICON[v.level]}</span><div><div class="big">${e(v.title)}</div>${v.text ? `<div class="sm">${e(v.text)}</div>` : ''}</div></div>

  <h2>Характеристики</h2>
  <table>${d.specs.map(([k, val]) => `<tr><td>${e(k)}</td><td>${e(val)}</td></tr>`).join('')}</table>

  <h2>Проверки</h2>
  <div class="tests">${rows.map(r => `<div class="t"><span class="i" style="background:${COLORS[r.status || '']}">${ICON[r.status || '']}</span>
    <div><b>${e(r.label)}</b> <span>${e(r.text)}</span></div></div>`).join('')}</div>

  ${cos.grade || cos.defects.length || cos.comment || d.marks.length ? `<h2>Внешний вид и замечания</h2>
  <div class="cos">
    ${cos.grade ? `<div class="grade">${e(cos.grade)}</div>` : ''}
    <div style="flex:1">
      ${cos.grade ? `<div><b>Класс ${e(cos.grade)}</b> — ${e(GRADE_TEXT[cos.grade] || '')}</div>` : ''}
      ${cos.defects.length ? `<div>${e(cos.defects.join(', '))}</div>` : ''}
      ${cos.comment ? `<div style="margin-top:4px;white-space:pre-wrap">${e(cos.comment)}</div>` : ''}
      ${d.marks.length ? `<div style="margin-top:4px;color:#4b5b70">Отмечено дефектов экрана: ${d.marks.length} (на схеме справа)</div>` : ''}
    </div>
    ${screenMap(d.marks)}
  </div>` : ''}

  <div class="sign"><div>Мастер${d.settings.master ? ': ' + e(d.settings.master) : ''}</div><div>Дата</div><div>Подпись</div></div>
  <div class="foot"><span>${e(d.settings.footer || '')}</span><span>Проверка заняла ${d.minutes} мин · отчёт ${e(d.id)}</span></div>
</div></body></html>`;
  }

  const COLS = ['ID', 'Дата', 'Производитель', 'Модель', 'Серийный номер', 'Процессор', 'ОЗУ, ГБ', 'Память (TM5)', 'Накопитель', 'Состояние диска',
    'Батарея, %', 'Циклы', 'Экран', 'Клавиатура', 'Экран (тест)', 'Тачпад', 'Динамики', 'Микрофон', 'Камера', 'Wi-Fi', 'USB',
    'Зарядка', 'От батареи', 'Охлаждение', 'Пароль BIOS', 'Windows', 'Внешний вид', 'Итог', 'Комментарий'];
  const cell = v => {
    const t = String(v == null ? '' : v).replace(/\r?\n/g, ' ');
    return /[;"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  const csvHeader = () => COLS.join(';');
  function csvRow(d) {
    const p = d.parts, s = p.system || {};
    const res = k => { const r = d.manual.find(x => x.key === k); return r && r.status ? `${{ ok: 'OK', warn: 'замечания', fail: 'НЕИСПРАВНО', skip: '—' }[r.status]}: ${r.text}` : 'не проверялось'; };
    const auto = k => d.auto.find(x => x.key === k);
    const disks = HW.disks(p);
    const bat = HW.arr(p.battery)[0];
    const spec = k => (d.specs.find(x => x[0] === k) || [])[1] || '';
    const bios = auto('bios');
    return [
      d.id, fmtDate(d.date), s.vendor, (s.model || ''), s.serial, HW.cpuShort((p.cpu || {}).name), (p.memory || {}).totalGB, res('ram'),
      disks.map(x => HW.sizeStr(x.sizeGB) + ' ' + x.type).join(' + '), (auto('disk') || {}).text || '',
      HW.batHealth(bat) != null ? HW.batHealth(bat) : '', bat && bat.cycles ? bat.cycles : '', spec('Экран'),
      res('keyboard'), res('screen'), res('touchpad'), res('speakers'), res('mic'), res('camera'), res('wifi'), res('usb'),
      res('charging'), res('onbattery'), res('cooling'),
      bios ? bios.text : 'не проверялся', spec('Windows'),
      [d.cosmetic.grade, d.cosmetic.defects.join(', ')].filter(Boolean).join(' — '), d.verdict.title, d.cosmetic.comment,
    ].map(cell).join(';');
  }

  return { build, csvHeader, csvRow, qrText };
})();
