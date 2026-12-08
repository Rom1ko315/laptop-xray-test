'use strict';
/* Keyboard test: ANSI/ISO laptop layout, highlight pressed keys, stuck keys,
   simultaneous presses. Codes are physical (event.code), so a non-US
   layout in Windows does not get in the way. */

const KBD = (() => {
  const L = (code, label, w = 1, sub = '') => ({ code, label, w, sub });
  const letters = s => [...s].map(c => L('Key' + c, c));

  const fRow = [L('Escape', 'Esc')]
    .concat(Array.from({ length: 12 }, (_, i) => L('F' + (i + 1), 'F' + (i + 1))))
    .concat([L('PrintScreen', 'PrtSc'), L('Insert', 'Ins'), L('Delete', 'Del')]);
  const numRow = [L('Backquote', '`')]
    .concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => L('Digit' + n, String(n))))
    .concat([L('Minus', '-'), L('Equal', '='), L('Backspace', '⌫ Backspace', 2), L('Home', 'Home')]);
  const qRow = (iso) => [L('Tab', 'Tab ⇥', 1.5)]
    .concat(letters('QWERTYUIOP'))
    .concat([L('BracketLeft', '['), L('BracketRight', ']')])
    .concat(iso ? [L('Enter', 'Enter', 1.5)] : [L('Backslash', '\\', 1.5)])
    .concat([L('PageUp', 'PgUp')]);
  const aRow = (iso) => [L('CapsLock', 'Caps', 1.75)]
    .concat(letters('ASDFGHJKL'))
    .concat([L('Semicolon', ';'), L('Quote', "'")])
    .concat(iso ? [L('Backslash', '#', 1), L('Enter', '', 1.25)] : [L('Enter', 'Enter ⏎', 2.25)])
    .concat([L('PageDown', 'PgDn')]);
  const zRow = (iso) => (iso ? [L('ShiftLeft', 'Shift', 1.25), L('IntlBackslash', '<', 1)] : [L('ShiftLeft', 'Shift ⇧', 2.25)])
    .concat(letters('ZXCVBNM'))
    .concat([L('Comma', ','), L('Period', '.'), L('Slash', '/')])
    .concat([L('ShiftRight', 'Shift', 1.75), L('ArrowUp', '↑'), L('End', 'End')]);
  const bRow = [L('ControlLeft', 'Ctrl', 1.25), L('Fn', 'Fn', 1), L('MetaLeft', '⊞ Win', 1.25), L('AltLeft', 'Alt', 1.25),
    L('Space', '', 4.75), L('AltRight', 'Alt Gr', 1.25), L('ContextMenu', '☰', 1), L('ControlRight', 'Ctrl', 1.25),
    L('ArrowLeft', '←'), L('ArrowDown', '↓'), L('ArrowRight', '→')];

  const NUMPAD = [
    { code: 'NumLock', label: 'Num', x: 0, y: 1, w: 1, h: 1 }, { code: 'NumpadDivide', label: '/', x: 1, y: 1 },
    { code: 'NumpadMultiply', label: '*', x: 2, y: 1 }, { code: 'NumpadSubtract', label: '−', x: 3, y: 1 },
    { code: 'Numpad7', label: '7', x: 0, y: 2 }, { code: 'Numpad8', label: '8', x: 1, y: 2 }, { code: 'Numpad9', label: '9', x: 2, y: 2 },
    { code: 'NumpadAdd', label: '+', x: 3, y: 2, h: 2 },
    { code: 'Numpad4', label: '4', x: 0, y: 3 }, { code: 'Numpad5', label: '5', x: 1, y: 3 }, { code: 'Numpad6', label: '6', x: 2, y: 3 },
    { code: 'Numpad1', label: '1', x: 0, y: 4 }, { code: 'Numpad2', label: '2', x: 1, y: 4 }, { code: 'Numpad3', label: '3', x: 2, y: 4 },
    { code: 'NumpadEnter', label: '⏎', x: 3, y: 4, h: 2 },
    { code: 'Numpad0', label: '0', x: 0, y: 5, w: 2 }, { code: 'NumpadDecimal', label: '.', x: 2, y: 5 },
  ];
  const MEDIA = [
    ['AudioVolumeMute', '🔇 Mute'], ['AudioVolumeDown', '🔉 Vol −'], ['AudioVolumeUp', '🔊 Vol +'],
    ['MediaPlayPause', '⏯'], ['MediaTrackPrevious', '⏮'], ['MediaTrackNext', '⏭'], ['MediaStop', '⏹'],
    ['BrowserHome', 'Home'], ['BrowserSearch', 'Search'], ['LaunchMail', 'Mail'], ['LaunchApp2', 'Calculator'],
  ];
  const ROW_H = [0.72, 1, 1, 1, 1, 1];   // the function row is short on laptops
  const DEAD = new Set(['Fn']);           // Fn is handled by the keyboard controller; the browser never sees it

  function build(iso, numpad) {
    const rows = [fRow, numRow, qRow(iso), aRow(iso), zRow(iso), bRow];
    const keys = [];
    let y = 0;
    const rowY = [];
    rows.forEach((row, r) => {
      rowY[r] = y;
      let x = 0;
      row.forEach(k => {
        const key = { ...k, x, y, h: ROW_H[r] };
        if (iso && k.code === 'Enter') {
          key.part = r === 2 ? 'top' : 'bot';
        }
        keys.push(key);
        x += k.w;
      });
      y += ROW_H[r];
    });
    if (numpad) {
      NUMPAD.forEach(k => keys.push({ ...k, w: k.w || 1, h: k.h || 1, x: 16.35 + k.x, y: rowY[k.y] + 0, pad: true }));
    }
    return { keys, width: numpad ? 20.35 : 16, height: y };
  }

  const NAMES = {};
  [fRow, numRow, qRow(false), aRow(false), zRow(false), zRow(true), bRow].flat().forEach(k => {
    NAMES[k.code] = (k.label || '').replace(/[⌫⇥⏎⇧⊞]\s?/g, '').trim() || k.code;
  });
  NAMES.Space = 'Space'; NAMES.Enter = 'Enter'; NAMES.Backslash = '\\'; NAMES.IntlBackslash = '< (ISO)';
  NUMPAD.forEach(k => { NAMES[k.code] = 'Num ' + k.label; });
  NAMES.NumLock = 'NumLock';
  MEDIA.forEach(([c, l]) => { NAMES[c] = l; });
  const nameOf = code => NAMES[code] || code;

  /* ---------------------------------------------------------------- the test itself */
  function test(main, ctx) {
    const st = ctx.state.kbd || (ctx.state.kbd = { iso: false, numpad: false, pressed: [], excluded: [], media: [], maxSimul: 0 });
    const pressed = new Set(st.pressed);
    const excluded = new Set(st.excluded);
    const media = new Set(st.media);
    const down = new Map();       // code → press time
    let layout = null;
    let lastInfo = '';

    main.innerHTML = `
      <header class="page-head">
        <div><h1>Keyboard</h1>
        <p class="lead">Press every key — it lights up. For Win, Alt+Tab and Esc, go full-screen:
        then the browser hands even the system keys to the test (exit — hold Esc).</p></div>
        <div class="head-actions">
          <button class="btn" data-act="fs">⛶ Full screen</button>
          <button class="btn ghost" data-act="reset">Reset</button>
        </div>
      </header>
      <section class="kbd-wrap card">
        <div class="kbd-top">
          <div class="seg" role="group">
            <button data-lay="ansi">ANSI (US)</button><button data-lay="iso">ISO (EU)</button>
          </div>
          <label class="chk"><input type="checkbox" data-act="numpad"> numeric keypad</label>
          <div class="kbd-count"><b id="kbCount">0</b> of <span id="kbTotal">0</span></div>
        </div>
        <div class="kbd-board" id="kbBoard"></div>
        <div class="kbd-media" id="kbMedia"></div>
        <div class="kbd-info">
          <div><span class="muted">Last:</span> <b id="kbLast">—</b></div>
          <div><span class="muted">Held now:</span> <b id="kbNow">0</b> · <span class="muted">simultaneous record:</span> <b id="kbMax">0</b></div>
          <div class="kbd-warn" id="kbWarn"></div>
        </div>
        <p class="hint">Keys this laptop does not have — switch them off with a mouse click, and they will not be counted.
        Fn is invisible to the browser (the laptop handles it), so it is not counted.</p>
      </section>
      <div id="kbVerdict"></div>`;

    const board = main.querySelector('#kbBoard');
    const mediaBox = main.querySelector('#kbMedia');

    function testable() {
      const set = new Set();
      layout.keys.forEach(k => { if (!DEAD.has(k.code) && !excluded.has(k.code)) set.add(k.code); });
      return set;
    }
    function missing() { return [...testable()].filter(c => !pressed.has(c)); }

    function render() {
      layout = build(st.iso, st.numpad);
      main.querySelectorAll('[data-lay]').forEach(b => b.classList.toggle('on', (b.dataset.lay === 'iso') === st.iso));
      main.querySelector('[data-act="numpad"]').checked = st.numpad;
      board.style.setProperty('--cols', layout.width);
      board.style.setProperty('--rows', layout.height);
      board.innerHTML = layout.keys.map(k => {
        const cls = ['key'];
        if (DEAD.has(k.code)) cls.push('dead');
        if (k.part) cls.push('enter-' + k.part);
        if (k.code === 'Space') cls.push('space');
        return `<div class="${cls.join(' ')}" data-code="${k.code}" style="--x:${k.x};--y:${k.y};--w:${k.w};--h:${k.h}">
          <span class="k-l">${ctx.esc(k.label)}</span>${k.sub ? `<span class="k-ru">${k.sub}</span>` : ''}</div>`;
      }).join('');
      mediaBox.innerHTML = '<span class="muted">Media (optional):</span> ' +
        MEDIA.map(([c, l]) => `<span class="mkey" data-code="${c}">${l}</span>`).join('');
      paint();
    }

    function paint() {
      board.querySelectorAll('.key').forEach(el => {
        const c = el.dataset.code;
        el.classList.toggle('done', pressed.has(c));
        el.classList.toggle('down', down.has(c));
        el.classList.toggle('off', excluded.has(c));
      });
      mediaBox.querySelectorAll('.mkey').forEach(el => el.classList.toggle('done', media.has(el.dataset.code)));
      const total = testable().size;
      const got = [...testable()].filter(c => pressed.has(c)).length;
      main.querySelector('#kbCount').textContent = got;
      main.querySelector('#kbTotal').textContent = total;
      main.querySelector('#kbNow').textContent = down.size;
      main.querySelector('#kbMax').textContent = st.maxSimul;
      main.querySelector('#kbLast').textContent = lastInfo || '—';
      st.pressed = [...pressed]; st.excluded = [...excluded]; st.media = [...media];
      verdict.refresh();
      if (got === total && total > 0) ctx.suggest('keyboard', 'ok', autoText('ok'));
    }

    function flash(code) {
      const el = board.querySelector(`.key[data-code="${CSS.escape(code)}"]`);
      if (!el) return;
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    }

    function onKey(e) {
      const isDown = e.type === 'keydown';
      if (e.target && e.target.matches && e.target.matches('input[type="text"], textarea')) return; // typing a note
      e.preventDefault();
      e.stopPropagation();
      let code = e.code;
      if (!code) {
        lastInfo = `unknown key (keyCode ${e.keyCode})`;
        paint();
        return;
      }
      if (code === 'IntlBackslash' && !st.iso) { st.iso = true; render(); }
      if ((code.startsWith('Numpad') || code === 'NumLock') && !st.numpad) { st.numpad = true; render(); }
      if (MEDIA.some(m => m[0] === code)) media.add(code);
      if (isDown) {
        if (!down.has(code)) down.set(code, performance.now());
        pressed.add(code);
        excluded.delete(code);
        st.maxSimul = Math.max(st.maxSimul, down.size);
        flash(code);
        lastInfo = `${nameOf(code)}  ·  ${code}${e.key && e.key.length === 1 ? '  ·  "' + e.key + '"' : ''}`;
      } else {
        // PrintScreen in Windows often arrives only on release — count that too
        pressed.add(code);
        down.delete(code);
        if (code === 'PrintScreen') flash(code);
      }
      paint();
    }
    function onBlur() { down.clear(); paint(); }

    const stuckTimer = setInterval(() => {
      if (!main.querySelector('#kbWarn')) { clearInterval(stuckTimer); return; }
      const now = performance.now();
      const stuck = [...down.entries()].filter(([, t]) => now - t > 4000).map(([c]) => c);
      board.querySelectorAll('.key').forEach(el => el.classList.toggle('stuck', stuck.includes(el.dataset.code)));
      main.querySelector('#kbWarn').textContent = stuck.length
        ? `⚠ Held longer than 4 seconds: ${stuck.map(nameOf).join(', ')}. If you are not holding it — the key is stuck.` : '';
    }, 500);

    function autoText(status) {
      if (!layout) return '';
      const miss = missing();
      const total = testable().size;
      if (status === 'ok') return miss.length ? `Checked ${total - miss.length} of ${total}` : `All ${total} keys respond`;
      return miss.length ? `No response: ${miss.slice(0, 12).map(nameOf).join(', ')}${miss.length > 12 ? ` and ${miss.length - 12} more` : ''}` : '';
    }

    const verdict = ctx.verdict(main.querySelector('#kbVerdict'), 'keyboard', {
      ok: 'All works', warn: 'Some issues', fail: 'Faulty',
      autoText,
      hint: () => {
        if (!layout) return '';
        const miss = missing();
        return miss.length ? `Left: ${miss.slice(0, 18).map(nameOf).join(' · ')}${miss.length > 18 ? ' …' : ''}` : 'All keys responded ✓';
      },
    });

    main.addEventListener('click', e => {
      const t = e.target.closest('[data-act],[data-lay],.key');
      if (!t) return;
      if (t.dataset.lay) { st.iso = t.dataset.lay === 'iso'; render(); return; }
      if (t.dataset.act === 'numpad') { st.numpad = t.checked; render(); return; }
      if (t.dataset.act === 'reset') { pressed.clear(); excluded.clear(); media.clear(); st.maxSimul = 0; lastInfo = ''; ctx.unsuggest('keyboard'); paint(); return; }
      if (t.dataset.act === 'fs') {
        const el = document.documentElement;
        (el.requestFullscreen ? el.requestFullscreen() : Promise.reject()).then(() => {
          if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(() => {});
        }).catch(() => {});
        return;
      }
      if (t.classList.contains('key')) {
        const c = t.dataset.code;
        if (DEAD.has(c) || pressed.has(c)) return;
        excluded.has(c) ? excluded.delete(c) : excluded.add(c);
        paint();
      }
    });

    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('blur', onBlur);
    render();

    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('blur', onBlur);
      clearInterval(stuckTimer);
      if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }

  return { test, nameOf };
})();
