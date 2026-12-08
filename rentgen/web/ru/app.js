'use strict';
/* Рентген — каркас: сканирование, навигация, сводка, итог и паспорт. */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { arr, num } = HW;
const api = {
  get: p => fetch(p, { cache: 'no-store' }).then(r => r.json()),
  post: (p, body) => fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()),
};

const R = {
  parts: {}, isAdmin: false, errors: [], reports: '',
  results: {},
  state: {},
  settings: { batch: '', master: '', footer: '' },
  seen: [], batches: [],
  cosmetic: { grade: '', defects: [], comment: '' },
  verdictOverride: '',
  started: Date.now(),
  saved: null,
  current: null, cleanup: null,
};

const STATUS_WORD = { ok: 'Исправно', warn: 'Замечания', fail: 'Неисправно', skip: 'Не проверялось' };
const STATUS_ICON = { ok: '✓', warn: '!', fail: '✕', skip: '–' };
const RANK = { fail: 3, warn: 2, ok: 1, skip: 0 };
const worst = list => list.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), list[0]);

const STEPS = [
  { id: 'summary', title: 'Сводка', sub: 'железо и сюрпризы', keys: [], render: (m) => renderSummary(m) },
  { id: 'ram', title: 'Память', sub: 'TestMem5', keys: ['ram'], render: (m, c) => T.ram(m, c) },
  { id: 'keyboard', title: 'Клавиатура', sub: 'каждая клавиша', keys: ['keyboard'], render: (m, c) => KBD.test(m, c) },
  { id: 'screen', title: 'Экран', sub: 'пиксели и засветы', keys: ['screen'], render: (m, c) => T.screen(m, c) },
  { id: 'touchpad', title: 'Тачпад', sub: 'кнопки и жесты', keys: ['touchpad'], render: (m, c) => T.touchpad(m, c) },
  { id: 'sound', title: 'Звук', sub: 'динамики и микрофон', keys: ['speakers', 'mic'], render: (m, c) => T.sound(m, c) },
  { id: 'camera', title: 'Камера', sub: 'картинка и шторка', keys: ['camera'], render: (m, c) => T.camera(m, c) },
  { id: 'wifi', title: 'Wi-Fi', sub: 'антенны и связь', keys: ['wifi'], render: (m, c) => T.wifi(m, c) },
  { id: 'usb', title: 'USB-порты', sub: 'по очереди каждый', keys: ['usb'], render: (m, c) => T.usb(m, c) },
  { id: 'battery', title: 'Батарея', sub: 'вольты, заряд, разряд', keys: ['charging', 'onbattery'], render: (m, c) => T.battery(m, c) },
  { id: 'cooling', title: 'Охлаждение', sub: 'нагрузка и троттлинг', keys: ['cooling'], render: (m, c) => T.cooling(m, c) },
  { id: 'final', title: 'Паспорт', sub: 'итог и сохранение', keys: [], render: (m) => renderFinal(m) },
];
const CHECKS = [
  ['ram', 'Память (TM5)', 'ram'], ['keyboard', 'Клавиатура', 'keyboard'], ['screen', 'Экран', 'screen'], ['touchpad', 'Тачпад', 'touchpad'],
  ['speakers', 'Динамики', 'sound'], ['mic', 'Микрофон', 'sound'], ['camera', 'Камера', 'camera'],
  ['wifi', 'Wi-Fi', 'wifi'], ['usb', 'USB-порты', 'usb'], ['charging', 'Зарядка', 'battery'], ['onbattery', 'От батареи', 'battery'],
  ['cooling', 'Охлаждение', 'cooling'],
];

/* ------------------------------------------------------------------ результаты и вердикты */
const refreshers = new Map();
function suggest(key, status, text) {
  const r = R.results[key];
  if (r && r.manual) return;
  if (r && r.status === status && r.text === text) return;
  R.results[key] = { status, text, note: (r && r.note) || '', manual: false };
  (refreshers.get(key) || (() => {}))();
  updateNav();
}
function unsuggest(key) {
  const r = R.results[key];
  if (r && !r.manual) { delete R.results[key]; (refreshers.get(key) || (() => {}))(); updateNav(); }
}

function makeVerdict(el, key, opts = {}) {
  const o = { ok: 'Работает', warn: 'Есть замечания', fail: 'Не работает', skip: 'Пропустить', title: '', next: true, ...opts };
  const labels = { ok: o.ok, warn: o.warn, fail: o.fail, skip: 'Не проверялось' };
  el.innerHTML = `<div class="verdict card">
      <div class="vrow">
        ${o.title ? `<span class="vtitle">${esc(o.title)}</span>` : ''}
        <button class="vbtn" data-v="ok">✓ ${esc(o.ok)}</button>
        <button class="vbtn" data-v="warn">! ${esc(o.warn)}</button>
        <button class="vbtn" data-v="fail">✕ ${esc(o.fail)}</button>
        <button class="vbtn" data-v="skip">${esc(o.skip)}</button>
        ${o.next ? '<button class="btn primary vnext" data-next>Дальше →</button>' : ''}
      </div>
      <div class="vhint"></div>
      <input type="text" class="vnote" placeholder="Заметка, если нужно: например, «тугая кнопка питания»">
    </div>`;
  const hintEl = $('.vhint', el), noteEl = $('.vnote', el);
  noteEl.value = (R.results[key] && R.results[key].note) || '';
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (b) {
      const v = b.dataset.v;
      const cur = R.results[key];
      if (cur && cur.manual && cur.status === v) delete R.results[key];
      else {
        const t = (o.autoText && o.autoText(v)) || labels[v];
        R.results[key] = { status: v, text: t, note: noteEl.value.trim(), manual: true };
      }
      refresh(); updateNav();
    }
    if (e.target.closest('[data-next]')) goNext();
  });
  noteEl.addEventListener('input', () => { if (R.results[key]) R.results[key].note = noteEl.value.trim(); });
  function refresh() {
    const r = R.results[key];
    $$('[data-v]', el).forEach(b => b.classList.toggle('on', !!r && r.status === b.dataset.v));
    const h = o.hint ? o.hint() : '';
    hintEl.innerHTML = (r ? `<b>${STATUS_WORD[r.status]}:</b> ${esc(r.text)}${r.manual ? '' : '<span class="auto-tag">определено само</span>'}` : '<span class="dim">Оценка ещё не поставлена.</span>')
      + (h ? `<div>${esc(h)}</div>` : '');
  }
  refreshers.set(key, refresh);
  refresh();
  return { refresh };
}

function toast(text, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

const ctx = {
  esc, api, num, arr, sleep, toast,
  get parts() { return R.parts; },
  get isAdmin() { return R.isAdmin; },
  state: R.state,
  verdict: makeVerdict,
  suggest, unsuggest,
  next: () => goNext(),
};

/* ------------------------------------------------------------------ навигация */
function renderNav() {
  $('#steps').innerHTML = STEPS.map((s, i) => `<button class="step" data-step="${s.id}">
      <span class="num">${i + 1}</span><span class="t">${s.title}<small>${s.sub}</small></span></button>`).join('');
  $('#steps').addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) go(b.dataset.step); });
}
function stepStatus(s) {
  if (s.id === 'summary') return R.summaryStatus || '';
  if (s.id === 'final') return R.saved ? 'ok' : '';
  const st = s.keys.map(k => R.results[k] && R.results[k].status).filter(Boolean);
  return st.length ? worst(st) : '';
}
function updateNav() {
  $$('.step').forEach((b, i) => {
    const s = STEPS.find(x => x.id === b.dataset.step);
    const st = stepStatus(s);
    b.dataset.s = st;
    b.classList.toggle('active', s.id === R.current);
    $('.num', b).textContent = st && st !== 'skip' ? STATUS_ICON[st] : String(i + 1);
  });
  const done = CHECKS.filter(([k]) => R.results[k]).length;
  const mins = Math.max(1, Math.round((Date.now() - R.started) / 60000));
  $('#sideFoot').innerHTML = `<div><b>${done}</b> из ${CHECKS.length} проверок · ${mins} мин</div>
    <div class="progress"><i style="width:${done / CHECKS.length * 100}%"></i></div>
    <div>${esc(R.settings.batch || '')}</div>`;
}
setInterval(() => { if (R.current) updateNav(); }, 30000);

function go(id) {
  if (R.cleanup) { try { R.cleanup(); } catch (e) { console.error(e); } R.cleanup = null; }
  refreshers.clear();
  R.current = id;
  const s = STEPS.find(x => x.id === id);
  const main = $('#main');
  main.innerHTML = '';
  main.scrollTop = 0;
  try {
    const c = s.render(main, ctx);
    if (typeof c === 'function') R.cleanup = c;
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><h2>Этот шаг не открылся</h2><p class="muted">${esc(e.message)}</p></div>`;
  }
  updateNav();
}
function goNext() {
  const i = STEPS.findIndex(s => s.id === R.current);
  if (i >= 0 && i < STEPS.length - 1) go(STEPS[i + 1].id);
}

/* ------------------------------------------------------------------ сканирование */
const PART_EL = { system: 'system', cpu: 'cpu', memory: 'memory', disks: 'disks', battery: 'battery', devices: 'devices', display: 'display', network: 'network', os: 'os', security: 'security', license: 'os' };
function lightPart(k, p) {
  const id = PART_EL[k];
  if (!id) return;
  const g = document.getElementById('c-' + id);
  if (g) (g.classList.contains('c') ? [g] : $$('.c', g)).forEach(c => c.classList.add('lit'));
  const l = document.getElementById('l-' + id); if (l) l.classList.add('on');
  const v = document.getElementById('v-' + id);
  let text = '';
  try {
    if (k === 'cpu') { text = HW.cpuShort(p.cpu.name); const f = document.getElementById('c-fan'); $$('.c', f).forEach(c => c.classList.add('lit')); $('#l-fan').classList.add('on'); }
    if (k === 'memory') { const m = arr(p.memory.modules)[0] || {}; text = `${num(p.memory.totalGB)} ГБ ${m.type || ''}`; }
    if (k === 'disks') text = HW.disks(p).map(d => HW.sizeStr(d.sizeGB) + ' ' + d.type.replace(' SSD', '')).join(' + ');
    if (k === 'battery') { const b = arr(p.battery)[0]; const h = HW.batHealth(b); text = h != null ? `${h}% ёмкости` : (b ? 'есть' : 'нет'); }
    if (k === 'display') text = HW.gpus(p).map(g => HW.gpuShort(g.name).replace(/^(Intel|AMD|NVIDIA)\s+/, '')).join(' + ');
    if (k === 'network') { const w = HW.wifi(p); text = w ? HW.wifiShort(w.desc).replace(/^Intel\s+/, '') : ''; }
  } catch (e) { /* частичные данные — не страшно */ }
  if (v && text) { v.textContent = text; v.classList.add('on'); }
}

async function boot() {
  renderNav();
  const t0 = Date.now();
  const lit = new Set();
  let info = null;
  for (;;) {
    try { info = await api.get('/api/info'); }
    catch (e) { $('#scanStage').textContent = 'Жду сервер'; await sleep(600); continue; }
    $('#scanStage').textContent = info.stage;
    Object.keys(info.parts || {}).forEach(k => { if (!lit.has(k)) { lit.add(k); lightPart(k, info.parts); } });
    if (info.ready && Date.now() - t0 > 2600) break;
    await sleep(300);
  }
  R.parts = info.parts || {};
  R.isAdmin = !!info.isAdmin;
  R.errors = arr(info.errors);
  R.reports = info.reports || '';
  try {
    const s = await api.get('/api/settings?serial=' + encodeURIComponent((R.parts.system && R.parts.system.serial) || ''));
    R.settings = s.settings || R.settings;
    R.seen = arr(s.seen); R.batches = arr(s.batches);
  } catch (e) { /* без настроек тоже работаем */ }
  const fl = HW.flags(R.parts, { seen: R.seen, isAdmin: R.isAdmin });
  R.summaryStatus = fl.some(f => f.level === 'fail') ? 'fail' : fl.some(f => f.level === 'warn') ? 'warn' : 'ok';
  document.title = 'Рентген · ' + HW.title(R.parts);
  $('#scanStage').textContent = 'Готово';
  await sleep(350);
  $('#scan').classList.add('gone');
  go('summary');
  const ping = () => api.get('/api/ping').catch(() => {});
  ping(); setInterval(ping, 10000);
}

/* ------------------------------------------------------------------ сводка */
function ring(pct, color) {
  const r = 30, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct || 0));
  return `<svg class="ring" viewBox="0 0 74 74"><circle cx="37" cy="37" r="${r}" fill="none" stroke="#1b2f4a" stroke-width="8"/>
    <circle cx="37" cy="37" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round"
      stroke-dasharray="${c * v / 100} ${c}" transform="rotate(-90 37 37)"/>
    <text x="37" y="42" text-anchor="middle" fill="#e4f0ff" font-size="17" font-weight="650">${pct == null ? '?' : pct + '%'}</text></svg>`;
}
const colorFor = (v, good, bad) => (v == null ? '#6b7f99' : v >= good ? '#3ddc97' : v >= bad ? '#ffb547' : '#ff5d6c');
const chip = (label, yes) => `<span class="chip ${yes ? 'yes' : 'no'}">${esc(label)}</span>`;
const kv = rows => `<dl class="kv">${rows.filter(r => r && r[1] !== '' && r[1] != null).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;

function renderSummary(main) {
  const p = R.parts;
  const s = p.system || {};
  const fl = HW.flags(p, { seen: R.seen, isAdmin: R.isAdmin });
  const cpu = p.cpu || {}, mem = p.memory || {}, os = p.os || {}, lic = p.license || {}, sec = p.security || {}, dv = p.devices || {};
  const mods = arr(mem.modules);
  const panel = HW.internalPanel(p);
  const chassis = arr(s.chassis).map(c => HW.CHASSIS[c]).filter(Boolean)[0] || '';

  const diskCards = HW.disks(p).map(d => {
    const life = d.wear != null ? 100 - d.wear : null;
    return `<div style="margin-top:12px">
      <div class="big" style="font-size:16px">${esc(HW.sizeStr(d.sizeGB))} ${esc(d.type)}</div>
      <div class="sub">${esc(d.name)}</div>
      ${life != null ? `<div class="meter"><i style="width:${life}%;background:${colorFor(life, 50, 20)}"></i></div>` : ''}
      ${kv([
        ['Состояние', d.health === 'Healthy' ? 'исправен' : d.health || '—'],
        ['Ресурс', life != null ? `осталось ${life}%` : d.smart ? '' : (R.isAdmin ? 'не сообщает' : 'нужны права админа')],
        ['Наработка', d.hours != null ? `${num(d.hours)} ч (${num(d.hours / 24 / 365, 1)} г.)` : ''],
        ['Температура', d.tempC ? `${d.tempC} °C` : ''],
        ['Ошибки чтения', d.readErr != null ? String(d.readErr) : ''],
        ['Серийный', d.serial], ['Прошивка', d.firmware],
      ])}</div>`;
  }).join('') || '<div class="sub">Внутренние накопители не найдены</div>';

  const batCards = arr(p.battery).map(b => {
    const h = HW.batHealth(b);
    return `<div class="bat-row">${ring(h, colorFor(h, 80, 60))}
      <div><div class="big" style="font-size:16px">${h != null ? 'Ёмкость ' + h + '% от новой' : 'Ёмкость неизвестна'}</div>
      <div class="sub">${b.design ? `${num(b.full / 1000, 1)} из ${num(b.design / 1000, 1)} Вт·ч` : ''}${b.cycles ? ` · ${b.cycles} циклов` : ' · циклы не сообщает'}</div>
      <div class="sub">${esc([b.maker, b.chem, b.id].filter(Boolean).join(' · '))}</div></div></div>`;
  }).join('') || `<div class="sub">${HW.isLaptop(p) ? 'Батарея не обнаружена' : 'Нет батареи'}</div>`;

  const gpus = HW.gpus(p);
  const wifi = HW.wifi(p), wwan = HW.wwan(p), eth = HW.eth(p);
  const bt = arr(dv.bluetooth)[0];

  main.innerHTML = `
    <section class="hero">
      <div>
        <div class="vendor">${esc(s.vendor || s.manufacturer || '')}${chassis ? ' · ' + esc(chassis) : ''}</div>
        <h1>${esc(HW.title(p) || 'Неизвестная модель')}</h1>
        <div class="ids">
          <span>S/N <b class="copy" data-copy="${esc(s.serial)}" title="Скопировать">${esc(s.serial || '—')}</b></span>
          ${s.mtm ? `<span>Тип/SKU <b>${esc(s.mtm)}</b></span>` : ''}
          <span>BIOS <b>${esc(s.biosVersion || '—')}</b>${s.biosDate ? ` от ${esc(s.biosDate)}` : ''}</span>
          <span>Плата <b>${esc(s.boardModel || '—')}</b></span>
        </div>
      </div>
      <button class="btn primary big" data-go="keyboard">Начать проверку →</button>
    </section>

    <section class="flags">${fl.map(f => `<div class="flag ${f.level}"><span class="ic">${{ fail: '✕', warn: '!', ok: '✓', info: 'i' }[f.level]}</span>
      <div><b>${esc(f.title)}</b><span>${esc(f.text)}</span></div></div>`).join('') || '<div class="flag ok"><span class="ic">✓</span><div><b>Сюрпризов не нашлось</b><span>Ни паролей, ни блокировок, ни проблемных устройств.</span></div></div>'}
    </section>

    <section class="grid cards">
      <div class="card spec"><h3>Процессор</h3>
        <div class="big">${esc(HW.cpuShort(cpu.name) || '—')}</div>
        <div class="sub">${cpu.cores || '?'} ядер · ${cpu.threads || '?'} потоков · база ${num(cpu.baseMHz)} МГц</div>
        ${kv([['Полное имя', cpu.name], ['Кэш L2 / L3', cpu.l2KB ? `${num(cpu.l2KB / 1024, 1)} / ${num(cpu.l3KB / 1024, 1)} МБ` : '']])}
      </div>

      <div class="card spec"><h3>Память</h3>
        <div class="big">${num(mem.totalGB)} ГБ ${esc((mods[0] || {}).type || '')} ${mods[0] && mods[0].mhz ? mods[0].mhz + ' МГц' : ''}</div>
        <div class="sub">${mods.length} ${mods.length === 1 ? 'модуль' : 'модуля'}${mem.slots ? ` · слотов по BIOS: ${mem.slots}` : ''}${mem.maxGB ? ` · максимум ${mem.maxGB} ГБ` : ''}</div>
        <table class="mods">${mods.map(m => `<tr><td>${esc(m.slot || m.bank)}</td><td>${num(m.gb)} ГБ · ${esc(HW.memMaker(m.maker))}<br><span class="dim mono">${esc(m.part)}</span></td></tr>`).join('')}</table>
      </div>

      <div class="card spec"><h3>Накопители</h3>${R.isAdmin ? '' : '<div class="sub">Износ и наработка (SMART) видны только с правами администратора.</div>'}${diskCards}</div>

      <div class="card spec"><h3>Батарея</h3>${batCards}<div class="live" id="batLive"></div></div>

      <div class="card spec"><h3>Экран и видео</h3>
        <div class="big">${panel ? `${HW.diag(panel) ? String(HW.diag(panel)).replace('.', ',') + '″ · ' : ''}${panel.w ? panel.w + '×' + panel.h : ''} ${HW.resName(panel.w, panel.h)}` : 'Встроенный экран не найден'}</div>
        ${panel ? `<div class="sub">${panel.hz ? panel.hz + ' Гц · ' : ''}матрица ${esc(HW.PANEL[panel.maker] || panel.maker || '?')} <span class="mono">${esc(panel.maker)}${esc(panel.product)}</span>${panel.year ? ` · ${panel.year} г.` : ''}</div>` : ''}
        ${kv([['Сейчас', `${screen.width * devicePixelRatio | 0}×${screen.height * devicePixelRatio | 0}, масштаб ${Math.round(devicePixelRatio * 100)}%`]].concat(gpus.map((g, i) => [i ? 'Видео 2' : 'Видео', `${HW.gpuShort(g.name)}${g.noDriver ? ` · драйвер не установлен (PCI ${g.ven}:${g.dev})` : ''}${g.vramMB ? ` · ${num(g.vramMB >= 1024 ? g.vramMB / 1024 : g.vramMB, 0)} ${g.vramMB >= 1024 ? 'ГБ' : 'МБ'}` : ''}${g.driver ? ` · драйвер ${g.driver}` : ''}`])))}
      </div>

      <div class="card spec"><h3>Связь</h3>
        <div class="big">${wifi ? esc(HW.wifiShort(wifi.desc)) : 'Wi-Fi не найден'}</div>
        ${kv([['MAC Wi-Fi', wifi && wifi.mac], ['Bluetooth', bt || 'нет'], ['Модем', wwan ? wwan.desc : ''], ['Ethernet', eth ? `${eth.desc} · ${eth.mac}` : '']])}
      </div>

      <div class="card spec"><h3>Оснащение</h3>
        <div class="chips">
          ${chip('Веб-камера', arr(dv.cameras).length)}
          ${chip('ИК-камера (Hello)', arr(dv.cameras).some(c => /IR/i.test(c)))}
          ${chip('Сканер отпечатка', arr(dv.biometric).length)}
          ${chip('Смарт-карты', arr(dv.smartcard).length)}
          ${chip('Кардридер', arr(dv.cardreader).length)}
          ${chip('Сенсорный экран', arr(dv.touch).length || navigator.maxTouchPoints > 0)}
          ${chip('Тачпад (Precision)', arr(dv.touchpad).length)}
          ${chip('LTE/5G', !!wwan)}
        </div>
        ${kv([['Камеры', arr(dv.cameras).join(', ')], ['Звук', arr(dv.audio).filter(a => !/Streaming Service|Bluetooth/i.test(a)).join(', ')]])}
      </div>

      <div class="card spec"><h3>Windows</h3>
        <div class="big">${esc((os.caption || '—').replace(/^Microsoft\s+|^Майкрософт\s+/i, ''))} ${esc(os.display || '')}</div>
        <div class="sub">сборка ${esc(os.build || '')} · ${esc(os.arch || '')}${os.installed ? ' · установлена ' + esc(os.installed) : ''}</div>
        ${kv([
          ['Активация', lic.status != null ? `${HW.LIC[lic.status] || lic.status}${lic.channel ? ' · канал ' + lic.channel : ''}` : 'проверяется…'],
          ['Ключ в BIOS', lic.oa3 ? `${lic.oa3} (${(lic.oa3desc || '').replace(/^\[[\d.]+\]\s*/, '')})` : 'нет'],
          ['Пользователь', os.user], ['Имя ПК', s.computerName],
        ])}
      </div>

      <div class="card spec"><h3>Безопасность</h3>
        <div class="chips">
          ${chip(sec.firmware === 'UEFI' ? 'UEFI' : 'Legacy BIOS', sec.firmware === 'UEFI')}
          ${chip('Secure Boot', sec.secureBoot === true)}
          ${chip(sec.tpm && sec.tpm.present ? 'TPM ' + String(sec.tpm.spec || '').split(',')[0] : 'TPM', !!(sec.tpm && sec.tpm.present))}
        </div>
        ${kv([
          ['BitLocker C:', sec.bitlocker != null ? HW.BL[sec.bitlocker] || 'код ' + sec.bitlocker : ''],
          ['Пароль BIOS', sec.biosPwd ? ([sec.biosPwd.admin && 'админ', sec.biosPwd.poweron && 'включение', sec.biosPwd.hdd && 'диск'].filter(Boolean).join(', ') || 'нет') : (R.isAdmin ? 'не удалось узнать' : 'нужны права админа')],
          ['TPM', sec.tpm ? (sec.tpm.present ? `${sec.tpm.maker || ''} ${sec.tpm.spec || ''}`.trim() : 'нет') : (R.isAdmin ? '' : 'нужны права админа')],
          ['Absolute', arr(sec.absolute).length ? 'АКТИВЕН: ' + arr(sec.absolute).join(', ') : 'не найден'],
          ['Asset tag', HW.assetTag(p)],
          ['UUID', s.uuid],
        ])}
      </div>
    </section>
    ${R.errors.length ? `<p class="hint">Не всё удалось прочитать: ${esc(R.errors.join(' · '))}</p>` : ''}`;

  main.addEventListener('click', e => {
    const c = e.target.closest('[data-copy]');
    if (c) { navigator.clipboard.writeText(c.dataset.copy).then(() => toast('Серийный номер скопирован')).catch(() => {}); }
    const g = e.target.closest('[data-go]');
    if (g) go(g.dataset.go);
  });

  // живые данные батареи: заряд, ток, сколько протянет
  let alive = true;
  (async function poll() {
    while (alive) {
      try {
        const d = await api.get('/api/sensors');
        const el = $('#batLive');
        if (!el || !alive) break;
        if (d.pct != null || d.ac != null) {
          let t = `Сейчас: ${d.pct != null ? d.pct + '%' : ''} · ${d.ac ? 'от сети' : 'от батареи'}`;
          const b0 = arr(R.parts.battery)[0];
          if (d.mV) {
            const c = HW.cells(b0, d.mV, d.pct);
            const cv = c.s ? d.mV / 1000 / c.s : null;
            t += ` · ${(d.mV / 1000).toFixed(2).replace('.', ',')} В${cv ? ` (${cv.toFixed(2).replace('.', ',')} на банку)` : ''}`;
            if (cv && HW.cellZone(cv)[0] !== 'ok') t += ` ⚠ ${HW.cellZone(cv)[1]}`;
          }
          if (d.ac && d.chargeMW > 0) t += ` · заряжается ${num(d.chargeMW / 1000, 1)} Вт`;
          if (!d.ac && d.dischargeMW > 0) {
            t += ` · расход ${num(d.dischargeMW / 1000, 1)} Вт`;
            const full = (arr(R.parts.battery)[0] || {}).full;
            if (full) t += ` → с полного заряда ≈ ${num(full / d.dischargeMW, 1)} ч`;
          }
          if (d.ac) t += '  (отключите зарядку, чтобы оценить время работы)';
          el.textContent = t;
        }
      } catch (e) { /* сервер занят — попробуем позже */ }
      await sleep(2500);
    }
  })();
  return () => { alive = false; };
}

/* ------------------------------------------------------------------ итог */
const GRADES = [
  ['A', 'как новый'], ['B', 'лёгкие следы'], ['C', 'заметный износ'], ['D', 'дефекты корпуса'],
];
const DEFECTS = ['царапины на крышке', 'потёртый палмрест', 'сколы корпуса', 'трещина корпуса', 'затёртые клавиши', 'следы на экране от клавиатуры',
  'царапины на экране', 'разболтан шарнир', 'нет заглушек/ножек', 'наклейки/следы клея', 'гравировка/метка владельца', 'нет зарядки в комплекте'];
const OVERRIDES = { '': 'авто', ok: 'Годен к продаже', warn: 'Годен с замечаниями', repair: 'В ремонт', parts: 'На запчасти' };

function allChecks() {
  const auto = HW.autoChecks(R.parts, R.isAdmin);
  const manual = CHECKS.map(([key, label, step]) => {
    const r = R.results[key];
    return { key, label, step, status: r ? r.status : '', text: r ? r.text + (r.note ? ` (${r.note})` : '') : 'не проверялось' };
  });
  return { auto, manual };
}
function overall() {
  const { auto, manual } = allChecks();
  const all = auto.concat(manual);
  const fails = all.filter(i => i.status === 'fail');
  const warns = all.filter(i => i.status === 'warn');
  const g = R.cosmetic.grade;
  let v;
  const todo = manual.filter(m => !m.status).map(m => m.label.toLowerCase());
  const tail = todo.length ? ' · не проверено: ' + todo.join(', ') : '';
  if (fails.length) v = { level: 'fail', title: 'Требует ремонта', text: fails.map(i => i.label).join(', ') + tail };
  else if (warns.length || g === 'C' || g === 'D') v = { level: 'warn', title: 'Годен с замечаниями', text: warns.map(i => i.label).concat(g === 'C' || g === 'D' ? ['внешний вид'] : []).join(', ') + tail };
  else if (manual.some(m => !m.status)) v = { level: 'warn', title: 'Проверка не завершена', text: 'не проверено: ' + manual.filter(m => !m.status).map(m => m.label.toLowerCase()).join(', ') };
  else v = { level: 'ok', title: 'Годен к продаже', text: 'все проверки пройдены' };
  const o = R.verdictOverride;
  if (o) v = { level: o === 'ok' ? 'ok' : o === 'warn' ? 'warn' : 'fail', title: OVERRIDES[o], text: 'решение мастера' + (v.text ? ' · авто: ' + v.text : '') };
  return v;
}
function reportId() {
  const d = new Date(R.started);
  const p2 = n => String(n).padStart(2, '0');
  const serial = ((R.parts.system && R.parts.system.serial) || 'без-номера').replace(/[^\w-]/g, '');
  return `${serial}-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
}
function ppData() {
  const { auto, manual } = allChecks();
  return {
    parts: R.parts, auto, manual, verdict: overall(), cosmetic: R.cosmetic, settings: R.settings,
    date: new Date(), minutes: Math.max(1, Math.round((Date.now() - R.started) / 60000)),
    marks: (R.state.screen && R.state.screen.marks) || [], specs: HW.specs(R.parts), id: reportId(),
    title: HW.title(R.parts),
  };
}

function renderFinal(main) {
  main.innerHTML = `
    <header class="page-head"><div><h1>Паспорт ноутбука</h1>
      <p class="lead">Итог всех проверок. Отметьте внешний вид — и сохраните паспорт на флешку: HTML для покупателя,
      JSON с сырыми данными и строка в таблицу партии (открывается в Excel).</p></div></header>
    <div class="final-grid">
      <div class="grid">
        <div class="verdict-big" id="vBig"></div>
        <div class="card">
          <h3 style="margin-bottom:10px">Проверки</h3>
          <div class="res-list" id="resList"></div>
        </div>
        <div class="card grid">
          <h3>Внешний вид</h3>
          <div class="grades">${GRADES.map(([g, t]) => `<div class="grade" data-grade="${g}"><b>${g}</b><span>${t}</span></div>`).join('')}</div>
          <div class="defects">${DEFECTS.map(d => `<label><input type="checkbox" value="${esc(d)}">${esc(d)}</label>`).join('')}</div>
          <textarea id="cComment" placeholder="Комментарий мастера: что заменено, что почищено, что учесть покупателю"></textarea>
        </div>
        <div class="card grid">
          <h3>Подписи</h3>
          <div class="fields">
            <label>Партия<input type="text" id="sBatch"></label>
            <label>Мастер<input type="text" id="sMaster" placeholder="имя или позывной"></label>
          </div>
          <label class="fields" style="grid-template-columns:1fr"><span class="dim" style="font-size:12.5px">Подпись внизу паспорта (сайт, телефон, гарантия)</span><input type="text" id="sFooter" placeholder="например: гарантия 30 дней · ваш-магазин.ru"></label>
          <label class="dim" style="font-size:12.5px">Итог вручную
            <select id="vOverride">${Object.entries(OVERRIDES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        </div>
        <div class="row">
          <button class="btn primary big" id="bSave">💾 Сохранить паспорт</button>
          <button class="btn big" id="bPrint">🖨 Печать / PDF</button>
          <button class="btn ghost" id="bOpen">📂 Папка отчётов</button>
          <button class="btn ghost" id="bQuit">⏻ Завершить</button>
        </div>
        <div class="save-msg" id="saveMsg"></div>
      </div>
      <div><iframe class="pp-frame" id="ppFrame" title="Паспорт"></iframe></div>
    </div>`;

  const sBatch = $('#sBatch', main), sMaster = $('#sMaster', main), sFooter = $('#sFooter', main), cComment = $('#cComment', main), vOverride = $('#vOverride', main);
  sBatch.value = R.settings.batch || ''; sMaster.value = R.settings.master || ''; sFooter.value = R.settings.footer || '';
  cComment.value = R.cosmetic.comment || ''; vOverride.value = R.verdictOverride || '';
  $$('.defects input', main).forEach(i => { i.checked = R.cosmetic.defects.includes(i.value); });

  let timer = 0;
  function refresh(now) {
    const v = overall();
    $('#vBig', main).className = 'verdict-big ' + v.level;
    $('#vBig', main).innerHTML = `<span class="ic" style="font-size:30px">${{ ok: '✅', warn: '⚠️', fail: '🛠️' }[v.level]}</span><div><b>${esc(v.title)}</b><div class="muted">${esc(v.text || '')}</div></div>`;
    const { auto, manual } = allChecks();
    $('#resList', main).innerHTML = auto.concat(manual).map(i => `<div class="res" ${i.step ? `data-step="${i.step}"` : ''}>
        <span class="dot ${i.status}"></span><span class="nm">${esc(i.label)}</span><span class="tx">${esc(i.text)}</span></div>`).join('');
    $$('.grade', main).forEach(g => g.classList.toggle('on', g.dataset.grade === R.cosmetic.grade));
    clearTimeout(timer);
    timer = setTimeout(() => { $('#ppFrame', main).srcdoc = PP.build(ppData()); }, now ? 0 : 400);
  }
  function syncSettings() {
    R.settings.batch = sBatch.value.trim(); R.settings.master = sMaster.value.trim(); R.settings.footer = sFooter.value.trim();
    updateNav();
  }

  main.addEventListener('click', e => {
    const g = e.target.closest('[data-grade]');
    if (g) { R.cosmetic.grade = R.cosmetic.grade === g.dataset.grade ? '' : g.dataset.grade; refresh(); }
    const r = e.target.closest('.res[data-step]');
    if (r) go(r.dataset.step);
  });
  main.addEventListener('change', e => {
    if (e.target.matches('.defects input')) {
      R.cosmetic.defects = $$('.defects input', main).filter(i => i.checked).map(i => i.value);
      refresh();
    }
    if (e.target === vOverride) { R.verdictOverride = vOverride.value; refresh(); }
  });
  [sBatch, sMaster, sFooter].forEach(i => i.addEventListener('input', () => { syncSettings(); refresh(); }));
  cComment.addEventListener('input', () => { R.cosmetic.comment = cComment.value; refresh(); });

  $('#bPrint', main).addEventListener('click', () => {
    const f = $('#ppFrame', main);
    f.srcdoc = PP.build(ppData());
    f.onload = () => { f.onload = null; f.contentWindow.focus(); f.contentWindow.print(); };
  });
  $('#bOpen', main).addEventListener('click', () => api.get('/api/open?what=' + (R.saved ? 'last' : 'reports')));
  $('#bQuit', main).addEventListener('click', async () => {
    if (!R.saved) { $('#saveMsg', main).innerHTML = '<span class="warn">Паспорт ещё не сохранён. Сохраните его или нажмите «Завершить» ещё раз.</span>'; if (!R.quitArmed) { R.quitArmed = true; return; } }
    try { await api.get('/api/quit'); } catch (e) { /* сервер уже выключается */ }
    document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;text-align:center;color:#8ea6c4;font:16px Segoe UI"><div><div style="font-size:42px">✅</div><p>Проверка завершена. Окно можно закрыть.</p></div></div>';
    setTimeout(() => window.close(), 600);
  });
  $('#bSave', main).addEventListener('click', async () => {
    syncSettings();
    const btn = $('#bSave', main);
    btn.disabled = true;
    const msg = $('#saveMsg', main);
    msg.innerHTML = '<span class="muted">Сохраняю…</span>';
    try {
      const d = ppData();
      await api.post('/api/settings', R.settings).catch(() => {});
      const raw = { version: 1, id: d.id, savedAt: new Date().toISOString(), minutes: d.minutes, verdict: d.verdict, cosmetic: R.cosmetic,
        settings: R.settings, results: R.results, auto: d.auto, specs: d.specs, screenMarks: d.marks, isAdmin: R.isAdmin, parts: R.parts };
      const s = R.parts.system || {};
      const res = await api.post('/api/save', {
        id: d.id, batch: R.settings.batch || 'Без партии', fileBase: `${HW.title(R.parts)} ${s.serial || ''}`.trim(),
        html: PP.build(d), json: JSON.stringify(raw, null, 2), csvHeader: PP.csvHeader(), csvRow: PP.csvRow(d),
      });
      if (res.ok) {
        R.saved = res;
        msg.innerHTML = `<span class="ok">✓ Сохранено.</span> <span class="muted">Паспорт: ${esc(res.html)}<br>Таблица партии: ${esc(res.csv)}</span>`;
        toast('Паспорт сохранён');
      } else {
        msg.innerHTML = `<span class="fail">${esc(res.error || 'Не удалось сохранить')}</span>`;
      }
    } catch (e) {
      msg.innerHTML = `<span class="fail">Ошибка: ${esc(e.message)}</span>`;
    }
    btn.disabled = false;
    updateNav();
  });

  refresh(true);
}

boot();
