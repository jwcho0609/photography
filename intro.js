// Opening screen: 조우 (jou), "an unexpected encounter, meeting by chance", written in Joe's own hand.
// The ink is replayed from a screen recording of the writing: the R and G channels of
// assets/jou-time.png hold when each pixel was inked, B holds how much ink is there.
// Once written, each stroke holds a different photo. Meeting a stroke opens it onto that
// photo, developing like a print; lingering lets the photo spill out across the page.
(() => {
  const h = location.hash;
  if (h && h !== '#' && h !== '#/') return; // only greet people arriving at the front door

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.createElement('div');
  root.className = 'intro';
  root.innerHTML = `
    <div class="intro-full"><img alt=""></div>
    <p class="intro-whisper">linger on a stroke</p>
    <div class="intro-wrap">
      <canvas class="intro-ink" role="img" aria-label="조우, handwritten"></canvas>
      <p class="intro-gloss"><b>jou</b> <i>n.</i> — an unexpected encounter, meeting by chance</p>
      <p class="intro-meta"></p>
    </div>
    <p class="intro-hint">every photo here was one · <a href="#/">enter →</a></p>`;
  document.body.append(root);
  document.body.classList.add('intro-open');

  const $ = (s) => root.querySelector(s);
  const ink = $('.intro-ink'), k = ink.getContext('2d');
  const meta = $('.intro-meta'), full = $('.intro-full'), fimg = full.querySelector('img');
  const late = [$('.intro-whisper'), $('.intro-gloss'), $('.intro-hint')];
  const cv = (w, h) => { const o = document.createElement('canvas'); o.width = w; o.height = h; return o; };
  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

  // ---------- leaving ----------
  let alive = true;
  function leave() {
    if (!alive) return;
    alive = false;
    root.classList.add('gone');
    document.body.classList.remove('intro-open');
    removeEventListener('pointermove', meet);
    removeEventListener('pointerdown', meet);
    removeEventListener('keydown', onKey);
    removeEventListener('hashchange', leave);
    setTimeout(() => root.remove(), 900);
    dispatchEvent(new Event('introdone'));
  }
  const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') leave(); };
  addEventListener('keydown', onKey);
  addEventListener('hashchange', leave);
  $('.intro-hint a').addEventListener('click', (e) => { e.preventDefault(); leave(); });

  // ---------- photos ----------
  let PH = [];
  fetch('data/photos.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => {
    for (const a of d.albums) a.photos.forEach((p, i) => PH.push({
      f: p.src, th: p.thumb, album: a.title, slug: a.slug, n: i + 1, cap: p.caption || p.title,
      exp: [p.aperture, p.shutter, p.iso].filter(Boolean).join(' · '),
    }));
  }).catch(() => {});
  const load = (src) => new Promise((res) => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  // Each stroke's photo is drawn once into two canvases the size of the lettering: the full print and a dim,
  // warm latent version. Developing crossfades between them, so nothing is filtered frame by frame.
  // The small thumbnail arrives first; the larger file follows only on screens sharp enough to need it.
  const covers = [];
  function prepCover(s) {
    const j = pics[s], p = PH[j]; covers[s] = null; if (!p) return;
    const paint = (im) => {
      if (!im || pics[s] !== j || !ink.width) return;
      const w = ink.width, h = ink.height, sc = Math.max(w / im.naturalWidth, h / im.naturalHeight);
      const full = cv(w, h), fc = full.getContext('2d');
      fc.drawImage(im, (w - im.naturalWidth * sc) / 2, (h - im.naturalHeight * sc) / 2, im.naturalWidth * sc, im.naturalHeight * sc);
      const latent = cv(w, h), lc = latent.getContext('2d'), d = fc.getImageData(0, 0, w, h), px = d.data;
      for (let i = 0; i < px.length; i += 4) {
        const y = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2], v = 40 + y * 0.45; // flat and dim
        px[i] = v * 1.12; px[i + 1] = v * 0.94; px[i + 2] = v * 0.72;              // under the safelight
      }
      lc.putImageData(d, 0, 0);
      covers[s] = { j, full, latent };
      dirty = true;
    };
    load(p.th).then((im) => {
      paint(im);
      if (ink.getBoundingClientRect().width * (devicePixelRatio || 1) > 700) load(p.f).then(paint);
    });
  }

  // ---------- the writing ----------
  const DUR = 3250, FRONT = 0.035;
  let T, A, out, n, start = null, done = false;
  const src = new Image();
  src.src = 'assets/jou-time.png';
  src.onload = () => {
    ink.width = src.width; ink.height = src.height;
    const o = cv(src.width, src.height), g = o.getContext('2d');
    g.drawImage(src, 0, 0);
    const d = g.getImageData(0, 0, o.width, o.height).data;
    n = o.width * o.height; T = new Float32Array(n); A = new Uint8Array(n);
    let c = 0;
    for (let i = 0; i < n; i++) { T[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 65535; A[i] = d[i * 4 + 2]; if (A[i]) c++; }
    inked = new Uint32Array(c); c = 0;
    for (let i = 0; i < n; i++) if (A[i]) inked[c++] = i;
    out = k.createImageData(o.width, o.height);
    for (let i = 0; i < n; i++) { out.data[i * 4] = 236; out.data[i * 4 + 1] = 230; out.data[i * 4 + 2] = 218; }
    setTimeout(() => (start = performance.now() - (reduced ? DUR * 2 : 0)), reduced ? 0 : 700);
  };
  let inked; // indices of pixels that carry ink, so the writing only touches those
  function draw(p) {
    const dd = out.data;
    for (let q = 0; q < inked.length; q++) { const i = inked[q]; let v = (p - T[i]) / FRONT; v = v < 0 ? 0 : v > 1 ? 1 : v; dd[i * 4 + 3] = A[i] * v; }
    k.putImageData(out, 0, 0);
  }

  // Strokes, from the pauses in the writing: ㅈ (slash and leg), ㅗ, ㅇ, ㅜ with its tail.
  const B = [0, 0.36, 0.54, 0.79, 1.01], NS = B.length - 1;
  let SID, NZ, rim, sharp, masks = [], tmp, tmp2, edge, SINK = [], pics = [], dev = Array(NS).fill(0), glim = Array(NS).fill(0), openS = Array(NS).fill(0);
  let bb = [], dirty = true, wasAny = false, ready = false, blooms = [], cur = -1, shown = '';
  let offSince = null, lastInk = null, stillAt = { x: -999, y: -999 }, stillSince = 0;
  let fullS = -1, fullT0 = 0, fullClose = null, fullAt = { x: 0, y: 0 }, fullR = 0;

  function fresh(s) {
    if (!PH.length) return;
    const used = new Set(pics); let j, tries = 0;
    do j = Math.floor(Math.random() * PH.length); while (used.has(j) && tries++ < 40);
    pics[s] = j; prepCover(s);
  }
  // Paper: layered noise from coarse blots to fine fibres. Openings follow it, so ink bleeds rather than slides.
  function paper(w, h) {
    const o = new Float32Array(w * h); let seed = 9;
    const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [cell, wt] of [[64, 0.45], [24, 0.28], [9, 0.17], [3, 0.1]]) {
      const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2, g = new Float32Array(gw * gh).map(() => R());
      for (let y = 0; y < h; y++) {
        const gy = y / cell, j = gy | 0, fy = gy - j, sy = fy * fy * (3 - 2 * fy);
        for (let x = 0; x < w; x++) {
          const gx = x / cell, i = gx | 0, fx = gx - i, sx = fx * fx * (3 - 2 * fx);
          const a = g[j * gw + i], b = g[j * gw + i + 1], c = g[(j + 1) * gw + i], d = g[(j + 1) * gw + i + 1];
          o[y * w + x] += wt * ((a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
        }
      }
    }
    return o;
  }
  function setup() {
    const w = ink.width, h = ink.height;
    SID = new Uint8Array(n);
    for (let i = 0; i < n; i++) { let s = 0; while (s < NS - 1 && T[i] >= B[s + 1]) s++; SID[i] = s; }
    sharp = cv(w, h); sharp.getContext('2d').drawImage(ink, 0, 0);
    for (let s = 0; s < NS; s++) { const c = cv(w >> 1, h >> 1); c.getContext('2d', { willReadFrequently: true }); masks.push(c); }
    rim = cv(w >> 1, h >> 1); NZ = paper(w >> 1, h >> 1); tmp = cv(w, h); tmp2 = cv(w, h);
    for (let s = 0; s < NS; s++) {
      const c = cv(w, h), g = c.getContext('2d'), d = g.createImageData(w, h);
      for (let i = 0; i < n; i++) if (A[i] && SID[i] === s) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 255; d.data[i * 4 + 3] = A[i]; }
      g.putImageData(d, 0, 0); SINK.push(c); fresh(s);
    }
    edge = cv(w, h);
    const e = edge.getContext('2d'), M = 90;
    e.fillStyle = '#000'; e.fillRect(0, 0, w, h); e.globalCompositeOperation = 'destination-out';
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, 0, M, 0, 0, 0, M, h], [w, 0, w - M, 0, w - M, 0, M, h], [0, 0, 0, M, 0, 0, w, M], [0, h, 0, h - M, 0, h - M, w, M]]) {
      const g = e.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); e.fillStyle = g; e.fillRect(rx, ry, rw, rh);
    }
    ready = true;
  }
  function strokeAt(x, y) {
    const w = ink.width; let best = -1, bd = 1e9;
    for (let dy = -24; dy <= 24; dy += 4) for (let dx = -24; dx <= 24; dx += 4) {
      const X = Math.round(x + dx), Y = Math.round(y + dy);
      if (X < 0 || Y < 0 || X >= w || Y >= ink.height) continue;
      const i = Y * w + X;
      if (A[i] > 150) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = SID[i]; } }
    }
    return best;
  }
  function onStroke(x, y, s) {
    const w = ink.width;
    for (let dy = -28; dy <= 28; dy += 4) for (let dx = -28; dx <= 28; dx += 4) {
      const X = Math.round(x + dx), Y = Math.round(y + dy);
      if (X < 0 || Y < 0 || X >= w || Y >= ink.height) continue;
      const i = Y * w + X;
      if (A[i] > 120 && SID[i] === s) return true;
    }
    return false;
  }
  function setMeta(s, big) {
    const p = PH[pics[s]]; if (!p) return;
    const key = s + '|' + pics[s] + '|' + big; if (key === shown) return; shown = key;
    meta.textContent = '';
    const b = document.createElement('b'); b.textContent = p.cap || p.album;
    meta.append(b, document.createTextNode('  ·  ' + (p.cap ? p.album + '  ·  ' : '') + p.exp));
    if (big) {
      const a = document.createElement('a'); a.href = `#/${p.slug}/${p.n}`; a.textContent = '  ·  step inside →';
      meta.append(a); // following it changes the hash, which closes this screen
    }
  }
  function meet(e) {
    if (!ready) return;
    const r = ink.getBoundingClientRect(), sc = ink.width / r.width;
    const x = (e.clientX - r.left) * sc, y = (e.clientY - r.top) * sc, now = performance.now();
    if (stillSince === Infinity || Math.hypot(e.clientX - stillAt.x, e.clientY - stillAt.y) > 10) { stillAt = { x: e.clientX, y: e.clientY }; stillSince = now; }
    const s = strokeAt(x, y);
    // The spilled photo stays while any of its stroke's ink is under the pointer, even where strokes cross.
    if (fullS >= 0) offSince = onStroke(x, y, fullS) ? null : (offSince ?? now);
    if (s < 0) { lastInk = null; return; }
    cur = s; lastInk = { x, y, s };
    let near = null;
    for (const b of blooms) if (b.s === s && b.close === null && Math.hypot(b.x - x, b.y - y) < 90) { near = b; break; }
    if (near) near.seen = now;
    else if (blooms.length < 30) blooms.push({ x, y, s, t0: now, seen: now, close: null, R: 170 + Math.random() * 80 });
  }
  addEventListener('pointermove', meet);
  addEventListener('pointerdown', meet);

  let fl = 0;
  function fx(now) {
    if (!ready || !PH.length) return;
    if (pics.length < NS) for (let s = 0; s < NS; s++) if (pics[s] == null) fresh(s);
    const dt = fl ? now - fl : 16; fl = now;
    // Lingering: resting on a stroke for a second lets its photo spill out. It stays while the pointer stays on that stroke.
    if (lastInk && fullS < 0 && now - stillSince > 1000) { fullS = lastInk.s; fullT0 = now; fullClose = null; fullAt = { ...stillAt }; fimg.src = PH[pics[fullS]].f; }
    if (fullS >= 0 && fullClose === null && offSince !== null && now - offSince > 250) {
      fullClose = now; offSince = null;
      // The stroke's openings recede with the photo, at the same pace.
      for (const b of blooms) if (b.s === fullS && b.close === null) b.close = now;
    }
    if (fullS >= 0) {
      const D = Math.hypot(innerWidth, innerHeight);
      let R = D * 1.1 * ease((now - fullT0) / 2200);
      if (fullClose !== null) { const c = (now - fullClose) / 900; R = Math.min(R, fullR) * (1 - ease(c)); if (c >= 1) { fullS = -1; R = 0; stillSince = Infinity; /* wait for a fresh linger */ } } else fullR = R;
      const m = `radial-gradient(circle at ${fullAt.x}px ${fullAt.y}px, #000 ${R * 0.55}px, transparent ${R}px)`;
      full.style.webkitMaskImage = full.style.maskImage = m;
      full.classList.toggle('on', fullS >= 0);
    }
    // Each stroke has its own openings, so one stroke's photo never shows through another stroke's ink.
    const w = ink.width, h = ink.height, op = Array(NS).fill(0);
    if (fullS >= 0 && fullClose === null) for (const b of blooms) if (b.s === fullS) b.seen = now;
    if (lastInk) for (const b of blooms) if (b.close === null && b.s === lastInk.s && Math.hypot(b.x - lastInk.x, b.y - lastInk.y) < 110) b.seen = now;
    let moving = false;
    const n0 = blooms.length;
    blooms = blooms.filter((b) => {
      if (b.close === null && now - b.seen > 1300) b.close = now;
      if (b.close !== null && now - b.close >= 900) return false;
      if (b.close !== null || now - b.t0 < 650) moving = true;
      op[b.s] = 1;
      return true;
    });
    if (blooms.length !== n0) moving = true;
    for (let s = 0; s < NS; s++) {
      if (op[s]) { if (dev[s] < 1) { dev[s] = Math.min(1, dev[s] + dt / 1600); dirty = true; } }
      else { if (openS[s]) fresh(s); dev[s] = 0; }
      openS[s] = op[s];
      const target = s === cur && op[s] ? 1 : 0;
      if (Math.abs(target - glim[s]) > 0.005) { glim[s] += (target - glim[s]) * Math.min(1, dt / 450); dirty = true; } else glim[s] = target;
    }
    const any = op.some(Boolean);
    meta.classList.toggle('on', any || fullS >= 0);
    if (cur >= 0 && (any || fullS >= 0)) setMeta(fullS >= 0 ? fullS : cur, fullS >= 0 && fullClose === null && now - fullT0 > 900);
    // Nothing growing, closing or developing: the last frame is still right, so draw nothing.
    if (!moving && !dirty && any === wasAny) return;
    dirty = false; wasAny = any;
    k.globalCompositeOperation = 'source-over'; k.clearRect(0, 0, w, h); k.drawImage(sharp, 0, 0);
    if (!any) return;
    if (moving) {
      for (const c of masks) { const m = c.getContext('2d'); m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, c.width, c.height); m.setTransform(0.5, 0, 0, 0.5, 0, 0); }
      for (const b of blooms) {
        let r = b.R * ease((now - b.t0) / 650);
        if (b.close !== null) r *= 1 - ease((now - b.close) / 900);
        const m = masks[b.s].getContext('2d');
        const g = m.createRadialGradient(b.x, b.y, 0, b.x, b.y, Math.max(1, r));
        g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        m.fillStyle = g; m.beginPath(); m.arc(b.x, b.y, Math.max(1, r), 0, 7); m.fill();
      }
      // Only the area around each stroke's openings is read back and thresholded against the paper.
      const rg = rim.getContext('2d', { willReadFrequently: true }), W2 = rim.width, H2 = rim.height;
      rg.clearRect(0, 0, W2, H2);
      for (let s = 0; s < NS; s++) {
        if (!op[s]) continue;
        let x0 = W2, y0 = H2, x1 = 0, y1 = 0;
        for (const b of blooms) if (b.s === s) { const r = b.R / 2 + 2; x0 = Math.min(x0, b.x / 2 - r); y0 = Math.min(y0, b.y / 2 - r); x1 = Math.max(x1, b.x / 2 + r); y1 = Math.max(y1, b.y / 2 + r); }
        x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); x1 = Math.min(W2, Math.ceil(x1)); y1 = Math.min(H2, Math.ceil(y1));
        const bw = x1 - x0, bh = y1 - y0; if (bw <= 0 || bh <= 0) { bb[s] = null; continue; }
        bb[s] = [x0 * 2, y0 * 2, bw * 2, bh * 2];
        const m = masks[s].getContext('2d', { willReadFrequently: true }); m.setTransform(1, 0, 0, 1, 0, 0);
        const md = m.getImageData(x0, y0, bw, bh), dd = md.data, rd = rg.getImageData(x0, y0, bw, bh), rr = rd.data;
        for (let yy = 0, q = 3; yy < bh; yy++) {
          const row = (y0 + yy) * W2 + x0;
          for (let xx = 0; xx < bw; xx++, q += 4) {
            const a = dd[q]; if (!a) continue;
            const i = row + xx, e = a / 255 - 0.62 * NZ[i] - 0.12, v = e / 0.11;
            dd[q] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255;
            // Tide line: where the ink stops, pigment gathers into a soft, uneven stain on the ink side.
            const t = (e + 0.05) / 0.07, band = Math.exp(-t * t);
            if (band > 0.02) rr[q] = Math.max(rr[q], band * (70 + 60 * NZ[(i * 7) % NZ.length]));
          }
        }
        m.putImageData(md, x0, y0);
        rg.putImageData(rd, x0, y0);
      }
    }
    const t = tmp.getContext('2d'), g2 = tmp2.getContext('2d');
    // All compositing stays inside each stroke's opening box rather than the whole lettering.
    const blit = (ctx, src, r, sw, sh) => ctx.drawImage(src, r[0] * sw, r[1] * sh, r[2] * sw, r[3] * sh, r[0], r[1], r[2], r[3]);
    const box = (r) => [Math.max(0, r[0]), Math.max(0, r[1]), Math.min(w - Math.max(0, r[0]), r[2]), Math.min(h - Math.max(0, r[1]), r[3])];
    let U = null;
    for (let s = 0; s < NS; s++) {
      if (!op[s] || !covers[s] || !bb[s]) continue;
      const r = box(bb[s]); if (r[2] <= 0 || r[3] <= 0) continue;
      U = U ? [Math.min(U[0], r[0]), Math.min(U[1], r[1]), Math.max(U[0] + U[2], r[0] + r[2]) - Math.min(U[0], r[0]), Math.max(U[1] + U[3], r[1] + r[3]) - Math.min(U[1], r[1])] : r.slice();
      // A faint glimpse of the photo around the opening, crossfading when the pointer moves to another stroke.
      if (glim[s] >= 0.01) {
        g2.globalCompositeOperation = 'source-over'; g2.clearRect(...r); blit(g2, covers[s].full, r, 1, 1);
        g2.globalCompositeOperation = 'destination-in'; blit(g2, masks[s], r, 0.5, 0.5); blit(g2, edge, r, 1, 1);
        k.globalCompositeOperation = 'destination-over'; k.globalAlpha = 0.14 * dev[s] * glim[s]; blit(k, tmp2, r, 1, 1); k.globalAlpha = 1; k.globalCompositeOperation = 'source-over';
      }
      // Developing: from the dim, warm latent image under the safelight to the full print.
      const d = ease(dev[s]);
      t.globalCompositeOperation = 'source-over'; t.clearRect(...r);
      if (d < 1) blit(t, covers[s].latent, r, 1, 1);
      t.globalAlpha = d; blit(t, covers[s].full, r, 1, 1); t.globalAlpha = 1;
      t.globalCompositeOperation = 'destination-in'; blit(t, SINK[s], r, 1, 1); blit(t, masks[s], r, 0.5, 0.5);
      blit(k, tmp, r, 1, 1);
    }
    if (U) {
      g2.globalCompositeOperation = 'source-over'; g2.clearRect(...U); g2.fillStyle = 'rgb(196,176,142)'; g2.fillRect(...U);
      g2.globalCompositeOperation = 'destination-in'; blit(g2, sharp, U, 1, 1); blit(g2, rim, U, 0.5, 0.5);
      k.globalAlpha = 0.6; blit(k, tmp2, U, 1, 1); k.globalAlpha = 1;
    }
  }

  function frame(now) {
    if (!alive) return;
    if (T && start !== null && !done) {
      const p = Math.min(1 + FRONT, (now - start) / DUR);
      draw(p);
      if (p >= 1 + FRONT) { done = true; setup(); late.forEach((el, i) => setTimeout(() => el.classList.add('on'), 250 + i * 450)); }
    }
    if (done) fx(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
