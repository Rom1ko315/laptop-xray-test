'use strict';
/* Ещё три теста: память (TestMem5), Wi-Fi (радио, антенны, пинг), батарея (напряжение, заряд, разряд). */

(() => {
  const q = (s, el) => el.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const head = (title, lead, actions = '') => `<header class="page-head"><div><h1>${title}</h1><p class="lead">${lead}</p></div>
    ${actions ? `<div class="head-actions">${actions}</div>` : ''}</header>`;
  const plural = (n, one, few, many) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many; };
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const hrs = h => (h >= 1 ? `${Math.floor(h)} ч ${Math.round((h % 1) * 60)} мин` : `${Math.round(h * 60)} мин`);

  /* простой график-линия на canvas: series = [{data:[[t,v]], color, min, max}] */
  function lineChart(cv, series, { tMax = 120, labels = [] } = {}) {
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const L = 46, R = 46, T = 10, B = 18, w = W - L - R, h = H - T - B;
    g.strokeStyle = '#1b2f4a'; g.lineWidth = 1; g.font = '11px Segoe UI'; g.fillStyle = '#5a7392';
    for (let i = 0; i <= 4; i++) { const y = T + h * i / 4; g.beginPath(); g.moveTo(L, y); g.lineTo(L + w, y); g.stroke(); }
    labels.forEach((lb, i) => {
      const s = series[i]; if (!s) return;
      g.fillStyle = s.color; g.textAlign = i ? 'left' : 'right';
      for (let k = 0; k <= 4; k++) g.fillText(lb(s.max - (s.max - s.min) * k / 4), i ? L + w + 6 : L - 6, T + h * k / 4 + 4);
    });
    const t0 = Math.max(0, ...series.map(s => (s.data.length ? s.data[s.data.length - 1][0] : 0))) - tMax;
    series.forEach(s => {
      const pts = s.data.filter(p => p[1] != null && p[0] >= t0);
      if (pts.length < 2) return;
      g.strokeStyle = s.color; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
      pts.forEach((p, i) => {
        const x = L + (p[0] - t0) / tMax * w, y = T + h - (clamp(p[1], s.min, s.max) - s.min) / (s.max - s.min) * h;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.stroke();
    });
  }

  /* ================================================================ ПАМЯТЬ — TestMem5 */
  const TM5 = { status: null, timer: 0, subs: new Set(), reported: false, errNotified: false };

  function tm5Verdict(run) {
    const L = (run && run.log) || {};
    const errs = HW.arr(L.errors);
    const tests = [...new Set(errs.map(e => e.test))];
    const tag = `${run.name}, ${run.cycles} ${plural(run.cycles, 'цикл', 'цикла', 'циклов')}`;
    if (errs.length) return { status: 'fail', short: `ошибки памяти (${errs.length})`, text: `TM5 (${tag}): ${errs.length} ${plural(errs.length, 'ошибка', 'ошибки', 'ошибок')}, тест ${tests.join(', ')} — память неисправна или нестабильна` };
    if (L.finished && L.clean) return { status: L.compat ? 'warn' : 'ok', short: 'без ошибок', text: `TM5 (${tag}): без ошибок за ${L.duration}${L.size ? ', ' + L.size : ''}${L.compat ? ' — без прав администратора проверена не вся память' : ''}` };
    return null;
  }

  async function tm5Refresh(ctx) {
    try { TM5.status = await ctx.api.get('/api/tm5/status'); } catch (e) { return; }
    const run = TM5.status.run;
    if (run && run.log) {
      if (HW.arr(run.log.errors).length && !TM5.errNotified) { TM5.errNotified = true; ctx.toast('⚠ TestMem5 нашёл ошибки памяти', 5000); }
      if ((run.log.finished || !run.running) && !TM5.reported) {
        TM5.reported = true;
        const r = tm5Verdict(run);
        if (r) { ctx.suggest('ram', r.status, r.text); ctx.toast('TestMem5: ' + r.short, 4000); }
      }
    }
    TM5.subs.forEach(f => f());
    clearTimeout(TM5.timer);
    if (run && run.running && !(run.log && run.log.finished)) TM5.timer = setTimeout(() => tm5Refresh(ctx), 2000);
  }

  function ramTest(main, ctx) {
    const mem = ctx.parts.memory || {};
    const mods = ctx.arr(mem.modules);
    const m0 = mods[0] || {};
    main.innerHTML = head('Память', 'TestMem5 гоняет оперативку своими тестами. По умолчанию — пресет «Default @serj», 1 цикл: обычно 2–5 минут. ' +
        'Пока он работает, можно проверять клавиатуру, экран и тачпад — результат Рентген подхватит сам.') + `
      <section class="card spec">
        <div class="big">${ctx.num(mem.totalGB)} ГБ ${ctx.esc(m0.type || '')} ${m0.mhz ? m0.mhz + ' МГц' : ''}</div>
        <div class="sub">${mods.map(m => `${ctx.esc(m.slot || m.bank)}: ${ctx.num(m.gb)} ГБ ${ctx.esc(HW.memMaker(m.maker))} <span class="mono dim">${ctx.esc(m.part)}</span>`).join(' · ')}</div>
      </section>
      <section class="card" id="tmCard" style="margin-top:14px"><span class="muted">Проверяю TestMem5…</span></section>
      <div id="ramVerdict"></div>`;
    const card = q('#tmCard', main);

    function build(s) {
      const presets = ctx.arr(s.presets);
      const def = presets.find(p => /^MT\.cfg$/i.test(p.file)) || presets[0] || {};
      card.innerHTML = `<h3>TestMem5</h3>
        <div class="row" style="margin-top:12px">
          <label class="dim" style="font-size:12.5px">Пресет
            <select id="tmPreset" style="width:auto;min-width:260px">${presets.map(p => `<option value="${ctx.esc(p.file)}" ${p.file === def.file ? 'selected' : ''}>${ctx.esc(p.name)}${p.author ? ' @' + ctx.esc(p.author) : ''}</option>`).join('')}</select></label>
          <label class="dim" style="font-size:12.5px">Циклов
            <input type="text" id="tmCycles" value="1" style="width:70px" inputmode="numeric"></label>
          <button class="btn primary" id="tmGo">▶ Запустить TestMem5</button>
          <button class="btn ghost" id="tmStop">■ Закрыть TM5</button>
        </div>
        <div id="tmStatus" style="margin-top:14px"></div>
        <pre id="tmLog" class="mono dim" style="white-space:pre-wrap;font-size:12.5px;margin:12px 0 0;max-height:220px;overflow:auto"></pre>`;
      card.dataset.built = '1';
      q('#tmGo', card).addEventListener('click', async () => {
        const preset = q('#tmPreset', card).value;
        const cycles = parseInt(q('#tmCycles', card).value, 10) || 1;
        const r = await ctx.api.get(`/api/tm5/start?preset=${encodeURIComponent(preset)}&cycles=${cycles}`);
        if (!r.ok) { q('#tmStatus', card).innerHTML = `<span class="fail">${ctx.esc(r.error)}</span>`; return; }
        TM5.reported = false; TM5.errNotified = false;
        ctx.unsuggest('ram');
        tm5Refresh(ctx);
      });
      q('#tmStop', card).addEventListener('click', async () => { await ctx.api.get('/api/tm5/stop'); setTimeout(() => tm5Refresh(ctx), 600); });
    }

    function render() {
      const s = TM5.status;
      if (!s) return;
      if (!s.available) {
        card.innerHTML = `<h3>TestMem5</h3><p class="muted">Не найден. Положите программу в папку <b>Рентген\\tm5</b>: туда TM5.exe, рядом папка bin с MT0.dll и конфигами (*.cfg).</p>`;
        return;
      }
      if (!card.dataset.built) build(s);
      const run = s.run, L = (run && run.log) || null;
      const st = q('#tmStatus', card);
      const busy = run && run.running && !(L && L.finished);
      q('#tmGo', card).disabled = !!busy;
      if (!run) st.innerHTML = '<span class="muted">Ещё не запускался.</span>';
      else {
        const errs = HW.arr(L && L.errors);
        const v = tm5Verdict(run);
        let html = '';
        if (busy) html = `<b>⏳ Идёт проверка: ${mmss(run.elapsed)}</b> <span class="muted">· ${ctx.esc(run.name)}, ${run.cycles} ${plural(run.cycles, 'цикл', 'цикла', 'циклов')}${L && L.size ? ' · ' + ctx.esc(L.size) : ''}</span>`;
        else if (v) html = `<b class="${v.status}">${v.status === 'fail' ? '✕' : '✓'} ${ctx.esc(v.text)}</b>${run.running ? '<div class="muted">Окно TestMem5 можно закрыть.</div>' : ''}`;
        else html = '<span class="warn">TestMem5 закрыт до окончания проверки — результата нет.</span>';
        if (busy && errs.length) html += `<div class="fail" style="margin-top:6px">✕ Уже ${errs.length} ${plural(errs.length, 'ошибка', 'ошибки', 'ошибок')}: ${errs.slice(-5).map(e => `тест ${e.test} на ${e.sec} с`).join(', ')}</div>`;
        if (L && L.compat) html += '<div class="warn" style="margin-top:6px">TM5 работает без прав администратора — он проверяет меньше памяти. Запустите Рентген через СТАРТ.cmd и согласитесь на запрос Windows.</div>';
        st.innerHTML = html;
      }
      q('#tmLog', card).textContent = L ? L.text : '';
      verdict.refresh();
    }

    const verdict = ctx.verdict(q('#ramVerdict', main), 'ram', {
      ok: 'Ошибок нет', warn: 'Есть сомнения', fail: 'Ошибки памяти',
      autoText: () => { const r = TM5.status && TM5.status.run && tm5Verdict(TM5.status.run); return r ? r.text : ''; },
    });
    TM5.subs.add(render);
    if (TM5.status) render();
    tm5Refresh(ctx);
    return () => { TM5.subs.delete(render); };
  }

  /* ================================================================ Wi-Fi */
  const PHY = { 4: '802.11a', 5: '802.11b', 6: '802.11g', 7: 'Wi-Fi 4 (n)', 8: 'Wi-Fi 5 (ac)', 9: '802.11ad', 10: 'Wi-Fi 6 (ax)', 11: 'Wi-Fi 7 (be)' };
  const WERR = { 5: 'нет доступа: Windows прячет сети от программ без разрешения «Расположение»', 1062: 'служба «Автонастройка WLAN» не запущена', 1168: 'адаптер не найден', 2: 'адаптер не найден', 50: 'не поддерживается' };
  const bandOf = khz => (khz >= 5925000 ? '6 ГГц' : khz >= 4900000 ? '5 ГГц' : khz >= 2400000 ? '2,4 ГГц' : '?');
  function chanOf(khz) {
    const f = khz / 1000;
    if (f >= 5955) return Math.round((f - 5950) / 5);
    if (f >= 4900) return Math.round((f - 5000) / 5);
    if (Math.round(f) === 2484) return 14;
    return Math.round((f - 2407) / 5);
  }
  const bars = rssi => { const n = rssi >= -55 ? 4 : rssi >= -67 ? 3 : rssi >= -75 ? 2 : rssi >= -85 ? 1 : 0; return `<span class="wbars">${[1, 2, 3, 4].map(i => `<i class="${i <= n ? 'on' : ''}" style="height:${i * 4 + 2}px"></i>`).join('')}</span>`; };

  function wifiTest(main, ctx) {
    const st = ctx.state.wifi || (ctx.state.wifi = { nets: null, ping: null, log: [], t0: Date.now() });
    main.innerHTML = head('Wi-Fi', 'Проверяем радио и антенны. Антенные кабели идут через петлю экрана — их часто перебивают при замене матрицы: ' +
        'тогда ноутбук видит мало сетей и все слабые. Для пинга подключитесь к любой сети.') + `
      <div class="two">
        <section class="card" id="wfLink"><span class="muted">Опрашиваю адаптер…</span></section>
        <section class="card"><h3>Сигнал вживую</h3><canvas class="chart" id="wfChart" style="height:170px;margin-top:8px"></canvas>
          <p class="hint">Открывайте и закрывайте крышку, поверните ноутбук — сигнал не должен проваливаться больше чем на 10–15 дБ.</p></section>
      </div>
      <section class="card" style="margin-top:14px">
        <div class="row"><h3 style="margin-right:auto">Сети вокруг</h3><span id="wfScanMsg" class="muted"></span><button class="btn" id="wfScan">📡 Сканировать эфир</button></div>
        <div class="chips" id="wfBands"></div>
        <div id="wfNets" class="nets"></div>
      </section>
      <section class="card" style="margin-top:14px">
        <div class="row"><h3 style="margin-right:auto">Пинг до роутера</h3><span id="wfPingRes" class="muted"></span><button class="btn" id="wfPing">Пинг × 30</button></div>
        <div class="pingbar" id="wfPingBar"></div>
      </section>
      <div id="wfVerdict"></div>`;

    let alive = true, timer = 0, last = null, scanning = false, pinging = false;
    const locBtn = '<button class="btn ghost" data-loc style="margin-top:8px">Открыть «Расположение»</button>';

    function renderLink(d) {
      const el = q('#wfLink', main);
      if (!d.ok) { el.innerHTML = `<h3>Адаптер</h3><p class="fail">${ctx.esc(d.error || 'WLAN недоступен')}</p>`; return; }
      if (d.openErr) { el.innerHTML = `<h3>Адаптер</h3><p class="fail">Wi-Fi недоступен: ${ctx.esc(WERR[d.openErr] || 'код ' + d.openErr)}</p>`; return; }
      const f = ctx.arr(d.ifaces)[0];
      if (!f) { el.innerHTML = '<h3>Адаптер</h3><p class="fail">Wi-Fi адаптер не найден: нет в системе, выключен в BIOS или без драйвера.</p>'; ctx.suggest('wifi', 'fail', 'Wi-Fi адаптер не найден'); return; }
      const radio = f.radioHw === 2 ? '<span class="fail">выключено переключателем или клавишей Fn</span>' : f.radioSw === 2 ? '<span class="warn">выключено в Windows (режим «в самолёте»?)</span>' : '<span class="ok">включено</span>';
      let body = `<div class="big" style="font-size:16px">${ctx.esc(HW.wifiShort(f.desc))}</div><dl class="kv"><dt>Радио</dt><dd>${radio}</dd>`;
      if (f.connected) {
        const ch = f.channel, rate = Math.max(f.rxKbps, f.txKbps) / 1000;
        const cur = ctx.arr(d.networks).find(n => n.bssid === f.bssid);
        body += `<dt>Сеть</dt><dd>${ctx.esc(f.ssid || '—')}</dd>
          <dt>Сигнал</dt><dd>${bars(f.rssi)} <b>${f.rssiErr ? '—' : f.rssi + ' дБм'}</b> · ${f.quality}%</dd>
          <dt>Диапазон</dt><dd>${cur ? bandOf(cur.freq) + ' · ' : ''}канал ${ch}</dd>
          <dt>Стандарт</dt><dd>${PHY[f.phy] || '—'}</dd>
          <dt>Скорость канала</dt><dd>${ctx.num(f.rxKbps / 1000)} / ${ctx.num(f.txKbps / 1000)} Мбит/с (приём / передача)</dd>
          <dt>Интернет</dt><dd>${d.internet == null ? '—' : d.internet ? '<span class="ok">есть</span>' : '<span class="warn">нет</span>'}</dd>`;
        if (rate && f.phy >= 10 && rate <= 600 && f.rssi >= -60) body += `<dt></dt><dd class="warn">Для Wi-Fi 6 при хорошем сигнале скорость низковата — возможно, работает одна антенна из двух (или роутер так настроен).</dd>`;
      } else if (f.state === 1 && f.connErr) {
        body += `<dt>Сеть</dt><dd class="warn">подключено, но Windows не даёт прочитать параметры (${ctx.esc(WERR[f.connErr] || 'код ' + f.connErr)})</dd>`;
      } else {
        body += '<dt>Сеть</dt><dd class="muted">не подключено — для пинга и скорости подключитесь к любой сети</dd>';
      }
      el.innerHTML = '<h3>Адаптер и подключение</h3>' + body + '</dl>' + (f.connErr === 5 || d.bssErr === 5 ? locBtn : '');
    }

    function renderNets() {
      const box = q('#wfNets', main), chips = q('#wfBands', main);
      const nets = st.nets;
      if (!nets) { box.innerHTML = '<p class="muted">Нажмите «Сканировать эфир».</p>'; chips.innerHTML = ''; return; }
      const uniq = [...new Map(nets.map(n => [n.bssid, n])).values()].sort((a, b) => b.rssi - a.rssi);
      const by = {}; uniq.forEach(n => { const b = bandOf(n.freq); by[b] = (by[b] || 0) + 1; });
      const best = uniq.length ? uniq[0].rssi : null;
      chips.innerHTML = `<span class="chip">точек доступа: ${uniq.length}</span>` + Object.entries(by).map(([b, c]) => `<span class="chip">${b}: ${c}</span>`).join('') +
        (best != null ? `<span class="chip ${best >= -67 ? 'yes' : ''}">лучший сигнал ${best} дБм</span>` : '');
      box.innerHTML = uniq.length ? `<table class="mods">${uniq.slice(0, 30).map(n => `<tr><td>${bars(n.rssi)} ${n.rssi} дБм</td>
          <td>${n.ssid ? ctx.esc(n.ssid) : '<span class="dim">скрытая сеть</span>'}</td><td class="dim">${bandOf(n.freq)} · к.${chanOf(n.freq)}</td><td class="dim">${PHY[n.phy] || ''}</td></tr>`).join('')}</table>`
        : '<p class="warn">Ни одной сети не видно. Если рядом точно есть Wi-Fi — проверьте антенные кабели и включение радио.</p>';
      if (uniq.length >= 3 && best >= -67) ctx.suggest('wifi', 'ok', `Видно ${uniq.length} точек доступа, лучшая ${best} дБм`);
      else if (uniq.length && best < -75) ctx.suggest('wifi', 'warn', `Слабый приём: лучшая сеть ${best} дБм — проверьте антенные кабели`);
      verdict.refresh();
    }

    function drawChart() {
      const t0 = st.t0;
      lineChart(q('#wfChart', main), [{ data: st.log.map(p => [(p.t - t0) / 1000, p.rssi]), color: '#5fe3ff', min: -95, max: -25 }],
        { tMax: 120, labels: [v => Math.round(v) + ''] });
    }

    async function poll() {
      if (!alive) return;
      try {
        const d = await ctx.api.get('/api/wifi');
        last = d;
        renderLink(d);
        const f = ctx.arr(d.ifaces)[0];
        if (f && f.connected && !f.rssiErr) { st.log.push({ t: Date.now(), rssi: f.rssi }); if (st.log.length > 400) st.log.shift(); }
        drawChart();
      } catch (e) { /* сервер занят */ }
      if (alive) timer = setTimeout(poll, 1500);
    }

    q('#wfScan', main).addEventListener('click', async () => {
      if (scanning) return;
      scanning = true;
      const msg = q('#wfScanMsg', main);
      try {
        const a = await ctx.api.get('/api/wifi?scan=1');
        msg.textContent = 'Слушаю эфир…';
        await ctx.sleep(4500);
        const d = await ctx.api.get('/api/wifi');
        if (d.bssErr) { msg.innerHTML = `<span class="warn">${ctx.esc(WERR[d.bssErr] || 'ошибка ' + d.bssErr)}</span>`; if (d.bssErr === 5) msg.innerHTML += ' ' + locBtn; }
        else { msg.textContent = 'Готово'; st.nets = ctx.arr(d.networks); renderNets(); }
        if (a.scanErr && !d.bssErr) msg.textContent = 'Свежий скан не удался, показаны последние известные сети';
      } catch (e) { msg.textContent = 'Ошибка: ' + e.message; }
      scanning = false;
    });

    q('#wfPing', main).addEventListener('click', async () => {
      if (pinging) return;
      pinging = true;
      const bar = q('#wfPingBar', main), res = q('#wfPingRes', main);
      const r = [];
      bar.innerHTML = '';
      for (let i = 0; i < 30 && alive; i++) {
        let p;
        try { p = await ctx.api.get('/api/wifi/ping'); } catch (e) { p = { ok: false, error: e.message }; }
        if (!p.ok) { res.innerHTML = `<span class="warn">${ctx.esc(p.error)}</span>`; break; }
        r.push(p.ms);
        const cls = p.ms == null ? 'lost' : p.ms < 10 ? 'g' : p.ms < 50 ? 'y' : p.ms < 150 ? 'o' : 'r';
        bar.insertAdjacentHTML('beforeend', `<i class="${cls}" title="${p.ms == null ? 'потерян' : p.ms + ' мс'}"></i>`);
        const ok = r.filter(x => x != null);
        res.textContent = `${p.gw} · средний ${ok.length ? Math.round(mean(ok)) : '—'} мс · максимум ${ok.length ? Math.max(...ok) : '—'} мс · потери ${Math.round((r.length - ok.length) / r.length * 100)}%`;
        await ctx.sleep(250);
      }
      if (r.length) {
        const ok = r.filter(x => x != null);
        st.ping = { n: r.length, avg: ok.length ? Math.round(mean(ok)) : null, max: ok.length ? Math.max(...ok) : null, loss: Math.round((r.length - ok.length) / r.length * 100) };
        verdict.refresh();
      }
      pinging = false;
    });

    main.addEventListener('click', e => { if (e.target.closest('[data-loc]')) ctx.api.get('/api/open-settings?page=location'); });

    const verdict = ctx.verdict(q('#wfVerdict', main), 'wifi', {
      ok: 'Работает', warn: 'Слабый приём', fail: 'Не работает',
      autoText: () => {
        const parts = [];
        if (st.nets) { const u = new Set(st.nets.map(n => n.bssid)).size; const best = Math.max(...st.nets.map(n => n.rssi)); parts.push(`видно ${u} точек, лучшая ${isFinite(best) ? best + ' дБм' : '—'}`); }
        const f = last && ctx.arr(last.ifaces)[0];
        if (f && f.connected) parts.push(`${PHY[f.phy] || ''} ${ctx.num(f.rxKbps / 1000)} Мбит/с, ${f.rssi} дБм`.trim());
        if (st.ping) parts.push(`пинг ${st.ping.avg ?? '—'} мс, потери ${st.ping.loss}%`);
        return parts.join('; ');
      },
      hint: () => (st.ping && st.ping.loss > 10 ? `Потери пакетов ${st.ping.loss}% — нестабильная связь` : ''),
    });
    renderNets();
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }

  /* ================================================================ БАТАРЕЯ */
  function batteryTest(main, ctx) {
    const bat = ctx.arr(ctx.parts.battery)[0] || null;
    const st = ctx.state.bat || (ctx.state.bat = { log: [], t0: Date.now() });
    main.innerHTML = head('Батарея', 'Проценты часто врут: контроллер может показывать 60%, а банки уже на пределе. Здесь видно напряжение, ток заряда и разряда. ' +
        'Шаг 1 — с зарядкой, шаг 2 — без неё. После теста подключите зарядку обратно: она нужна для теста охлаждения.') + `
      <div class="stress-top" style="grid-template-columns:repeat(5,1fr)">
        <div class="readout"><small>Заряд по контроллеру</small><b id="bPct">—</b><em>%</em></div>
        <div class="readout"><small>Напряжение</small><b id="bV">—</b><em id="bCell"></em></div>
        <div class="readout"><small id="bPwrL">Ток</small><b id="bPwr">—</b><em>Вт</em></div>
        <div class="readout"><small>Энергия сейчас</small><b id="bE">—</b><em id="bEf"></em></div>
        <div class="readout"><small>Питание</small><b id="bAc" style="font-size:17px">—</b></div>
      </div>
      <section class="card">
        <h3>Напряжение на одну банку</h3>
        <div class="gauge"><div class="gz"></div><i id="bMark"></i></div>
        <div class="gauge-scale">${[2.5, 3.0, 3.3, 3.7, 4.2, 4.45].map(v => `<span style="left:${(v - 2.5) / 1.95 * 100}%">${v.toFixed(v === 4.45 ? 2 : 1).replace('.', ',')}${v === 2.5 || v === 4.45 ? ' В' : ''}</span>`).join('')}</div>
        <div id="bSoc" class="muted" style="margin-top:6px"></div>
        <div id="bAlerts" class="flags" style="margin:10px 0 0"></div>
        <canvas class="chart" id="bChart" style="height:170px;margin-top:10px"></canvas>
        <div class="legend"><span><i style="background:#5fe3ff"></i>напряжение, В</span><span><i style="background:#9d8cff"></i>мощность, Вт (плюс — заряд, минус — расход)</span></div>
      </section>
      <div class="two" style="margin-top:14px">
        <section class="card"><h3>1. Зарядка</h3>
          <p class="muted">Подключите зарядку. 60 секунд смотрим: пошёл ли ток, растёт ли энергия и напряжение.</p>
          <div class="row"><button class="btn primary" id="bChg">▶ Проверить зарядку</button><span id="bChgMsg" class="muted"></span></div>
          <div id="bChgRes" style="margin-top:10px"></div></section>
        <section class="card"><h3>2. Работа от батареи</h3>
          <p class="muted">Отключите зарядку. 45 секунд в простое, потом 30 секунд под нагрузкой — расход, просадка напряжения, время работы.</p>
          <div class="row"><button class="btn primary" id="bDis">▶ Проверить разряд</button><span id="bDisMsg" class="muted"></span></div>
          <div id="bDisRes" style="margin-top:10px"></div></section>
      </div>
      <div id="vChg"></div><div id="vDis"></div>`;

    let alive = true, timer = 0, job = null, workers = [];
    const lastS = () => st.log[st.log.length - 1];
    const cellsFor = s => HW.cells(bat, s && s.mV, s && s.pct);

    function renderLive(s) {
      if (!s) return;
      const c = cellsFor(s);
      const V = s.mV ? s.mV / 1000 : null;
      const cellV = V && c.s ? V / c.s : null;
      q('#bPct', main).textContent = s.pct != null ? s.pct : '—';
      q('#bV', main).textContent = V ? V.toFixed(2).replace('.', ',') : '—';
      q('#bCell', main).textContent = cellV ? ` В · ${c.s}S, ${cellV.toFixed(2).replace('.', ',')} В на банку${c.est ? ' (оценка)' : ''}` : ' В';
      const chg = s.chargeMW || 0, dis = s.dischargeMW || 0;
      q('#bPwrL', main).textContent = chg > 0 ? 'Заряд' : dis > 0 ? 'Расход' : 'Ток';
      q('#bPwr', main).textContent = chg > 0 ? '+' + ctx.num(chg / 1000, 1) : dis > 0 ? '−' + ctx.num(dis / 1000, 1) : '0';
      q('#bPwr', main).className = chg > 0 ? 'ok' : dis > 0 ? 'warn' : '';
      q('#bE', main).textContent = s.remainMWh != null ? ctx.num(s.remainMWh / 1000, 1) : '—';
      q('#bEf', main).textContent = bat && bat.full ? ` из ${ctx.num(bat.full / 1000, 1)} Вт·ч` : ' Вт·ч';
      q('#bAc', main).innerHTML = s.ac ? (chg > 0 || s.charging ? '<span class="ok">сеть · заряжается</span>' : s.pct >= 97 ? '<span class="ok">сеть · заряжена</span>' : '<span class="warn">сеть · не заряжается</span>') : '<span class="muted">от батареи</span>';
      const mark = q('#bMark', main);
      if (cellV) { mark.style.left = clamp((cellV - 2.5) / (4.45 - 2.5) * 100, 0, 100) + '%'; mark.style.display = ''; } else mark.style.display = 'none';

      // процент по напряжению — только «в покое», иначе зарядный ток и нагрузка искажают
      const rest = chg < 2000 && dis < 12000;
      const socEl = q('#bSoc', main);
      if (cellV && rest) {
        const vs = HW.socFromCell(cellV, c.hv);
        const diff = s.pct != null ? Math.abs(vs - s.pct) : 0;
        socEl.innerHTML = `По напряжению ≈ <b>${vs}%</b>, контроллер показывает <b>${s.pct}%</b>` +
          (diff > 30 ? ' — <span class="warn">сильное расхождение: контроллер батареи «потерял» калибровку или банки изношены</span>' : '');
      } else socEl.textContent = cellV ? 'Оценка заряда по напряжению — когда нет зарядного тока и большой нагрузки.' : 'Напряжение не сообщается.';

      const al = [];
      if (cellV) {
        const z = HW.cellZone(cellV);
        if (z[0] !== 'ok') al.push([z[0], `${cellV.toFixed(2).replace('.', ',')} В на банку — ${z[1]}`,
          cellV < 2.5 ? 'Литиевые банки ниже 2,5 В заряжать опасно (внутри могли вырасти «мостики»). Такую батарею лучше заменить, а не оживлять.'
            : cellV < 3.0 ? 'Батарея ушла в глубокий разряд. Если контроллер её «отпустит» — зарядится, но часть ёмкости обычно теряется. Следите за нагревом.'
              : 'Почти пустая — поставьте на зарядку.']);
      }
      if (s.ac && chg === 0 && !s.charging && s.pct != null && s.pct <= 2) al.push(['fail', 'Зарядка подключена, а батарея не берёт ток', 'Похоже на защиту контроллера (БМС) после разряда «в ноль». Иногда батарея «просыпается» через 10–30 минут на зарядке; если нет — под замену.']);
      else if (s.ac && chg === 0 && !s.charging && s.pct != null && s.pct >= 40 && s.pct <= 96) al.push(['info', `Заряд стоит на ${s.pct}% и не идёт`, 'Если так и остаётся — скорее всего, включён порог заряда (Lenovo Vantage, Dell Power Manager / BIOS, HP Battery Health Manager) или контроллер не опознал блок питания.']);
      if (s.critical) al.push(['warn', 'Windows считает заряд критическим', 'Ноутбук может в любой момент уйти в гибернацию.']);
      q('#bAlerts', main).innerHTML = al.map(([lv, t, tx]) => `<div class="flag ${lv}"><span class="ic">${{ fail: '✕', warn: '!', info: 'i', ok: '✓' }[lv]}</span><div><b>${ctx.esc(t)}</b><span>${ctx.esc(tx)}</span></div></div>`).join('');

      const t0 = st.t0;
      const data = st.log.filter(x => x.mV);
      const vMin = data.length ? Math.min(...data.map(x => x.mV)) / 1000 : 10, vMax = data.length ? Math.max(...data.map(x => x.mV)) / 1000 : 13;
      lineChart(q('#bChart', main), [
        { data: data.map(x => [(x.t - t0) / 1000, x.mV / 1000]), color: '#5fe3ff', min: Math.floor(vMin - 0.3), max: Math.ceil(vMax + 0.3) },
        { data: st.log.map(x => [(x.t - t0) / 1000, ((x.chargeMW || 0) - (x.dischargeMW || 0)) / 1000]), color: '#9d8cff', min: -60, max: 60 },
      ], { tMax: 180, labels: [v => v.toFixed(1), v => Math.round(v) + ''] });
    }

    function startLoad() {
      const url = URL.createObjectURL(new Blob([T.WORKER], { type: 'text/javascript' }));
      workers = Array.from({ length: navigator.hardwareConcurrency || 4 }, () => new Worker(url));
    }
    function stopLoad() { workers.forEach(w => w.terminate()); workers = []; }

    function finishCharge(j) {
      const S = j.samples;
      const out = q('#bChgRes', main);
      q('#bChg', main).disabled = false;
      if (S.length < 5) { out.innerHTML = '<span class="warn">Слишком мало данных — повторите.</span>'; return; }
      if (S.some(x => x.ac === false)) { out.innerHTML = '<span class="warn">Зарядку отключили во время теста — повторите.</span>'; return; }
      const a = S[0], b = S[S.length - 1];
      const c = cellsFor(b);
      const chW = S.map(x => x.chargeMW || 0).filter(x => x > 0);
      const avgW = chW.length ? mean(chW) / 1000 : 0;
      const dE = (b.remainMWh || 0) - (a.remainMWh || 0);
      const dPct = (b.pct || 0) - (a.pct || 0);
      const V = b.mV / 1000, cellV = c.s ? V / c.s : null;
      const vTxt = `${V.toFixed(2).replace('.', ',')} В${cellV ? ` (${cellV.toFixed(2).replace('.', ',')} на банку)` : ''}`;
      let status, text;
      if (avgW > 0.5 || dE > 20 || dPct > 0) {
        status = 'ok';
        text = `Заряжается: ${ctx.num(avgW, 1)} Вт, +${ctx.num(Math.max(0, dE))} мВт·ч за ${Math.round(S.length)} с, ${vTxt}`;
        if (avgW > 0 && avgW < 6 && a.pct < 80) { status = 'warn'; text += ' — ток слабый: проверьте блок питания (мощность, оригинал) или батарея отходит после глубокого разряда'; }
      } else if (a.pct >= 97) {
        status = 'ok'; text = `Батарея заряжена (${a.pct}%), ток не нужен — это норма; ${vTxt}`;
      } else if (a.pct >= 40) {
        status = 'warn'; text = `Заряд стоит на ${a.pct}% и не идёт (${vTxt}) — проверьте порог заряда в фирменной утилите/BIOS и блок питания`;
      } else {
        status = 'fail'; text = `Зарядка подключена, но ток не идёт: ${a.pct}%, ${vTxt}`;
      }
      if (cellV && cellV < 3.0) text += ` · глубокий разряд`;
      out.innerHTML = `<b class="${status}">${ctx.esc(text)}</b>`;
      st.charge = { status, text };
      ctx.suggest('charging', status, text);
    }

    function finishDis(j) {
      stopLoad();
      const out = q('#bDisRes', main);
      q('#bDis', main).disabled = false;
      const S = j.samples;
      if (S.some(x => x.ac)) { out.innerHTML = '<span class="warn">Зарядку подключили во время теста — повторите.</span>'; return; }
      const idle = S.filter(x => x.phase === 'idle' && x.t - j.t0 > 8000);
      const load = S.filter(x => x.phase === 'load' && x.t - j.loadT0 > 6000);
      if (idle.length < 5 || load.length < 5) { out.innerHTML = '<span class="warn">Слишком мало данных — повторите.</span>'; return; }
      const a = S[0], b = S[S.length - 1];
      const c = cellsFor(b);
      const idleW = mean(idle.map(x => x.dischargeMW || 0)) / 1000;
      const loadW = mean(load.map(x => x.dischargeMW || 0)) / 1000;
      const idleV = mean(idle.map(x => x.mV)) / 1000;
      const loadV = Math.min(...load.map(x => x.mV)) / 1000;
      const cIdle = c.s ? idleV / c.s : null, cLoad = c.s ? loadV / c.s : null;
      const sag = cIdle && cLoad ? cIdle - cLoad : 0;
      const dI = loadW / loadV - idleW / idleV;
      const rOhm = dI > 0.3 ? (idleV - loadV) / dI : null;
      const full = bat && bat.full;
      const fmtV = v => v.toFixed(2).replace('.', ',');
      let status = 'ok', text;
      if (!idleW && !loadW) {
        status = 'warn';
        text = `Контроллер не сообщает расход; заряд за тест: ${a.pct}% → ${b.pct}%`;
      } else {
        text = `Простой ${ctx.num(idleW, 1)} Вт${full && idleW ? ` (≈ ${hrs(full / 1000 / idleW)} от полного заряда)` : ''}, нагрузка ${ctx.num(loadW, 1)} Вт${full && loadW ? ` (≈ ${hrs(full / 1000 / loadW)})` : ''}; ` +
          `напряжение ${fmtV(idleV)} → ${fmtV(loadV)} В${cLoad ? ` (${fmtV(cLoad)} на банку)` : ''}${rOhm ? `, сопротивление ≈ ${Math.round(rOhm * 1000)} мОм` : ''}`;
        if (cLoad && cLoad < 3.2 && b.pct > 20) { status = 'fail'; text = `Банки проседают под нагрузкой до ${fmtV(cLoad)} В при ${b.pct}% — батарея изношена, ноутбук может внезапно выключаться. ` + text; }
        else if (sag > 0.3) { status = 'warn'; text = `Сильная просадка под нагрузкой: −${fmtV(sag)} В на банку. ` + text; }
        if (a.pct - b.pct >= 8) { if (status === 'ok') status = 'warn'; text += `; за 75 с заряд упал на ${a.pct - b.pct}% — проценты «сыплются»`; }
      }
      out.innerHTML = `<b class="${status}">${ctx.esc(text)}</b>`;
      st.dis = { status, text };
      ctx.suggest('onbattery', status, text);
    }

    async function poll() {
      if (!alive) return;
      try {
        const d = await ctx.api.get('/api/sensors');
        if (d && d.t) {
          const s = { t: Date.now(), pct: d.pct, mV: d.mV, chargeMW: d.chargeMW, dischargeMW: d.dischargeMW, remainMWh: d.remainMWh, ac: d.ac, charging: d.charging, critical: d.critical };
          st.log.push(s); if (st.log.length > 900) st.log.shift();
          if (job) {
            s.phase = job.phase;
            job.samples.push(s);
            const el = (Date.now() - job.t0) / 1000;
            const msgEl = q(job.kind === 'charge' ? '#bChgMsg' : '#bDisMsg', main);
            if (job.kind === 'dis' && job.phase === 'idle' && el >= 45) { job.phase = 'load'; job.loadT0 = Date.now(); startLoad(); }
            msgEl.textContent = `${job.kind === 'dis' ? (job.phase === 'load' ? 'нагрузка' : 'простой') + ' · ' : ''}осталось ${Math.max(0, Math.ceil(job.dur - el))} с`;
            if (el >= job.dur) { const j = job; job = null; msgEl.textContent = ''; (j.kind === 'charge' ? finishCharge : finishDis)(j); }
          }
          renderLive(s);
        }
      } catch (e) { /* сервер занят */ }
      if (alive) timer = setTimeout(poll, 1000);
    }

    q('#bChg', main).addEventListener('click', () => {
      const s = lastS();
      const msg = q('#bChgMsg', main);
      if (!bat) { msg.textContent = 'Батарея не найдена'; return; }
      if (!s || !s.ac) { msg.innerHTML = '<span class="warn">Подключите зарядку</span>'; return; }
      if (job) return;
      job = { kind: 'charge', t0: Date.now(), dur: 60, samples: [], phase: 'charge' };
      q('#bChg', main).disabled = true; q('#bChgRes', main).innerHTML = '';
    });
    q('#bDis', main).addEventListener('click', () => {
      const s = lastS();
      const msg = q('#bDisMsg', main);
      if (!bat) { msg.textContent = 'Батарея не найдена'; return; }
      if (!s || s.ac) { msg.innerHTML = '<span class="warn">Отключите зарядку</span>'; return; }
      if (job) return;
      job = { kind: 'dis', t0: Date.now(), dur: 75, samples: [], phase: 'idle' };
      q('#bDis', main).disabled = true; q('#bDisRes', main).innerHTML = '';
    });
    if (st.charge) q('#bChgRes', main).innerHTML = `<b class="${st.charge.status}">${ctx.esc(st.charge.text)}</b>`;
    if (st.dis) q('#bDisRes', main).innerHTML = `<b class="${st.dis.status}">${ctx.esc(st.dis.text)}</b>`;

    ctx.verdict(q('#vChg', main), 'charging', { title: 'Зарядка:', ok: 'Заряжается', warn: 'Есть вопросы', fail: 'Не заряжается', next: false,
      autoText: v => (st.charge ? st.charge.text : '') });
    ctx.verdict(q('#vDis', main), 'onbattery', { title: 'От батареи:', ok: 'Держит', warn: 'Слабая', fail: 'Не держит',
      autoText: v => (st.dis ? st.dis.text : '') });
    if (!bat) q('#bAlerts', main).innerHTML = '<div class="flag fail"><span class="ic">✕</span><div><b>Батарея не обнаружена</b><span>Не подключена, отсутствует или контроллер не отвечает.</span></div></div>';
    poll();
    return () => { alive = false; clearTimeout(timer); stopLoad(); job = null; };
  }

  Object.assign(T, { ram: ramTest, wifi: wifiTest, battery: batteryTest });
})();
