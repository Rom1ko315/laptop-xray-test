'use strict';
/* Interactive tests: screen, touchpad, sound, camera, USB, cooling.
   Each test renders its own page and returns a cleanup function (stop the camera, workers, etc.). */

const T = (() => {
  const q = (s, el) => el.querySelector(s);
  const qa = (s, el) => [...el.querySelectorAll(s)];
  const head = (title, lead, actions = '') => `<header class="page-head"><div><h1>${title}</h1><p class="lead">${lead}</p></div>
    ${actions ? `<div class="head-actions">${actions}</div>` : ''}</header>`;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ================================================================ SCREEN */
  const PATTERNS = [
    { name: 'White', bg: '#ffffff', tip: 'dark dots — dead pixels, yellow patches — pressure marks' },
    { name: 'Black', bg: '#000000', tip: 'glowing dots — stuck-on pixels, bright edges — backlight bleed' },
    { name: 'Red', bg: '#ff0000', tip: 'dots of another color — stuck subpixels' },
    { name: 'Green', bg: '#00ff00', tip: 'dots of another color — stuck subpixels' },
    { name: 'Blue', bg: '#0000ff', tip: 'dots of another color — stuck subpixels' },
    { name: 'Gray 50%', bg: '#808080', tip: 'patches, "dirty screen", unevenness' },
    { name: 'Dark gray', bg: '#1c1c1c', tip: 'uneven backlight, patches at the edges' },
    { name: 'Gradient', bg: 'linear-gradient(90deg,#000,#fff)', tip: 'steps and banding — poor color reproduction' },
    { name: 'Rainbow', bg: 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)', tip: 'color dropouts, vertical bands' },
    { name: '1-pixel checker', canvas: 'checker', bg: 'repeating-conic-gradient(#000 0 25%,#fff 0 50%) 0 0/6px 6px', tip: 'flicker, shimmer, "crawling" image' },
    { name: 'Grid', canvas: 'grid', bg: '#000', tip: 'lines across the screen, row shifts' },
  ];

  function screenTest(main, ctx) {
    const st = ctx.state.screen || (ctx.state.screen = { marks: [], seen: 0 });
    main.innerHTML = head('Screen', 'The screen fills with different colors at full size. Look for dots, patches and backlight bleed. ' +
        'Found a defect — click it with the <b>right mouse button</b>: the spot is marked and goes into the report.') + `
      <section class="card">
        <div class="row"><button class="btn primary big" id="scStart">▶ Start screen test</button>
          <span class="muted">click, space or → — next color · ← — back · right-click — mark · Esc — exit</span></div>
        <div class="patterns">${PATTERNS.map(p => `<span style="background:${p.bg}" title="${ctx.esc(p.name)}"></span>`).join('')}</div>
        <h3 style="margin-top:20px;margin-bottom:10px">Marked defects</h3>
        <div class="row" style="align-items:flex-start;gap:20px"><div class="screen-map" id="scMap"></div><div id="scMarks" class="muted"></div></div>
      </section>
      <div id="scVerdict"></div>`;

    let active = null;

    function renderMarks() {
      q('#scMap', main).innerHTML = st.marks.map(m => `<i style="left:${m.x * 100}%;top:${m.y * 100}%"></i>`).join('');
      q('#scMarks', main).innerHTML = st.marks.length
        ? `Marked: <b style="color:var(--fail)">${st.marks.length}</b><br><button class="btn ghost" id="scClear" style="margin-top:8px">Clear marks</button>`
        : (st.seen ? 'No defects marked.' : 'Test not run yet.');
      const c = q('#scClear', main);
      if (c) c.onclick = () => { st.marks = []; renderMarks(); verdict.refresh(); };
    }

    function drawCanvas(cv, kind) {
      const dpr = window.devicePixelRatio || 1;
      const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
      cv.width = W; cv.height = H;
      const g = cv.getContext('2d');
      if (kind === 'checker') {
        const img = g.createImageData(W, H);
        const d = img.data;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const v = (x + y) & 1 ? 255 : 0, i = (y * W + x) * 4;
          d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
      } else {
        g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        g.strokeStyle = '#fff'; g.lineWidth = 1;
        const step = Math.round(40 * dpr);
        g.beginPath();
        for (let x = 0.5; x < W; x += step) { g.moveTo(x, 0); g.lineTo(x, H); }
        for (let y = 0.5; y < H; y += step) { g.moveTo(0, y); g.lineTo(W, y); }
        g.moveTo(0, 0); g.lineTo(W, H); g.moveTo(W, 0); g.lineTo(0, H);
        g.stroke();
        g.strokeRect(0.5, 0.5, W - 1, H - 1);
      }
    }

    function start() {
      const ov = document.createElement('div');
      ov.className = 'fs-pattern';
      const hint = document.createElement('div');
      hint.className = 'fs-hint';
      document.body.append(ov, hint);
      const markEls = [];
      let i = 0, hintTimer = 0, curTimer = 0;
      const placeMarks = () => {
        markEls.forEach(m => m.remove()); markEls.length = 0;
        st.marks.forEach(m => {
          const el = document.createElement('div');
          el.className = 'mark'; el.style.left = m.x * innerWidth + 'px'; el.style.top = m.y * innerHeight + 'px';
          document.body.appendChild(el); markEls.push(el);
        });
      };
      const showHint = text => {
        hint.textContent = text; hint.classList.remove('hide');
        clearTimeout(hintTimer); hintTimer = setTimeout(() => hint.classList.add('hide'), 2200);
      };
      const show = () => {
        const p = PATTERNS[i];
        ov.innerHTML = '';
        ov.style.background = p.canvas ? '#000' : p.bg;
        if (p.canvas) { const cv = document.createElement('canvas'); ov.appendChild(cv); drawCanvas(cv, p.canvas); }
        st.seen = Math.max(st.seen, i + 1);
        showHint(`${i + 1} / ${PATTERNS.length} · ${p.name} — ${p.tip}`);
      };
      const next = () => { if (i < PATTERNS.length - 1) { i++; show(); } else stop(); };
      const prev = () => { if (i > 0) { i--; show(); } };
      const onClick = e => { if (e.button === 0) next(); };
      const onCtx = e => {
        e.preventDefault();
        const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
        const near = st.marks.findIndex(m => Math.hypot((m.x - x) * innerWidth, (m.y - y) * innerHeight) < 18);
        if (near >= 0) st.marks.splice(near, 1); else st.marks.push({ x: +x.toFixed(4), y: +y.toFixed(4), on: PATTERNS[i].name });
        placeMarks();
        showHint(near >= 0 ? 'Mark removed' : `Defects marked: ${st.marks.length}`);
      };
      const onKey = e => {
        if ([' ', 'ArrowRight', 'Enter', 'PageDown'].includes(e.key)) { e.preventDefault(); next(); }
        else if (['ArrowLeft', 'Backspace', 'PageUp'].includes(e.key)) { e.preventDefault(); prev(); }
        else if (e.key === 'Escape') { e.preventDefault(); stop(); }
      };
      const onMove = () => { ov.style.cursor = 'default'; clearTimeout(curTimer); curTimer = setTimeout(() => { ov.style.cursor = 'none'; }, 1200); };
      const onFs = () => { if (!document.fullscreenElement) stop(); };
      function stop() {
        if (!active) return;
        active = null;
        ov.removeEventListener('click', onClick); ov.removeEventListener('contextmenu', onCtx); ov.removeEventListener('mousemove', onMove);
        window.removeEventListener('keydown', onKey, true);
        document.removeEventListener('fullscreenchange', onFs);
        clearTimeout(hintTimer); clearTimeout(curTimer);
        markEls.forEach(m => m.remove()); ov.remove(); hint.remove();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        renderMarks(); verdict.refresh();
        if (st.seen >= PATTERNS.length && !st.marks.length) ctx.suggest('screen', 'ok', 'All patterns viewed, no defects marked');
      }
      ov.addEventListener('click', onClick); ov.addEventListener('contextmenu', onCtx); ov.addEventListener('mousemove', onMove);
      window.addEventListener('keydown', onKey, true);
      active = { stop };
      (ov.requestFullscreen ? ov.requestFullscreen() : Promise.reject()).then(() => {
        document.addEventListener('fullscreenchange', onFs);
      }).catch(() => {});
      placeMarks();
      show();
    }

    q('#scStart', main).addEventListener('click', start);
    const verdict = ctx.verdict(q('#scVerdict', main), 'screen', {
      ok: 'Screen clean', warn: 'Minor defects', fail: 'Panel defect',
      autoText: v => (v === 'ok' ? (st.marks.length ? `Defects marked: ${st.marks.length}, no effect on use` : 'No dead pixels or backlight bleed')
        : st.marks.length ? `Defects marked: ${st.marks.length}` : ''),
      hint: () => (st.seen ? `Patterns viewed: ${st.seen} of ${PATTERNS.length}` : ''),
    });
    renderMarks();
    return () => { if (active) active.stop(); };
  }

  /* ================================================================ TOUCHPAD */
  function touchpadTest(main, ctx) {
    const st = ctx.state.pad || (ctx.state.pad = { done: {} });
    const touchScreen = (ctx.parts.devices && ctx.arr(ctx.parts.devices.touch).length) || navigator.maxTouchPoints > 1;
    const ITEMS = [
      ['move', 'Cursor movement', 1], ['left', 'Left button or tap', 1], ['right', 'Right button', 1],
      ['double', 'Double click', 1], ['drag', 'Drag', 1], ['scrollV', 'Two-finger scroll ↕', 1],
      ['scrollH', 'Two-finger scroll ↔', 0], ['pinch', 'Pinch zoom', 0], ['middle', 'Middle button', 0],
    ].concat(touchScreen ? [['touch', 'Touchscreen tap', 1]] : []).concat([['pen', 'Pen / stylus', 0]]);
    main.innerHTML = head('Touchpad', 'Drag your finger across the pad, click, scroll with two fingers. The ticks appear on their own. ' +
        'Check the physical buttons too (on ThinkPads they are above the pad), and taps on the pad itself.') + `
      <div class="pad-layout">
        <div class="pad" id="pad"><canvas></canvas><div class="pad-hint" id="padHint">Draw here</div></div>
        <div class="checks" id="padChecks"></div>
      </div>
      <div id="padVerdict"></div>`;
    const pad = q('#pad', main), cv = q('canvas', pad), g = cv.getContext('2d');
    const rings = [];
    let last = null, moved = 0, downAt = null, raf = 0, hue = 190;

    const renderChecks = () => {
      q('#padChecks', main).innerHTML = ITEMS.map(([k, label, req]) =>
        `<div class="check ${st.done[k] ? 'done' : ''} ${req ? '' : 'opt'}"><span class="bx">${st.done[k] ? '✓' : ''}</span>${label}${req ? '' : '<small>if present</small>'}</div>`).join('');
    };
    const required = () => ITEMS.filter(i => i[2]).map(i => i[0]);
    const tick = k => {
      if (st.done[k]) return;
      st.done[k] = true;
      renderChecks();
      q('#padHint', main).style.display = 'none';
      if (required().every(r => st.done[r])) ctx.suggest('touchpad', 'ok', 'All buttons and gestures work');
      verdict.refresh();
    };
    const size = () => {
      const dpr = devicePixelRatio || 1;
      cv.width = pad.clientWidth * dpr; cv.height = pad.clientHeight * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#040912'; g.fillRect(0, 0, pad.clientWidth, pad.clientHeight);
    };
    const pos = e => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const ring = (p, color) => rings.push({ ...p, t: performance.now(), color });

    const frame = () => {
      g.fillStyle = 'rgba(4,9,18,0.06)';
      g.fillRect(0, 0, pad.clientWidth, pad.clientHeight);
      const now = performance.now();
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i], k = (now - r.t) / 600;
        if (k > 1) { rings.splice(i, 1); continue; }
        g.strokeStyle = r.color; g.globalAlpha = 1 - k; g.lineWidth = 2.5;
        g.beginPath(); g.arc(r.x, r.y, 6 + k * 38, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      }
      raf = requestAnimationFrame(frame);
    };

    const onMove = e => {
      const p = pos(e);
      if (e.pointerType === 'touch') tick('touch');
      if (e.pointerType === 'pen') tick('pen');
      if (last) {
        moved += Math.hypot(p.x - last.x, p.y - last.y);
        hue = (hue + 1.2) % 360;
        g.strokeStyle = e.buttons & 1 ? `hsl(${(hue + 120) % 360} 95% 65%)` : `hsl(${hue} 95% 62%)`;
        g.lineWidth = e.buttons & 1 ? 5 : 3; g.lineCap = 'round';
        g.shadowColor = g.strokeStyle; g.shadowBlur = 12;
        g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke();
        g.shadowBlur = 0;
      }
      if (moved > 60) tick('move');
      if (downAt && (e.buttons & 1) && Math.hypot(p.x - downAt.x, p.y - downAt.y) > 50) tick('drag');
      last = p;
    };
    const onLeave = () => { last = null; };
    const onDown = e => {
      const p = pos(e);
      if (e.pointerType === 'touch') tick('touch');
      if (e.pointerType === 'pen') tick('pen');
      if (e.button === 0) { tick('left'); downAt = p; ring(p, '#5fe3ff'); }
      if (e.button === 1) { tick('middle'); ring(p, '#ffb547'); e.preventDefault(); }
      if (e.button === 2) { tick('right'); ring(p, '#ff5d6c'); }
    };
    const onUp = () => { downAt = null; };
    const onDbl = e => { tick('double'); const p = pos(e); ring(p, '#3ddc97'); setTimeout(() => ring(p, '#3ddc97'), 120); };
    const onCtx = e => { e.preventDefault(); tick('right'); };
    const onWheel = e => {
      e.preventDefault();
      const p = pos(e);
      if (e.ctrlKey) { tick('pinch'); ring(p, '#3ddc97'); return; }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0) { tick('scrollH'); ring(p, '#9d8cff'); }
      else if (Math.abs(e.deltaY) > 0) { tick('scrollV'); ring(p, '#9d8cff'); }
    };

    pad.addEventListener('pointermove', onMove);
    pad.addEventListener('pointerleave', onLeave);
    pad.addEventListener('pointerdown', onDown);
    pad.addEventListener('pointerup', onUp);
    pad.addEventListener('dblclick', onDbl);
    pad.addEventListener('contextmenu', onCtx);
    pad.addEventListener('auxclick', e => { if (e.button === 1) tick('middle'); });
    pad.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', size);

    const verdict = ctx.verdict(q('#padVerdict', main), 'touchpad', {
      ok: 'All works', warn: 'Some issues', fail: 'Faulty',
      autoText: v => {
        const miss = ITEMS.filter(i => i[2] && !st.done[i[0]]).map(i => i[1].toLowerCase());
        if (v === 'ok') return miss.length ? `Checked ${required().length - miss.length} of ${required().length}` : 'All buttons and gestures work';
        return miss.length ? 'Did not fire: ' + miss.join(', ') : '';
      },
      hint: () => {
        const miss = ITEMS.filter(i => i[2] && !st.done[i[0]]).map(i => i[1].toLowerCase());
        return miss.length ? 'Left: ' + miss.join(' · ') : 'Required gestures checked ✓';
      },
    });
    renderChecks();
    size();
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }

  /* ================================================================ SOUND */
  function soundTest(main, ctx) {
    const st = ctx.state.sound || (ctx.state.sound = { jack: false, played: {} });
    main.innerHTML = head('Sound', 'Set Windows volume to 60–80%. Check each speaker separately, then the sweep — ' +
        'it reveals rattle, buzz and a "droning" case. For the microphone, say a few words and listen back.') + `
      <div class="two">
        <section class="card">
          <h3>Speakers</h3>
          <div class="spk-row"><div class="spk" id="spkL">◀</div>
            <div class="spk-btns">
              <button class="btn" data-play="L">Left</button><button class="btn" data-play="C">Both</button><button class="btn" data-play="R">Right</button>
              <button class="btn" data-play="sweep">〰 Sweep 50 Hz → 16 kHz</button><button class="btn ghost" data-play="stop">■ Stop</button>
            </div><div class="spk" id="spkR">▶</div></div>
          <div class="sweep" id="sweepTxt"></div>
          <label class="chk" style="margin-top:10px"><input type="checkbox" id="jack"> headphone jack checked (plug in and repeat)</label>
        </section>
        <section class="card">
          <h3>Microphone</h3>
          <div class="row" style="margin-top:12px">
            <button class="btn" id="micOn">🎙 Turn on microphone</button>
            <button class="btn" id="micRec" disabled>⏺ Record 4 seconds</button>
            <select id="micDev" style="width:auto;max-width:260px;display:none"></select>
          </div>
          <div class="level"><i id="micLvl"></i></div>
          <div class="row muted" style="font-size:13px;justify-content:space-between"><span id="micDb">—</span><span id="micState"></span></div>
          <canvas class="spectro" id="spec" style="margin-top:10px"></canvas>
        </section>
      </div>
      <div id="vSpk"></div><div id="vMic"></div>`;

    let ac = null, sweepOsc = null, sweepRaf = 0, micStream = null, micRaf = 0, recTimer = 0, loudFrames = 0, peakDb = -100;
    const audio = () => {
      if (!ac || ac.state === 'closed') ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      return ac;
    };
    const light = (side, ms) => {
      const els = side === 'C' ? ['#spkL', '#spkR'] : [side === 'L' ? '#spkL' : '#spkR'];
      els.forEach(s => { const el = q(s, main); el.classList.add('on'); if (ms) setTimeout(() => el.classList.remove('on'), ms); });
    };
    const lightsOff = () => qa('.spk', main).forEach(e => e.classList.remove('on'));
    function tone(freq, at, dur, pan, type = 'triangle', vol = 0.32) {
      const a = audio();
      const o = a.createOscillator(), gn = a.createGain(), p = a.createStereoPanner();
      o.type = type; o.frequency.value = freq; p.pan.value = pan;
      gn.gain.setValueAtTime(0.0001, at); gn.gain.exponentialRampToValueAtTime(vol, at + 0.015); gn.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(gn).connect(p).connect(a.destination);
      o.start(at); o.stop(at + dur + 0.05);
    }
    function play(kind) {
      const a = audio();
      const t = a.currentTime + 0.05;
      if (kind === 'stop') { stopSweep(); lightsOff(); return; }
      if (kind === 'sweep') { stopSweep(); sweep(); return; }
      st.played[kind] = true;
      if (kind === 'C') {
        [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 523.25].forEach((f, i) => tone(f, t + i * 0.16, 0.5, 0));
        light('C', 1300);
      } else {
        const pan = kind === 'L' ? -1 : 1;
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.12, 0.55, pan));
        tone(1046.5, t + 0.5, 0.9, pan, 'sine', 0.2);
        light(kind, 1400);
      }
      verdicts.spk.refresh();
    }
    function sweep() {
      const a = audio();
      const dur = 12, t = a.currentTime + 0.05;
      const o = a.createOscillator(), gn = a.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(50, t); o.frequency.exponentialRampToValueAtTime(16000, t + dur);
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.22, t + 0.3); gn.gain.setValueAtTime(0.22, t + dur - 0.3); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(gn).connect(a.destination);
      o.start(t); o.stop(t + dur + 0.05);
      sweepOsc = o; st.played.sweep = true;
      light('C');
      const txt = q('#sweepTxt', main);
      const upd = () => {
        const k = clamp((a.currentTime - t) / dur, 0, 1);
        const f = 50 * Math.pow(16000 / 50, k);
        txt.textContent = k >= 1 ? 'Sweep finished' : `${f < 1000 ? Math.round(f) + ' Hz' : (f / 1000).toFixed(1) + ' kHz'}  ${'▮'.repeat(Math.round(k * 30))}${'▯'.repeat(30 - Math.round(k * 30))}`;
        if (k < 1 && sweepOsc === o) sweepRaf = requestAnimationFrame(upd); else lightsOff();
      };
      upd();
      o.onended = () => { if (sweepOsc === o) sweepOsc = null; };
    }
    function stopSweep() {
      if (sweepOsc) { try { sweepOsc.stop(); } catch (e) { /* already stopped */ } sweepOsc = null; }
      cancelAnimationFrame(sweepRaf);
      q('#sweepTxt', main).textContent = '';
    }

    async function micOn(deviceId) {
      micOff();
      const stateEl = q('#micState', main);
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      } catch (e) {
        stateEl.textContent = e.name === 'NotFoundError' ? 'No microphone found' : e.name === 'NotAllowedError' ? 'Access denied: Settings → Privacy → Microphone' : 'Error: ' + e.message;
        stateEl.className = 'fail';
        if (e.name === 'NotFoundError') ctx.suggest('mic', 'fail', 'No microphone found by the system');
        return;
      }
      stateEl.className = 'ok'; stateEl.textContent = 'Listening: ' + (micStream.getAudioTracks()[0].label || 'microphone');
      q('#micRec', main).disabled = false;
      q('#micOn', main).textContent = '🎙 Restart';
      try {
        const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
        const sel = q('#micDev', main);
        if (devs.length > 1) {
          const cur = micStream.getAudioTracks()[0].getSettings().deviceId;
          sel.innerHTML = devs.map(d => `<option value="${d.deviceId}" ${d.deviceId === cur ? 'selected' : ''}>${ctx.esc(d.label || 'microphone')}</option>`).join('');
          sel.style.display = '';
        }
      } catch (e) { /* the list is optional */ }
      const a = audio();
      const src = a.createMediaStreamSource(micStream);
      const an = a.createAnalyser();
      an.fftSize = 2048; an.smoothingTimeConstant = 0.15;
      src.connect(an);
      const td = new Float32Array(an.fftSize), fd = new Uint8Array(an.frequencyBinCount);
      const cv = q('#spec', main), g = cv.getContext('2d');
      cv.width = cv.clientWidth; cv.height = cv.clientHeight;
      const lvl = q('#micLvl', main), dbEl = q('#micDb', main);
      const loop = () => {
        an.getFloatTimeDomainData(td);
        let s = 0; for (let i = 0; i < td.length; i++) s += td[i] * td[i];
        const db = Math.max(-100, 20 * Math.log10(Math.sqrt(s / td.length) + 1e-9));
        peakDb = Math.max(peakDb, db);
        lvl.style.width = clamp((db + 70) / 70 * 100, 0, 100) + '%';
        dbEl.textContent = `${db.toFixed(0)} dB · peak ${peakDb.toFixed(0)} dB`;
        if (db > -38) loudFrames++;
        if (loudFrames > 8) ctx.suggest('mic', 'ok', `Signal present, peak ${peakDb.toFixed(0)} dB`);
        an.getByteFrequencyData(fd);
        g.drawImage(cv, -2, 0);
        const H = cv.height, n = Math.min(fd.length, 600);
        for (let y = 0; y < H; y++) {
          const bin = Math.floor(Math.pow(1 - y / H, 2.2) * n);
          const v = fd[bin] / 255;
          g.fillStyle = `hsl(${200 - v * 170} 95% ${v * 62}%)`;
          g.fillRect(cv.width - 2, y, 2, 1);
        }
        micRaf = requestAnimationFrame(loop);
      };
      loop();
    }
    function micOff() {
      cancelAnimationFrame(micRaf);
      if (micStream) micStream.getTracks().forEach(t => t.stop());
      micStream = null;
    }
    function record() {
      if (!micStream || typeof MediaRecorder === 'undefined') return;
      const rec = new MediaRecorder(micStream);
      const chunks = [];
      const stateEl = q('#micState', main);
      const btn = q('#micRec', main);
      btn.disabled = true;
      rec.ondataavailable = e => chunks.push(e.data);
      rec.onstop = () => {
        const url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType }));
        const au = new Audio(url);
        stateEl.className = 'ok'; stateEl.textContent = '▶ Playing back the recording…';
        au.onended = () => { stateEl.textContent = 'Recording played back'; btn.disabled = false; URL.revokeObjectURL(url); };
        au.play().catch(() => { btn.disabled = false; });
      };
      rec.start();
      let left = 4;
      stateEl.className = 'warn'; stateEl.textContent = `⏺ Speak… ${left}`;
      clearInterval(recTimer);
      recTimer = setInterval(() => {
        left--;
        if (left > 0) stateEl.textContent = `⏺ Speak… ${left}`;
        else { clearInterval(recTimer); if (rec.state === 'recording') rec.stop(); }
      }, 1000);
    }

    main.addEventListener('click', e => {
      const b = e.target.closest('[data-play]');
      if (b) play(b.dataset.play);
    });
    q('#micOn', main).addEventListener('click', () => micOn());
    q('#micRec', main).addEventListener('click', record);
    q('#micDev', main).addEventListener('change', e => micOn(e.target.value));
    const jack = q('#jack', main);
    jack.checked = st.jack;
    jack.addEventListener('change', () => { st.jack = jack.checked; verdicts.spk.refresh(); });

    const verdicts = {
      spk: ctx.verdict(q('#vSpk', main), 'speakers', {
        title: 'Speakers:', ok: 'Clean, both channels', warn: 'Rattle or buzz', fail: 'Do not work', next: false,
        autoText: v => (v === 'ok' ? 'Both channels clean' : '') + (st.jack ? (v === 'ok' ? ', headphone jack OK' : 'headphone jack checked') : ''),
        hint: () => { const p = ['L', 'R', 'sweep'].filter(k => !st.played[k]).map(k => ({ L: 'left', R: 'right', sweep: 'sweep' }[k])); return p.length ? 'Not played: ' + p.join(', ') : ''; },
      }),
      mic: ctx.verdict(q('#vMic', main), 'mic', { title: 'Microphone:', ok: 'Works', warn: 'Quiet or noisy', fail: 'Does not work' }),
    };

    return () => {
      stopSweep(); micOff(); clearInterval(recTimer);
      if (ac) ac.close().catch(() => {});
    };
  }

  /* ================================================================ CAMERA */
  function cameraTest(main, ctx) {
    const cams = ctx.arr(ctx.parts.devices && ctx.parts.devices.cameras);
    main.innerHTML = head('Camera', 'Turn on the camera and look at the image: sharpness, colors, any bands or spots. ' +
        'If the screen is black — check the privacy shutter and the camera-off key (often F8–F10 or a dedicated switch).') + `
      <div class="two">
        <div><div class="cam-box"><video id="vid" autoplay playsinline muted></video><div class="cam-off" id="camOff">Camera off</div></div>
          <div class="cam-meta"><span>Resolution <b id="cmRes">—</b></span><span>FPS <b id="cmFps">—</b></span><span>Brightness <b id="cmLum">—</b></span></div>
          <div id="cmWarn" class="warn" style="margin-top:8px"></div></div>
        <section class="card">
          <h3>Controls</h3>
          <div class="row" style="margin-top:12px"><button class="btn primary" id="camOn">📷 Turn on camera</button><button class="btn ghost" id="camStop">Turn off</button></div>
          <select id="camDev" style="margin-top:12px;display:none"></select>
          <dl class="kv" style="margin-top:14px"><dt>Found in the system</dt><dd>${cams.length ? ctx.esc(cams.join(', ')) : 'no cameras found'}</dd>
            <dt>Tip</dt><dd>An IR camera (Windows Hello) shows up as a separate device and gives a gray image with illumination — that is normal.</dd></dl>
        </section>
      </div>
      <div id="camVerdict"></div>`;
    const vid = q('#vid', main);
    let stream = null, lumTimer = 0, darkCount = 0, fpsRaf = 0;
    const small = document.createElement('canvas');
    small.width = 32; small.height = 18;
    const sg = small.getContext('2d', { willReadFrequently: true });

    function stop() {
      clearInterval(lumTimer);
      if (vid.cancelVideoFrameCallback && fpsRaf) vid.cancelVideoFrameCallback(fpsRaf);
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null; vid.srcObject = null;
      q('#camOff', main).style.display = '';
    }
    async function start(deviceId) {
      stop();
      const warn = q('#cmWarn', main);
      warn.textContent = '';
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      } catch (e) {
        const msg = { NotFoundError: 'No camera found by the system', NotAllowedError: 'Camera access denied: Settings → Privacy → Camera', NotReadableError: 'Camera is in use by another app or switched off with a key' }[e.name] || ('Error: ' + e.message);
        warn.className = 'fail'; warn.textContent = msg;
        if (e.name === 'NotFoundError') ctx.suggest('camera', 'fail', msg);
        return;
      }
      vid.srcObject = stream;
      q('#camOff', main).style.display = 'none';
      const tr = stream.getVideoTracks()[0];
      const s = tr.getSettings();
      q('#cmRes', main).textContent = `${s.width || '?'}×${s.height || '?'}`;
      q('#cmFps', main).textContent = s.frameRate ? Math.round(s.frameRate) : '—';
      try {
        const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        const sel = q('#camDev', main);
        if (devs.length > 1) {
          sel.innerHTML = devs.map(d => `<option value="${d.deviceId}" ${d.deviceId === s.deviceId ? 'selected' : ''}>${ctx.esc(d.label || 'camera')}</option>`).join('');
          sel.style.display = '';
        }
      } catch (e) { /* the list is optional */ }
      if (vid.requestVideoFrameCallback) {
        let frames = 0, t0 = performance.now();
        const cb = () => {
          frames++;
          const dt = performance.now() - t0;
          if (dt > 1000) { q('#cmFps', main).textContent = Math.round(frames * 1000 / dt); frames = 0; t0 = performance.now(); }
          fpsRaf = vid.requestVideoFrameCallback(cb);
        };
        fpsRaf = vid.requestVideoFrameCallback(cb);
      }
      darkCount = 0;
      lumTimer = setInterval(() => {
        if (vid.readyState < 2) return;
        sg.drawImage(vid, 0, 0, 32, 18);
        const d = sg.getImageData(0, 0, 32, 18).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        const lum = sum / (d.length / 4) / 255 * 100;
        q('#cmLum', main).textContent = Math.round(lum) + '%';
        darkCount = lum < 3 ? darkCount + 1 : 0;
        warn.className = 'warn';
        warn.textContent = darkCount >= 4 ? '⚠ Image is black: the shutter is closed, the camera is off via an Fn key, or it is faulty.' : '';
        if (lum > 8) ctx.suggest('camera', 'ok', `Image present, ${s.width}×${s.height}`);
      }, 500);
    }
    q('#camOn', main).addEventListener('click', () => start());
    q('#camStop', main).addEventListener('click', stop);
    q('#camDev', main).addEventListener('change', e => start(e.target.value));
    ctx.verdict(q('#camVerdict', main), 'camera', { ok: 'Good image', warn: 'Blurry or noisy', fail: 'Does not work' });
    return stop;
  }

  /* ================================================================ USB */
  function usbTest(main, ctx) {
    const st = ctx.state.usb || (ctx.state.usb = { ports: {}, log: [] });
    main.innerHTML = head('USB ports', 'Plug a flash drive or a mouse into each USB port in turn — including Type-C (via an adapter). ' +
        'Every connection appears here with its port number, so you can see which ports are already checked.') + `
      <section class="card"><div class="row" style="gap:22px">
        <div class="radar"></div>
        <div><div style="font-size:15px" class="muted">Ports checked</div><div style="font-size:48px;font-weight:650;line-height:1" id="usbN">0</div>
          <div class="muted" id="usbBase" style="font-size:13px;margin-top:6px">Querying USB…</div></div>
      </div>
      <div class="usb-ports" id="usbPorts"></div>
      <div class="usb-log" id="usbLog"></div></section>
      <div id="usbVerdict"></div>`;
    let prev = null, timer = 0, alive = true;
    const portName = loc => { const m = /Port_#0*(\d+)\.Hub_#0*(\d+)/i.exec(loc || ''); return m ? `Port ${m[1]} · hub ${m[2]}` : (loc || 'port'); };
    const fmtT = t => new Date(t).toLocaleTimeString();
    const render = () => {
      const ports = Object.values(st.ports);
      q('#usbN', main).textContent = ports.length;
      q('#usbPorts', main).innerHTML = ports.map(p => `<div class="port"><b>✓ ${ctx.esc(portName(p.loc))}</b><span>${ctx.esc(p.name)} · ${fmtT(p.t)}</span></div>`).join('');
      q('#usbLog', main).innerHTML = st.log.slice(-40).reverse().map(l => `<div class="${l.k}">${fmtT(l.t)}  ${l.k === 'in' ? '＋ connected' : '－ removed'}  ${ctx.esc(l.name)}${l.loc ? '  · ' + ctx.esc(portName(l.loc)) : ''}</div>`).join('');
      if (ports.length >= 2) ctx.suggest('usb', 'ok', `Ports checked: ${ports.length}`);
      verdict.refresh();
    };
    async function poll() {
      if (!alive) return;
      try {
        const res = await ctx.api.get('/api/usb');
        const cur = new Map(ctx.arr(res.devices).map(d => [d.id, d]));
        if (prev) {
          cur.forEach((d, id) => {
            if (prev.has(id)) return;
            const name = d.desc || d.name || 'USB device';
            st.log.push({ k: 'in', t: Date.now(), name, loc: d.loc });
            const key = d.loc || id;
            st.ports[key] = { loc: d.loc, name, t: Date.now(), problem: d.problem };
            ctx.toast(`Connected: ${name}${d.loc ? ' — ' + portName(d.loc) : ''}`);
          });
          prev.forEach((d, id) => { if (!cur.has(id)) st.log.push({ k: 'out', t: Date.now(), name: d.desc || d.name, loc: d.loc }); });
          render();
        } else {
          q('#usbBase', main).textContent = `${cur.size} USB devices currently connected (including built-in: camera, Bluetooth, reader). Waiting for new ones…`;
        }
        prev = cur;
      } catch (e) { /* server busy — next poll */ }
      if (alive) timer = setTimeout(poll, 900);
    }
    const verdict = ctx.verdict(q('#usbVerdict', main), 'usb', {
      ok: 'All ports work', warn: 'A port is loose', fail: 'A dead port',
      autoText: v => { const n = Object.keys(st.ports).length; return v === 'ok' ? `Ports checked: ${n}, all work` : `Ports checked: ${n}`; },
    });
    render();
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }

  /* ================================================================ COOLING */
  const WORKER = `
    function run() {
      const end = performance.now() + 150;
      let x = 1.0000001, c = 0;
      while (performance.now() < end) {
        for (let i = 0; i < 25000; i++) { x = Math.sqrt(x * 1.0000003 + i) * 0.9999 + Math.sin(x); }
        c += 25000;
      }
      postMessage(c + (x > 1e300 ? 1 : 0));
      setTimeout(run, 0);
    }
    run();`;

  function coolingTest(main, ctx) {
    const st = ctx.state.cool || (ctx.state.cool = { dur: 120, samples: [], verdict: null });
    const cpu = ctx.parts.cpu || {};
    const base = cpu.baseMHz || 0;
    const threads = navigator.hardwareConcurrency || cpu.threads || 4;
    main.innerHTML = head('Cooling', `Full load on all ${threads} CPU threads. If the cooling system is clogged with dust or the thermal paste has dried out, ` +
        'the frequency will start to drop below base — that is throttling. Plug in the charger: on battery the laptop throttles on its own.',
        `<div class="seg" id="durSeg">${[[60, '1 min'], [120, '2 min'], [300, '5 min']].map(([s, l]) => `<button data-dur="${s}">${l}</button>`).join('')}</div>
         <button class="btn primary" id="stGo">▶ Start</button>`) + `
      <div class="stress-top">
        <div class="readout"><small>Frequency now</small><b id="rMhz">—</b><em>MHz</em></div>
        <div class="readout"><small>Performance</small><b id="rPerf">—</b><em>%</em></div>
        <div class="readout"><small>Temperature (ACPI)</small><b id="rTemp">—</b><em>°C</em></div>
        <div class="readout"><small>Time left</small><b id="rLeft">—</b><em id="rPow"></em></div>
      </div>
      <section class="card"><canvas class="chart" id="chart"></canvas>
        <div class="legend"><span><i style="background:#5fe3ff"></i>frequency, MHz</span><span><i style="background:#9d8cff"></i>performance, %</span>
          <span><i style="background:#ffb547"></i>temperature, °C</span><span><i style="background:#3ddc97;height:1px;border-top:1px dashed #3ddc97"></i>base frequency ${base ? base + ' MHz' : ''}</span></div>
      </section>
      <div id="coolVerdict"></div>`;

    let workers = [], tickTimer = 0, running = false, opsAcc = 0, t0 = 0, lastTick = 0, ref = 0, sens = {};
    const cv = q('#chart', main), g = cv.getContext('2d');
    const segBtns = qa('[data-dur]', main);
    const paintSeg = () => segBtns.forEach(b => b.classList.toggle('on', +b.dataset.dur === st.dur));
    segBtns.forEach(b => b.addEventListener('click', () => { if (!running) { st.dur = +b.dataset.dur; paintSeg(); draw(); } }));
    paintSeg();

    function draw() {
      const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const L = 52, Rr = 44, Tp = 12, B = 26, w = W - L - Rr, h = H - Tp - B;
      const S = st.samples;
      const maxMhz = Math.max(base * 2.2, ...S.map(s => s.mhz || 0)) * 1.05 || 5000;
      const X = t => L + t / st.dur * w, Ym = v => Tp + h - v / maxMhz * h, Yp = v => Tp + h - Math.min(v, 130) / 130 * h, Yt = v => Tp + h - (v - 20) / 90 * h;
      g.strokeStyle = '#1b2f4a'; g.lineWidth = 1; g.fillStyle = '#5a7392'; g.font = '11px Segoe UI';
      for (let i = 0; i <= 5; i++) {
        const y = Tp + h * i / 5;
        g.beginPath(); g.moveTo(L, y); g.lineTo(L + w, y); g.stroke();
        g.textAlign = 'right'; g.fillText(Math.round(maxMhz * (1 - i / 5)), L - 6, y + 4);
        g.textAlign = 'left'; g.fillText(Math.round(20 + 90 * (1 - i / 5)) + '°', L + w + 6, y + 4);
      }
      g.textAlign = 'center';
      for (let s = 0; s <= st.dur; s += st.dur <= 60 ? 10 : st.dur <= 120 ? 20 : 60) g.fillText(s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : s + ' s', X(s), H - 6);
      if (base) { g.strokeStyle = '#3ddc97'; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(L, Ym(base)); g.lineTo(L + w, Ym(base)); g.stroke(); g.setLineDash([]); }
      const line = (key, Y, color) => {
        const pts = S.filter(s => s[key] != null);
        if (pts.length < 2) return;
        g.strokeStyle = color; g.lineWidth = 2.2; g.lineJoin = 'round'; g.beginPath();
        pts.forEach((s, i) => (i ? g.lineTo(X(s.t), Y(s[key])) : g.moveTo(X(s.t), Y(s[key]))));
        g.stroke();
      };
      line('perf', Yp, '#9d8cff');
      line('temp', Yt, '#ffb547');
      line('mhz', Ym, '#5fe3ff');
    }

    async function sampleSensors() {
      try { sens = await ctx.api.get('/api/sensors'); } catch (e) { /* skip a second */ }
    }
    function tick() {
      const now = performance.now();
      const t = (now - t0) / 1000;
      const rate = opsAcc / ((now - lastTick) / 1000);
      opsAcc = 0; lastTick = now;
      if (t < 6) ref = Math.max(ref, rate);
      const perf = ref ? Math.round(rate / ref * 100) : 100;
      const mhz = base && sens.perf != null ? Math.round(base * sens.perf / 100) : null;
      const temps = ctx.arr(sens.temps);
      const temp = temps.length ? Math.max(...temps) : null;
      st.samples.push({ t: +t.toFixed(1), perf, mhz, temp, load: sens.load, ac: sens.ac });
      q('#rMhz', main).textContent = mhz != null ? ctx.num(mhz) : '—';
      q('#rPerf', main).textContent = perf;
      q('#rTemp', main).textContent = temp != null ? Math.round(temp) : '—';
      q('#rLeft', main).textContent = Math.max(0, Math.ceil(st.dur - t)) + ' s';
      q('#rPow', main).textContent = sens.ac === false ? ' ⚠ on battery' : sens.ac ? ' on AC' : '';
      draw();
      sampleSensors();
      if (t >= st.dur) finish(true);
    }

    function start() {
      if (running) { finish(false); return; }
      st.samples = []; st.verdict = null; ref = 0; opsAcc = 0;
      ctx.unsuggest('cooling');
      const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
      workers = Array.from({ length: threads }, () => { const w = new Worker(url); w.onmessage = e => { opsAcc += e.data; }; return w; });
      running = true; t0 = lastTick = performance.now();
      q('#stGo', main).textContent = '■ Stop';
      const rotor = document.getElementById('fanRotor'); if (rotor) rotor.style.animationDuration = '.25s';
      sampleSensors();
      tickTimer = setInterval(tick, 1000);
      verdict.refresh();
    }
    function finish(complete) {
      clearInterval(tickTimer);
      workers.forEach(w => w.terminate()); workers = [];
      running = false;
      q('#stGo', main).textContent = '▶ Run again';
      const rotor = document.getElementById('fanRotor'); if (rotor) rotor.style.animationDuration = '';
      const S = st.samples;
      if (!complete && (S.length ? S[S.length - 1].t : 0) < 30) { verdict.refresh(); return; }
      st.verdict = judge(S);
      ctx.suggest('cooling', st.verdict.status, st.verdict.text);
      verdict.refresh();
    }
    function judge(S) {
      const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
      const tail = S.slice(Math.floor(S.length * 0.7));
      const mhzTail = med(tail.map(s => s.mhz).filter(v => v != null));
      const peak = Math.max(...S.slice(0, 15).map(s => s.mhz || 0));
      const perfTail = med(tail.map(s => s.perf));
      const tMax = Math.max(...S.map(s => s.temp || 0));
      const onBattery = S.some(s => s.ac === false);
      let status = 'ok', text;
      if (mhzTail != null && base) {
        if (mhzTail < base * 0.8) { status = 'fail'; text = `Throttling: under load ${ctx.num(mhzTail)} MHz vs base ${ctx.num(base)} — clean out dust, replace thermal paste, check the fan`; }
        else if (mhzTail < base) { status = 'warn'; text = `Holds ${ctx.num(mhzTail)} MHz — a little below base ${ctx.num(base)}`; }
        else text = `Holds ${ctx.num(mhzTail)} MHz under load (base ${ctx.num(base)}, peak ${ctx.num(peak)})`;
      } else {
        if (perfTail < 60) { status = 'warn'; text = `Performance dropped to ${perfTail}% of the start`; }
        else text = `Performance under load ${perfTail}% of the start`;
      }
      if (tMax >= 97) { if (status === 'ok') status = 'warn'; text += `; temperature up to ${Math.round(tMax)} °C`; }
      else if (tMax > 0) text += `; up to ${Math.round(tMax)} °C`;
      if (onBattery) { if (status === 'ok') status = 'warn'; text += ' (the test ran on battery — repeat with the charger)'; }
      return { status, text };
    }

    q('#stGo', main).addEventListener('click', start);
    const verdict = ctx.verdict(q('#coolVerdict', main), 'cooling', {
      ok: 'Cooling is fine', warn: 'Runs hot / noisy', fail: 'Throttling',
      autoText: v => (st.verdict && (v === st.verdict.status || v !== 'ok') ? st.verdict.text : ''),
      hint: () => (running ? 'Load running… Listen to the fan: whistling, cracking and jerking are a reason to replace it.' : st.samples.length ? '' : 'Test not started yet.'),
    });
    sampleSensors().then(() => { q('#rPow', main).textContent = sens.ac === false ? ' ⚠ on battery' : ''; });
    draw();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => {
      clearInterval(tickTimer); workers.forEach(w => w.terminate()); workers = []; running = false;
      window.removeEventListener('resize', onResize);
      const rotor = document.getElementById('fanRotor'); if (rotor) rotor.style.animationDuration = '';
    };
  }

  return { screen: screenTest, touchpad: touchpadTest, sound: soundTest, camera: cameraTest, usb: usbTest, cooling: coolingTest, WORKER };
})();
