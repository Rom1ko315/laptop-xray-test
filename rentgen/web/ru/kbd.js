'use strict';
/* Тест клавиатуры: раскладка ноутбука ANSI/ISO, подсветка нажатых, залипшие клавиши,
   одновременные нажатия. Коды — физические (event.code), так что немецкая/русская
   раскладка в Windows не мешает. */

const KBD = (() => {
  const L = (code, label, w = 1, ru = '') => ({ code, label, w, ru });
  const letters = (s, ru) => [...s].map((c, i) => L('Key' + c, c, 1, ru[i]));

  const fRow = [L('Escape', 'Esc')]
    .concat(Array.from({ length: 12 }, (_, i) => L('F' + (i + 1), 'F' + (i + 1))))
    .concat([L('PrintScreen', 'PrtSc'), L('Insert', 'Ins'), L('Delete', 'Del')]);
  const numRow = [L('Backquote', '`', 1, 'Ё')]
    .concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => L('Digit' + n, String(n))))
    .concat([L('Minus', '-'), L('Equal', '='), L('Backspace', '⌫ Backspace', 2), L('Home', 'Home')]);
  const qRow = (iso) => [L('Tab', 'Tab ⇥', 1.5)]
    .concat(letters('QWERTYUIOP', 'ЙЦУКЕНГШЩЗ'))
    .concat([L('BracketLeft', '[', 1, 'Х'), L('BracketRight', ']', 1, 'Ъ')])
    .concat(iso ? [L('Enter', 'Enter', 1.5)] : [L('Backslash', '\\', 1.5)])
    .concat([L('PageUp', 'PgUp')]);
  const aRow = (iso) => [L('CapsLock', 'Caps', 1.75)]
    .concat(letters('ASDFGHJKL', 'ФЫВАПРОЛД'))
    .concat([L('Semicolon', ';', 1, 'Ж'), L('Quote', "'", 1, 'Э')])
    .concat(iso ? [L('Backslash', '#', 1), L('Enter', '', 1.25)] : [L('Enter', 'Enter ⏎', 2.25)])
    .concat([L('PageDown', 'PgDn')]);
  const zRow = (iso) => (iso ? [L('ShiftLeft', 'Shift', 1.25), L('IntlBackslash', '<', 1)] : [L('ShiftLeft', 'Shift ⇧', 2.25)])
    .concat(letters('ZXCVBNM', 'ЯЧСМИТЬ'))
    .concat([L('Comma', ',', 1, 'Б'), L('Period', '.', 1, 'Ю'), L('Slash', '/', 1, '.')])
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
    ['AudioVolumeMute', '🔇 Без звука'], ['AudioVolumeDown', '🔉 Тише'], ['AudioVolumeUp', '🔊 Громче'],
    ['MediaPlayPause', '⏯'], ['MediaTrackPrevious', '⏮'], ['MediaTrackNext', '⏭'], ['MediaStop', '⏹'],
    ['BrowserHome', 'Домой'], ['BrowserSearch', 'Поиск'], ['LaunchMail', 'Почта'], ['LaunchApp2', 'Калькулятор'],
  ];
  const ROW_H = [0.72, 1, 1, 1, 1, 1];   // функциональный ряд у ноутбуков низкий
  const DEAD = new Set(['Fn']);           // Fn обрабатывает контроллер клавиатуры, браузер её не видит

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
  NAMES.Space = 'Пробел'; NAMES.Enter = 'Enter'; NAMES.Backslash = '\\'; NAMES.IntlBackslash = '< (ISO)';
  NUMPAD.forEach(k => { NAMES[k.code] = 'Num ' + k.label; });
  NAMES.NumLock = 'NumLock';
  MEDIA.forEach(([c, l]) => { NAMES[c] = l; });
  const nameOf = code => NAMES[code] || code;

  /* ---------------------------------------------------------------- сам тест */
  function test(main, ctx) {
    const st = ctx.state.kbd || (ctx.state.kbd = { iso: false, numpad: false, pressed: [], excluded: [], media: [], maxSimul: 0 });
    const pressed = new Set(st.pressed);
    const excluded = new Set(st.excluded);
    const media = new Set(st.media);
    const down = new Map();       // code → время нажатия
    let layout = null;
    let lastInfo = '';

    main.innerHTML = `
      <header class="page-head">
        <div><h1>Клавиатура</h1>
        <p class="lead">Нажмите каждую клавишу — она загорится. Для Win, Alt+Tab и Esc включите полноэкранный режим:
        тогда браузер отдаёт тесту даже системные клавиши (выход — удержать Esc).</p></div>
        <div class="head-actions">
          <button class="btn" data-act="fs">⛶ Во весь экран</button>
          <button class="btn ghost" data-act="reset">Сбросить</button>
        </div>
      </header>
      <section class="kbd-wrap card">
        <div class="kbd-top">
          <div class="seg" role="group">
            <button data-lay="ansi">ANSI (US)</button><button data-lay="iso">ISO (EU/RU)</button>
          </div>
          <label class="chk"><input type="checkbox" data-act="numpad"> цифровой блок</label>
          <div class="kbd-count"><b id="kbCount">0</b> из <span id="kbTotal">0</span></div>
        </div>
        <div class="kbd-board" id="kbBoard"></div>
        <div class="kbd-media" id="kbMedia"></div>
        <div class="kbd-info">
          <div><span class="muted">Последняя:</span> <b id="kbLast">—</b></div>
          <div><span class="muted">Зажато сейчас:</span> <b id="kbNow">0</b> · <span class="muted">рекорд одновременных:</span> <b id="kbMax">0</b></div>
          <div class="kbd-warn" id="kbWarn"></div>
        </div>
        <p class="hint">Клавиши, которых нет на этом ноутбуке, отключите щелчком мыши — они не будут считаться.
        Fn браузеру не видна (её обрабатывает сам ноутбук), поэтому она не считается.</p>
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
          <span class="k-l">${ctx.esc(k.label)}</span>${k.ru ? `<span class="k-ru">${k.ru}</span>` : ''}</div>`;
      }).join('');
      mediaBox.innerHTML = '<span class="muted">Мультимедиа (необязательно):</span> ' +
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
      if (e.target && e.target.matches && e.target.matches('input[type="text"], textarea')) return; // пишут заметку
      e.preventDefault();
      e.stopPropagation();
      let code = e.code;
      if (!code) {
        lastInfo = `неизвестная клавиша (keyCode ${e.keyCode})`;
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
        lastInfo = `${nameOf(code)}  ·  ${code}${e.key && e.key.length === 1 ? '  ·  «' + e.key + '»' : ''}`;
      } else {
        // PrintScreen в Windows часто приходит только отпусканием — засчитываем и его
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
        ? `⚠ Зажата дольше 4 секунд: ${stuck.map(nameOf).join(', ')}. Если вы её не держите — клавиша залипла.` : '';
    }, 500);

    function autoText(status) {
      if (!layout) return '';
      const miss = missing();
      const total = testable().size;
      if (status === 'ok') return miss.length ? `Проверено ${total - miss.length} из ${total}` : `Все ${total} клавиш отвечают`;
      return miss.length ? `Не отвечают: ${miss.slice(0, 12).map(nameOf).join(', ')}${miss.length > 12 ? ` и ещё ${miss.length - 12}` : ''}` : '';
    }

    const verdict = ctx.verdict(main.querySelector('#kbVerdict'), 'keyboard', {
      ok: 'Всё работает', warn: 'Есть замечания', fail: 'Неисправна',
      autoText,
      hint: () => {
        if (!layout) return '';
        const miss = missing();
        return miss.length ? `Осталось: ${miss.slice(0, 18).map(nameOf).join(' · ')}${miss.length > 18 ? ' …' : ''}` : 'Все клавиши отозвались ✓';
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
