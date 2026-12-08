'use strict';
/* Three more tests: memory (TestMem5), Wi-Fi (radio, antennas, ping), battery (voltage, charge, discharge). */

(() => {
  const q = (s, el) => el.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const head = (title, lead, actions = '') => `<header class="page-head"><div><h1>${title}</h1><p class="lead">${lead}</p></div>
    ${actions ? `<div class="head-actions">${actions}</div>` : ''}</header>`;
  const plural = (n, one, many) => (n === 1 ? one : many);
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const hrs = h => (h >= 1 ? `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min` : `${Math.round(h * 60)} min`);

  /* simple line chart on canvas: series = [{data:[[t,v]], color, min, max}] */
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

  /* ================================================================ MEMORY — TestMem5 */
  const TM5 = { status: null, timer: 0, subs: new Set(), reported: false, errNotified: false };

  function tm5Verdict(run) {
    const L = (run && run.log) || {};
    const errs = HW.arr(L.errors);
    const tests = [...new Set(errs.map(e => e.test))];
    const tag = `${run.name}, ${run.cycles} ${plural(run.cycles, 'cycle', 'cycles')}`;
    if (errs.length) return { status: 'fail', short: `memory errors (${errs.length})`, text: `TM5 (${tag}): ${errs.length} ${plural(errs.length, 'error', 'errors')}, test ${tests.join(', ')} — the memory is faulty or unstable` };
    if (L.finished && L.clean) return { status: L.compat ? 'warn' : 'ok', short: 'no errors', text: `TM5 (${tag}): no errors in ${L.duration}${L.size ? ', ' + L.size : ''}${L.compat ? ' — without admin rights not all memory is tested' : ''}` };
    return null;
  }

  async function tm5Refresh(ctx) {
    try { TM5.status = await ctx.api.get('/api/tm5/status'); } catch (e) { return; }
    const run = TM5.status.run;
    if (run && run.log) {
      if (HW.arr(run.log.errors).length && !TM5.errNotified) { TM5.errNotified = true; ctx.toast('⚠ TestMem5 found memory errors', 5000); }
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
    main.innerHTML = head('Memory', 'TestMem5 hammers the RAM with its own tests. By default a 1-cycle run, typically 2–5 minutes. ' +
        'While it runs you can check the keyboard, screen and touchpad — the result is picked up automatically.') + `
      <section class="card spec">
        <div class="big">${ctx.num(mem.totalGB)} GB ${ctx.esc(m0.type || '')} ${m0.mhz ? m0.mhz + ' MHz' : ''}</div>
        <div class="sub">${mods.map(m => `${ctx.esc(m.slot || m.bank)}: ${ctx.num(m.gb)} GB ${ctx.esc(HW.memMaker(m.maker))} <span class="mono dim">${ctx.esc(m.part)}</span>`).join(' · ')}</div>
      </section>
      <section class="card" id="tmCard" style="margin-top:14px"><span class="muted">Checking TestMem5…</span></section>
      <div id="ramVerdict"></div>`;
    const card = q('#tmCard', main);

    function build(s) {
      const presets = ctx.arr(s.presets);
      const def = presets.find(p => /^MT\.cfg$/i.test(p.file)) || presets[0] || {};
      card.innerHTML = `<h3>TestMem5</h3>
        <div class="row" style="margin-top:12px">
          <label class="dim" style="font-size:12.5px">Preset
            <select id="tmPreset" style="width:auto;min-width:260px">${presets.map(p => `<option value="${ctx.esc(p.file)}" ${p.file === def.file ? 'selected' : ''}>${ctx.esc(p.name)}${p.author ? ' @' + ctx.esc(p.author) : ''}</option>`).join('')}</select></label>
          <label class="dim" style="font-size:12.5px">Cycles
            <input type="text" id="tmCycles" value="1" style="width:70px" inputmode="numeric"></label>
          <button class="btn primary" id="tmGo">▶ Start TestMem5</button>
          <button class="btn ghost" id="tmStop">■ Close TM5</button>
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
        card.innerHTML = `<h3>TestMem5</h3><p class="muted">Not found. TestMem5 is not bundled with this tool (it has no redistribution license). Download it (e.g. <b>github.com/CoolCmd/TestMem5</b>), then put <b>TM5.exe</b> into the <b>tm5</b> folder and <b>MT0.dll</b> plus the preset files (<b>*.cfg</b>) into <b>tm5\\bin</b>. See the README for details.</p>`;
        return;
      }
      if (!card.dataset.built) build(s);
      const run = s.run, L = (run && run.log) || null;
      const st = q('#tmStatus', card);
      const busy = run && run.running && !(L && L.finished);
      q('#tmGo', card).disabled = !!busy;
      if (!run) st.innerHTML = '<span class="muted">Not started yet.</span>';
      else {
        const errs = HW.arr(L && L.errors);
        const v = tm5Verdict(run);
        let html = '';
        if (busy) html = `<b>⏳ Testing: ${mmss(run.elapsed)}</b> <span class="muted">· ${ctx.esc(run.name)}, ${run.cycles} ${plural(run.cycles, 'cycle', 'cycles')}${L && L.size ? ' · ' + ctx.esc(L.size) : ''}</span>`;
        else if (v) html = `<b class="${v.status}">${v.status === 'fail' ? '✕' : '✓'} ${ctx.esc(v.text)}</b>${run.running ? '<div class="muted">You can close the TestMem5 window.</div>' : ''}`;
        else html = '<span class="warn">TestMem5 was closed before the run finished — no result.</span>';
        if (busy && errs.length) html += `<div class="fail" style="margin-top:6px">✕ Already ${errs.length} ${plural(errs.length, 'error', 'errors')}: ${errs.slice(-5).map(e => `test ${e.test} at ${e.sec} s`).join(', ')}</div>`;
        if (L && L.compat) html += '<div class="warn" style="margin-top:6px">TM5 is running without admin rights — it tests less memory. Launch via START.cmd and accept the Windows prompt.</div>';
        st.innerHTML = html;
      }
      q('#tmLog', card).textContent = L ? L.text : '';
      verdict.refresh();
    }

    const verdict = ctx.verdict(q('#ramVerdict', main), 'ram', {
      ok: 'No errors', warn: 'Some doubt', fail: 'Memory errors',
      autoText: () => { const r = TM5.status && TM5.status.run && tm5Verdict(TM5.status.run); return r ? r.text : ''; },
    });
    TM5.subs.add(render);
    if (TM5.status) render();
    tm5Refresh(ctx);
    return () => { TM5.subs.delete(render); };
  }

  /* ================================================================ Wi-Fi */
  const PHY = { 4: '802.11a', 5: '802.11b', 6: '802.11g', 7: 'Wi-Fi 4 (n)', 8: 'Wi-Fi 5 (ac)', 9: '802.11ad', 10: 'Wi-Fi 6 (ax)', 11: 'Wi-Fi 7 (be)' };
  const WERR = { 5: 'access denied: Windows hides networks from apps without the Location permission', 1062: 'the WLAN AutoConfig service is not running', 1168: 'adapter not found', 2: 'adapter not found', 50: 'not supported' };
  const bandOf = khz => (khz >= 5925000 ? '6 GHz' : khz >= 4900000 ? '5 GHz' : khz >= 2400000 ? '2.4 GHz' : '?');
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
    main.innerHTML = head('Wi-Fi', 'Checking the radio and the antennas. The antenna cables run through the display hinge and are often pinched when a panel is replaced: ' +
        'then the laptop sees few networks and all of them weak. For the ping, connect to any network.') + `
      <div class="two">
        <section class="card" id="wfLink"><span class="muted">Querying the adapter…</span></section>
        <section class="card"><h3>Live signal</h3><canvas class="chart" id="wfChart" style="height:170px;margin-top:8px"></canvas>
          <p class="hint">Open and close the lid, turn the laptop — the signal should not drop by more than 10–15 dB.</p></section>
      </div>
      <section class="card" style="margin-top:14px">
        <div class="row"><h3 style="margin-right:auto">Networks around you</h3><span id="wfScanMsg" class="muted"></span><button class="btn" id="wfScan">📡 Scan the air</button></div>
        <div class="chips" id="wfBands"></div>
        <div id="wfNets" class="nets"></div>
      </section>
      <section class="card" style="margin-top:14px">
        <div class="row"><h3 style="margin-right:auto">Ping the router</h3><span id="wfPingRes" class="muted"></span><button class="btn" id="wfPing">Ping × 30</button></div>
        <div class="pingbar" id="wfPingBar"></div>
      </section>
      <div id="wfVerdict"></div>`;

    let alive = true, timer = 0, last = null, scanning = false, pinging = false;
    const locBtn = '<button class="btn ghost" data-loc style="margin-top:8px">Open "Location" settings</button>';

    function renderLink(d) {
      const el = q('#wfLink', main);
      if (!d.ok) { el.innerHTML = `<h3>Adapter</h3><p class="fail">${ctx.esc(d.error || 'WLAN unavailable')}</p>`; return; }
      if (d.openErr) { el.innerHTML = `<h3>Adapter</h3><p class="fail">Wi-Fi unavailable: ${ctx.esc(WERR[d.openErr] || 'code ' + d.openErr)}</p>`; return; }
      const f = ctx.arr(d.ifaces)[0];
      if (!f) { el.innerHTML = '<h3>Adapter</h3><p class="fail">No Wi-Fi adapter found: absent from the system, disabled in BIOS, or no driver.</p>'; ctx.suggest('wifi', 'fail', 'No Wi-Fi adapter found'); return; }
      const radio = f.radioHw === 2 ? '<span class="fail">off via the switch or an Fn key</span>' : f.radioSw === 2 ? '<span class="warn">off in Windows (airplane mode?)</span>' : '<span class="ok">on</span>';
      let body = `<div class="big" style="font-size:16px">${ctx.esc(HW.wifiShort(f.desc))}</div><dl class="kv"><dt>Radio</dt><dd>${radio}</dd>`;
      if (f.connected) {
        const ch = f.channel, rate = Math.max(f.rxKbps, f.txKbps) / 1000;
        const cur = ctx.arr(d.networks).find(n => n.bssid === f.bssid);
        body += `<dt>Network</dt><dd>${ctx.esc(f.ssid || '—')}</dd>
          <dt>Signal</dt><dd>${bars(f.rssi)} <b>${f.rssiErr ? '—' : f.rssi + ' dBm'}</b> · ${f.quality}%</dd>
          <dt>Band</dt><dd>${cur ? bandOf(cur.freq) + ' · ' : ''}channel ${ch}</dd>
          <dt>Standard</dt><dd>${PHY[f.phy] || '—'}</dd>
          <dt>Link rate</dt><dd>${ctx.num(f.rxKbps / 1000)} / ${ctx.num(f.txKbps / 1000)} Mbps (rx / tx)</dd>
          <dt>Internet</dt><dd>${d.internet == null ? '—' : d.internet ? '<span class="ok">yes</span>' : '<span class="warn">no</span>'}</dd>`;
        if (rate && f.phy >= 10 && rate <= 600 && f.rssi >= -60) body += `<dt></dt><dd class="warn">For Wi-Fi 6 at a good signal the rate is low — possibly only one of two antennas is working (or the router is configured that way).</dd>`;
      } else if (f.state === 1 && f.connErr) {
        body += `<dt>Network</dt><dd class="warn">connected, but Windows won't let the details be read (${ctx.esc(WERR[f.connErr] || 'code ' + f.connErr)})</dd>`;
      } else {
        body += '<dt>Network</dt><dd class="muted">not connected — for ping and rate, connect to any network</dd>';
      }
      el.innerHTML = '<h3>Adapter and connection</h3>' + body + '</dl>' + (f.connErr === 5 || d.bssErr === 5 ? locBtn : '');
    }

    function renderNets() {
      const box = q('#wfNets', main), chips = q('#wfBands', main);
      const nets = st.nets;
      if (!nets) { box.innerHTML = '<p class="muted">Click "Scan the air".</p>'; chips.innerHTML = ''; return; }
      const uniq = [...new Map(nets.map(n => [n.bssid, n])).values()].sort((a, b) => b.rssi - a.rssi);
      const by = {}; uniq.forEach(n => { const b = bandOf(n.freq); by[b] = (by[b] || 0) + 1; });
      const best = uniq.length ? uniq[0].rssi : null;
      chips.innerHTML = `<span class="chip">access points: ${uniq.length}</span>` + Object.entries(by).map(([b, c]) => `<span class="chip">${b}: ${c}</span>`).join('') +
        (best != null ? `<span class="chip ${best >= -67 ? 'yes' : ''}">best signal ${best} dBm</span>` : '');
      box.innerHTML = uniq.length ? `<table class="mods">${uniq.slice(0, 30).map(n => `<tr><td>${bars(n.rssi)} ${n.rssi} dBm</td>
          <td>${n.ssid ? ctx.esc(n.ssid) : '<span class="dim">hidden network</span>'}</td><td class="dim">${bandOf(n.freq)} · ch.${chanOf(n.freq)}</td><td class="dim">${PHY[n.phy] || ''}</td></tr>`).join('')}</table>`
        : '<p class="warn">No networks visible at all. If there is definitely Wi-Fi nearby — check the antenna cables and that the radio is on.</p>';
      if (uniq.length >= 3 && best >= -67) ctx.suggest('wifi', 'ok', `${uniq.length} access points visible, best ${best} dBm`);
      else if (uniq.length && best < -75) ctx.suggest('wifi', 'warn', `Weak reception: best network ${best} dBm — check the antenna cables`);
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
      } catch (e) { /* server busy */ }
      if (alive) timer = setTimeout(poll, 1500);
    }

    q('#wfScan', main).addEventListener('click', async () => {
      if (scanning) return;
      scanning = true;
      const msg = q('#wfScanMsg', main);
      try {
        const a = await ctx.api.get('/api/wifi?scan=1');
        msg.textContent = 'Listening to the air…';
        await ctx.sleep(4500);
        const d = await ctx.api.get('/api/wifi');
        if (d.bssErr) { msg.innerHTML = `<span class="warn">${ctx.esc(WERR[d.bssErr] || 'error ' + d.bssErr)}</span>`; if (d.bssErr === 5) msg.innerHTML += ' ' + locBtn; }
        else { msg.textContent = 'Done'; st.nets = ctx.arr(d.networks); renderNets(); }
        if (a.scanErr && !d.bssErr) msg.textContent = 'Fresh scan failed, showing the last known networks';
      } catch (e) { msg.textContent = 'Error: ' + e.message; }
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
        bar.insertAdjacentHTML('beforeend', `<i class="${cls}" title="${p.ms == null ? 'lost' : p.ms + ' ms'}"></i>`);
        const ok = r.filter(x => x != null);
        res.textContent = `${p.gw} · avg ${ok.length ? Math.round(mean(ok)) : '—'} ms · max ${ok.length ? Math.max(...ok) : '—'} ms · loss ${Math.round((r.length - ok.length) / r.length * 100)}%`;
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
      ok: 'Works', warn: 'Weak reception', fail: 'Does not work',
      autoText: () => {
        const parts = [];
        if (st.nets) { const u = new Set(st.nets.map(n => n.bssid)).size; const best = Math.max(...st.nets.map(n => n.rssi)); parts.push(`${u} access points visible, best ${isFinite(best) ? best + ' dBm' : '—'}`); }
        const f = last && ctx.arr(last.ifaces)[0];
        if (f && f.connected) parts.push(`${PHY[f.phy] || ''} ${ctx.num(f.rxKbps / 1000)} Mbps, ${f.rssi} dBm`.trim());
        if (st.ping) parts.push(`ping ${st.ping.avg ?? '—'} ms, loss ${st.ping.loss}%`);
        return parts.join('; ');
      },
      hint: () => (st.ping && st.ping.loss > 10 ? `Packet loss ${st.ping.loss}% — unstable link` : ''),
    });
    renderNets();
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }

  /* ================================================================ BATTERY */
  function batteryTest(main, ctx) {
    const bat = ctx.arr(ctx.parts.battery)[0] || null;
    const st = ctx.state.bat || (ctx.state.bat = { log: [], t0: Date.now() });
    main.innerHTML = head('Battery', 'The percentage often lies: the controller may show 60% while the cells are already on the edge. Here you can see the voltage, charge current and discharge. ' +
        'Step 1 — with the charger, step 2 — without it. After the test plug the charger back in: it is needed for the cooling test.') + `
      <div class="stress-top" style="grid-template-columns:repeat(5,1fr)">
        <div class="readout"><small>Charge (controller)</small><b id="bPct">—</b><em>%</em></div>
        <div class="readout"><small>Voltage</small><b id="bV">—</b><em id="bCell"></em></div>
        <div class="readout"><small id="bPwrL">Current</small><b id="bPwr">—</b><em>W</em></div>
        <div class="readout"><small>Energy now</small><b id="bE">—</b><em id="bEf"></em></div>
        <div class="readout"><small>Power</small><b id="bAc" style="font-size:17px">—</b></div>
      </div>
      <section class="card">
        <h3>Voltage per cell</h3>
        <div class="gauge"><div class="gz"></div><i id="bMark"></i></div>
        <div class="gauge-scale">${[2.5, 3.0, 3.3, 3.7, 4.2, 4.45].map(v => `<span style="left:${(v - 2.5) / 1.95 * 100}%">${v.toFixed(v === 4.45 ? 2 : 1)}${v === 2.5 || v === 4.45 ? ' V' : ''}</span>`).join('')}</div>
        <div id="bSoc" class="muted" style="margin-top:6px"></div>
        <div id="bAlerts" class="flags" style="margin:10px 0 0"></div>
        <canvas class="chart" id="bChart" style="height:170px;margin-top:10px"></canvas>
        <div class="legend"><span><i style="background:#5fe3ff"></i>voltage, V</span><span><i style="background:#9d8cff"></i>power, W (plus — charge, minus — draw)</span></div>
      </section>
      <div class="two" style="margin-top:14px">
        <section class="card"><h3>1. Charging</h3>
          <p class="muted">Plug in the charger. For 60 seconds we watch: does current flow, do energy and voltage rise.</p>
          <div class="row"><button class="btn primary" id="bChg">▶ Test charging</button><span id="bChgMsg" class="muted"></span></div>
          <div id="bChgRes" style="margin-top:10px"></div></section>
        <section class="card"><h3>2. On battery</h3>
          <p class="muted">Unplug the charger. 45 seconds idle, then 30 seconds under load — draw, voltage sag, runtime.</p>
          <div class="row"><button class="btn primary" id="bDis">▶ Test discharge</button><span id="bDisMsg" class="muted"></span></div>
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
      q('#bV', main).textContent = V ? V.toFixed(2) : '—';
      q('#bCell', main).textContent = cellV ? ` V · ${c.s}S, ${cellV.toFixed(2)} V per cell${c.est ? ' (estimate)' : ''}` : ' V';
      const chg = s.chargeMW || 0, dis = s.dischargeMW || 0;
      q('#bPwrL', main).textContent = chg > 0 ? 'Charge' : dis > 0 ? 'Draw' : 'Current';
      q('#bPwr', main).textContent = chg > 0 ? '+' + ctx.num(chg / 1000, 1) : dis > 0 ? '−' + ctx.num(dis / 1000, 1) : '0';
      q('#bPwr', main).className = chg > 0 ? 'ok' : dis > 0 ? 'warn' : '';
      q('#bE', main).textContent = s.remainMWh != null ? ctx.num(s.remainMWh / 1000, 1) : '—';
      q('#bEf', main).textContent = bat && bat.full ? ` of ${ctx.num(bat.full / 1000, 1)} Wh` : ' Wh';
      q('#bAc', main).innerHTML = s.ac ? (chg > 0 || s.charging ? '<span class="ok">AC · charging</span>' : s.pct >= 97 ? '<span class="ok">AC · charged</span>' : '<span class="warn">AC · not charging</span>') : '<span class="muted">on battery</span>';
      const mark = q('#bMark', main);
      if (cellV) { mark.style.left = clamp((cellV - 2.5) / (4.45 - 2.5) * 100, 0, 100) + '%'; mark.style.display = ''; } else mark.style.display = 'none';

      // state of charge by voltage — only "at rest", otherwise charge current and load skew it
      const rest = chg < 2000 && dis < 12000;
      const socEl = q('#bSoc', main);
      if (cellV && rest) {
        const vs = HW.socFromCell(cellV, c.hv);
        const diff = s.pct != null ? Math.abs(vs - s.pct) : 0;
        socEl.innerHTML = `By voltage ≈ <b>${vs}%</b>, the controller shows <b>${s.pct}%</b>` +
          (diff > 30 ? ' — <span class="warn">large mismatch: the battery controller has "lost" its calibration, or the cells are worn</span>' : '');
      } else socEl.textContent = cellV ? 'Charge estimate by voltage — when there is no charge current and no heavy load.' : 'Voltage not reported.';

      const al = [];
      if (cellV) {
        const z = HW.cellZone(cellV);
        if (z[0] !== 'ok') al.push([z[0], `${cellV.toFixed(2)} V per cell — ${z[1]}`,
          cellV < 2.5 ? 'Charging lithium cells below 2.5 V is dangerous (internal "bridges" may have grown). Such a battery is better replaced than revived.'
            : cellV < 3.0 ? 'The battery has gone into deep discharge. If the controller "lets it go" it will charge, but some capacity is usually lost. Watch the temperature.'
              : 'Almost empty — put it on the charger.']);
      }
      if (s.ac && chg === 0 && !s.charging && s.pct != null && s.pct <= 2) al.push(['fail', 'Charger connected, but the battery takes no current', 'Looks like the controller (BMS) protection kicked in after a drain to zero. Sometimes the battery "wakes up" after 10–30 minutes on the charger; if not — replace it.']);
      else if (s.ac && chg === 0 && !s.charging && s.pct != null && s.pct >= 40 && s.pct <= 96) al.push(['info', `Charge stuck at ${s.pct}% and not moving`, 'If it stays like this — most likely a charge threshold is on (Lenovo Vantage, Dell Power Manager / BIOS, HP Battery Health Manager) or the controller did not recognize the power adapter.']);
      if (s.critical) al.push(['warn', 'Windows considers the charge critical', 'The laptop may hibernate at any moment.']);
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
      if (S.length < 5) { out.innerHTML = '<span class="warn">Too little data — try again.</span>'; return; }
      if (S.some(x => x.ac === false)) { out.innerHTML = '<span class="warn">The charger was unplugged during the test — try again.</span>'; return; }
      const a = S[0], b = S[S.length - 1];
      const c = cellsFor(b);
      const chW = S.map(x => x.chargeMW || 0).filter(x => x > 0);
      const avgW = chW.length ? mean(chW) / 1000 : 0;
      const dE = (b.remainMWh || 0) - (a.remainMWh || 0);
      const dPct = (b.pct || 0) - (a.pct || 0);
      const V = b.mV / 1000, cellV = c.s ? V / c.s : null;
      const vTxt = `${V.toFixed(2)} V${cellV ? ` (${cellV.toFixed(2)} per cell)` : ''}`;
      let status, text;
      if (avgW > 0.5 || dE > 20 || dPct > 0) {
        status = 'ok';
        text = `Charging: ${ctx.num(avgW, 1)} W, +${ctx.num(Math.max(0, dE))} mWh in ${Math.round(S.length)} s, ${vTxt}`;
        if (avgW > 0 && avgW < 6 && a.pct < 80) { status = 'warn'; text += ' — current is weak: check the power adapter (wattage, genuine) or the battery is recovering after a deep discharge'; }
      } else if (a.pct >= 97) {
        status = 'ok'; text = `Battery is charged (${a.pct}%), no current needed — this is normal; ${vTxt}`;
      } else if (a.pct >= 40) {
        status = 'warn'; text = `Charge stuck at ${a.pct}% and not moving (${vTxt}) — check the charge threshold in the vendor utility/BIOS and the power adapter`;
      } else {
        status = 'fail'; text = `Charger connected, but no current flows: ${a.pct}%, ${vTxt}`;
      }
      if (cellV && cellV < 3.0) text += ` · deep discharge`;
      out.innerHTML = `<b class="${status}">${ctx.esc(text)}</b>`;
      st.charge = { status, text };
      ctx.suggest('charging', status, text);
    }

    function finishDis(j) {
      stopLoad();
      const out = q('#bDisRes', main);
      q('#bDis', main).disabled = false;
      const S = j.samples;
      if (S.some(x => x.ac)) { out.innerHTML = '<span class="warn">The charger was plugged in during the test — try again.</span>'; return; }
      const idle = S.filter(x => x.phase === 'idle' && x.t - j.t0 > 8000);
      const load = S.filter(x => x.phase === 'load' && x.t - j.loadT0 > 6000);
      if (idle.length < 5 || load.length < 5) { out.innerHTML = '<span class="warn">Too little data — try again.</span>'; return; }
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
      const fmtV = v => v.toFixed(2);
      let status = 'ok', text;
      if (!idleW && !loadW) {
        status = 'warn';
        text = `The controller does not report draw; charge over the test: ${a.pct}% → ${b.pct}%`;
      } else {
        text = `Idle ${ctx.num(idleW, 1)} W${full && idleW ? ` (≈ ${hrs(full / 1000 / idleW)} from full charge)` : ''}, load ${ctx.num(loadW, 1)} W${full && loadW ? ` (≈ ${hrs(full / 1000 / loadW)})` : ''}; ` +
          `voltage ${fmtV(idleV)} → ${fmtV(loadV)} V${cLoad ? ` (${fmtV(cLoad)} per cell)` : ''}${rOhm ? `, resistance ≈ ${Math.round(rOhm * 1000)} mΩ` : ''}`;
        if (cLoad && cLoad < 3.2 && b.pct > 20) { status = 'fail'; text = `Cells sag under load to ${fmtV(cLoad)} V at ${b.pct}% — the battery is worn, the laptop may shut off unexpectedly. ` + text; }
        else if (sag > 0.3) { status = 'warn'; text = `Heavy sag under load: −${fmtV(sag)} V per cell. ` + text; }
        if (a.pct - b.pct >= 8) { if (status === 'ok') status = 'warn'; text += `; in 75 s the charge dropped by ${a.pct - b.pct}% — the percentage is "crumbling"`; }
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
            msgEl.textContent = `${job.kind === 'dis' ? (job.phase === 'load' ? 'load' : 'idle') + ' · ' : ''}${Math.max(0, Math.ceil(job.dur - el))} s left`;
            if (el >= job.dur) { const j = job; job = null; msgEl.textContent = ''; (j.kind === 'charge' ? finishCharge : finishDis)(j); }
          }
          renderLive(s);
        }
      } catch (e) { /* server busy */ }
      if (alive) timer = setTimeout(poll, 1000);
    }

    q('#bChg', main).addEventListener('click', () => {
      const s = lastS();
      const msg = q('#bChgMsg', main);
      if (!bat) { msg.textContent = 'No battery found'; return; }
      if (!s || !s.ac) { msg.innerHTML = '<span class="warn">Plug in the charger</span>'; return; }
      if (job) return;
      job = { kind: 'charge', t0: Date.now(), dur: 60, samples: [], phase: 'charge' };
      q('#bChg', main).disabled = true; q('#bChgRes', main).innerHTML = '';
    });
    q('#bDis', main).addEventListener('click', () => {
      const s = lastS();
      const msg = q('#bDisMsg', main);
      if (!bat) { msg.textContent = 'No battery found'; return; }
      if (!s || s.ac) { msg.innerHTML = '<span class="warn">Unplug the charger</span>'; return; }
      if (job) return;
      job = { kind: 'dis', t0: Date.now(), dur: 75, samples: [], phase: 'idle' };
      q('#bDis', main).disabled = true; q('#bDisRes', main).innerHTML = '';
    });
    if (st.charge) q('#bChgRes', main).innerHTML = `<b class="${st.charge.status}">${ctx.esc(st.charge.text)}</b>`;
    if (st.dis) q('#bDisRes', main).innerHTML = `<b class="${st.dis.status}">${ctx.esc(st.dis.text)}</b>`;

    ctx.verdict(q('#vChg', main), 'charging', { title: 'Charging:', ok: 'Charges', warn: 'Questionable', fail: 'Does not charge', next: false,
      autoText: v => (st.charge ? st.charge.text : '') });
    ctx.verdict(q('#vDis', main), 'onbattery', { title: 'On battery:', ok: 'Holds', warn: 'Weak', fail: 'Does not hold',
      autoText: v => (st.dis ? st.dis.text : '') });
    if (!bat) q('#bAlerts', main).innerHTML = '<div class="flag fail"><span class="ic">✕</span><div><b>No battery detected</b><span>Not connected, missing, or the controller is not responding.</span></div></div>';
    poll();
    return () => { alive = false; clearTimeout(timer); stopLoad(); job = null; };
  }

  Object.assign(T, { ram: ramTest, wifi: wifiTest, battery: batteryTest });
})();
