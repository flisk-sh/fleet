// The motion of the home page. The page is complete without it: this only plays what the HTML already says.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const me = document.currentScript, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const seen = (el, f, threshold) => { const o = new IntersectionObserver((all) => { if (all.at(-1).isIntersecting) { o.disconnect(); f(); } }, { threshold }); o.observe(el); };

  // ---- first screen: one request after another. A provider that fails hands over to the next one.
  const stage = $('#stage'), rows = $$('.pod', stage);
  if (rows.length) {
    const NS = 'http://www.w3.org/2000/svg', text = JSON.parse(stage.dataset.text);
    const svg = $('.wires', stage), app = $('#app'), key = $('#key'), box = $('#tile'), say = $('#say');
    const names = rows.map((r) => $('b', r).textContent), results = rows.map((r) => $('.r', r));
    const path = (cls = '') => { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', cls); svg.append(p); return p; };
    const line = path(), wires = rows.map(() => path());
    let mark = null, run = 0, taken = false;
    const view = { on: true }, resting = () => document.hidden || !view.on;
    const down = new Set(rows.flatMap((r, i) => (r.classList.contains('bad') ? [i] : [])));

    const draw = () => {
      const o = svg.getBoundingClientRect();
      const at = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, b: r.bottom - o.top, x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2 }; };
      const a = at(app), c = at(box), w = c.r - c.l;
      line.setAttribute('d', `M${a.r} ${a.y}L${c.l + w * 0.2} ${a.y}`);
      rows.forEach((row, i) => {
        const e = at(row);
        if (e.l > c.r - w * 0.3) { const x = c.r - w * 0.2, m = (e.l - x) * 0.55; wires[i].setAttribute('d', `M${x} ${c.y}C${x + m} ${c.y} ${e.l - m} ${e.y} ${e.l} ${e.y}`); }
        else { const x = e.l - 17, y = c.b - w * 0.1; wires[i].setAttribute('d', `M${c.x} ${y}C${c.x} ${y + 46} ${x} ${y + 4} ${x} ${y + 64}L${x} ${e.y - 11}Q${x} ${e.y} ${x + 11} ${e.y}L${e.l} ${e.y}`); }
      });
    };
    const set = (i, cls, word) => { rows[i].className = `pod ${cls}`; results[i].textContent = word; wires[i].setAttribute('class', cls); };
    const speak = (template, name, n) => {
      const [before, after] = template.replace('{n}', n).split('{p}');
      if (after === undefined) { say.textContent = before; return; }
      const b = document.createElement('b'); b.textContent = name; say.replaceChildren(before, b, after);
    };
    const settle = () => {
      const win = rows.findIndex((_, i) => !down.has(i)), end = win < 0 ? rows.length : win;
      rows.forEach((r, i) => { set(i, i < end ? 'bad' : i === win ? 'ok' : '', i < end ? text.fail : i === win ? text.ok : text.idle); r.setAttribute('aria-pressed', down.has(i)); });
      if (win >= 0) svg.append(wires[win]);
      speak(win < 0 ? text.none : win ? text.moved : text.first, names[win], win);
    };
    // A short bright dash that runs along a line.
    const send = (from, live, ms) => new Promise((done) => {
      const n = from.getTotalLength(), d = path('dash'), L = 34, t0 = performance.now();
      d.setAttribute('d', from.getAttribute('d')); d.style.strokeDasharray = `0 ${n}`;
      const step = (now) => {
        const k = Math.min(1, Math.max(0, now - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
        if (k === 1 || !live()) { d.remove(); return done(); }
        d.style.strokeDasharray = `${L} ${n + L}`; d.style.strokeDashoffset = L - e * (n + L); requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const once = async (live) => {
      rows.forEach((r, i) => { set(i, '', ''); r.setAttribute('aria-pressed', taken && down.has(i)); }); speak(text.ask);
      app.classList.add('hit'); await wait(120); app.classList.remove('hit'); key.classList.add('hit');
      await send(line, live, 520); key.classList.remove('hit');
      for (let i = 0; i < rows.length && live(); i++) {
        mark?.kick(); await wait(170); await send(wires[i], live, down.has(i) ? 420 : 620);
        if (!live()) return;
        if (!down.has(i)) break;
        set(i, 'bad', text.fail); await wait(300);
      }
      if (live()) settle();
    };
    // It plays by itself until somebody taps a provider; from then on it only answers the taps.
    const play = async () => {
      const id = ++run, live = () => run === id;
      if (calm.matches) return settle();
      if (taken) return once(live);
      for (let round = 0; round < 12 && live(); round++) {
        while (resting() && live()) await wait(400);
        if (!live()) return;
        const fails = Math.min([1, 2, 0, 3][round % 4], rows.length - 1);
        down.clear(); for (let i = 0; i < fails; i++) down.add(i);
        await once(live); await wait(2600);
      }
    };
    rows.forEach((r, i) => r.addEventListener('click', () => {
      // the first tap starts from what the page shows, not from what the running round still plans
      if (!taken) { taken = true; down.clear(); rows.forEach((x, k) => x.classList.contains('bad') && down.add(k)); }
      say.setAttribute('aria-live', 'polite'); down.has(i) ? down.delete(i) : down.add(i); void play();
    }));
    box.addEventListener('click', () => void play());
    new IntersectionObserver((all) => { view.on = all.at(-1).isIntersecting; }).observe(stage);
    new ResizeObserver(draw).observe(stage); void document.fonts?.ready.then(draw);
    draw(); settle(); void play();

    // The solid mark is 150 KB of script, so it comes after the page and never for somebody who saves data.
    const load = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
    const solid = async () => {
      if (navigator.connection?.saveData) return;
      try {
        await load(me.dataset.three); await load(me.dataset.mark);
        const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true');
        box.append(canvas); mark = fleetMark(canvas, calm);
        if (mark) box.classList.add('live'); else canvas.remove();
      } catch { /* the flat mark stays */ }
    };
    if (document.readyState === 'complete') void solid(); else addEventListener('load', () => void solid());
  }

  // ---- the race, at its real speed
  const board = $('#lanes');
  if (board) {
    const total = Number(board.dataset.total), clock = $('#clock'), again = $('#again'), lanes = $$('.lane', board).map((el) => ({ el, end: Number(el.dataset.end), bar: $('.track>div', el) }));
    let run = 0;
    const at = (ms) => {
      clock.textContent = `${(ms / 1000).toFixed(1)} s`;
      for (const l of lanes) { l.bar.style.clipPath = ms < total ? `inset(0 ${100 - (ms / total) * 100}% 0 0)` : ''; l.el.classList.toggle('run', ms < l.end); }
    };
    const play = () => {
      const id = ++run, t0 = performance.now();
      if (calm.matches) return at(total);
      const step = (now) => { if (run !== id) return; const ms = Math.min(total, Math.max(0, now - t0)); at(ms); if (ms < total) requestAnimationFrame(step); };
      at(0); requestAnimationFrame(step);
    };
    again.hidden = calm.matches; again.addEventListener('click', play); seen(board, play, 0.4);
  }

  // ---- the keys an agent does not need are crossed out
  const duo = $('.duo');
  if (duo && !calm.matches) { duo.classList.add('wait'); seen(duo, () => duo.classList.remove('wait'), 0.35); }

  // ---- the calls, one tab each
  const calls = $('#calls');
  if (calls) {
    const panels = $$('.call', calls), bar = document.createElement('div');
    bar.className = 'tabs'; bar.setAttribute('role', 'tablist');
    const tabs = panels.map((p, i) => {
      const b = document.createElement('button');
      p.id ||= `call-${i}`; b.type = 'button'; b.id = `${p.id}-tab`; b.textContent = p.dataset.name;
      b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', p.id); p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', b.id);
      b.addEventListener('click', () => pick(i));
      b.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = (i + d + panels.length) % panels.length; pick(n); tabs[n].focus(); } });
      bar.append(b); return b;
    });
    const pick = (n) => panels.forEach((p, i) => { p.hidden = i !== n; tabs[i].setAttribute('aria-selected', i === n); tabs[i].tabIndex = i === n ? 0 : -1; });
    const byHash = () => { if (location.hash === '#mcp') { pick(panels.length - 1); calls.scrollIntoView({ block: 'center' }); } };
    calls.classList.add('on'); calls.prepend(bar); pick(0); byHash(); addEventListener('hashchange', byHash);
  }
})();
