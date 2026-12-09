// Viewfinder: one photo at a time, framed like a camera viewfinder.
const $ = (s, el = document) => el.querySelector(s);
const pad = (n) => String(n).padStart(3, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const els = {
  albums: $('.albums'),
  meta: $('.meta'),
  views: {
    photo: $('.view-photo'), sheet: $('.view-sheet'), about: $('.view-about'),
    contact: $('.view-contact'), empty: $('.view-empty'),
  },
  wrap: $('.frame-wrap'), frame: $('.frame'), img: $('.photo'), af: $('.af'),
  shutter: $('.shutter'), caption: $('.caption'),
  ap: $('.ap'), ss: $('.ss'), iso: $('.iso'), fl: $('.fl'), count: $('.count'),
  sheetTitle: $('.sheet-title'), sheetNote: $('.sheet-note'), sheetGrid: $('.sheet-grid'),
};

const state = { albums: [], album: null, index: 0, view: 'photo', busy: false };

// ---------- data ----------
async function load() {
  try {
    const res = await fetch('data/photos.json', { cache: 'no-cache' });
    const data = await res.json();
    state.albums = data.albums.filter((a) => a.photos.length);
  } catch {
    state.albums = [];
  }
  els.albums.innerHTML = '';
  for (const a of state.albums) {
    const link = document.createElement('a');
    link.href = `#/${a.slug}`;
    link.dataset.slug = a.slug;
    link.textContent = a.title;
    els.albums.append(link);
  }
  route();
}

// ---------- routing ----------
function route() {
  const [, first, second] = location.hash.split('/');
  if (!state.albums.length) return show('empty');
  if (['about', 'contact'].includes(first)) return show(first);
  if (first === 'sheet') return showSheet(state.album || state.albums[0]);

  const album = state.albums.find((a) => a.slug === first) || state.albums[0];
  // An album link without a photo number opens its contact sheet first.
  if (album.slug === first && !second) return showSheet(album);
  const n = Math.min(Math.max(parseInt(second, 10) || 1, 1), album.photos.length);
  const sameAlbum = state.album === album;
  state.album = album;
  show('photo');
  if (!sameAlbum || n - 1 !== state.index || !els.img.src) setPhoto(n - 1, !sameAlbum);
}

function show(view) {
  state.view = view;
  stopLinger();
  for (const [k, el] of Object.entries(els.views)) el.hidden = k !== view;
  for (const a of els.albums.children) a.setAttribute('aria-current', String((view === 'photo' || view === 'sheet') && a.dataset.slug === state.album?.slug));
  for (const a of els.meta.children) a.setAttribute('aria-current', String(a.dataset.view === view));
  if (view === 'photo') fit();
}

function setHash(hash) {
  try { history.replaceState(null, '', hash); } catch { /* some embedded viewers block this */ }
}

// ---------- photo ----------
async function setPhoto(i, instant = false) {
  const album = state.album;
  const len = album.photos.length;
  i = (i + len) % len;
  const p = album.photos[i];
  state.index = i;
  setHash(`#/${album.slug}/${i + 1}`);

  const next = new Image();
  next.src = p.src;
  const ready = next.decode().catch(() => {});

  if (!instant && !reducedMotion && els.img.src) {
    els.shutter.classList.add('closed');
    await Promise.all([ready, sleep(150)]);
  } else {
    els.img.classList.add('loading');
    await ready;
  }

  els.img.src = p.src;
  els.af.classList.remove('on');
  els.img.alt = p.title || p.caption || `${album.title}, photo ${i + 1}`;
  fit();
  updateReadout(p, i, len);
  els.img.classList.remove('loading');
  requestAnimationFrame(() => els.shutter.classList.remove('closed'));

  // Warm up the neighbours so the shutter stays snappy.
  for (const d of [1, -1]) new Image().src = album.photos[(i + d + len) % len].src;
}

function updateReadout(p, i, len) {
  const film = !p.aperture && !p.shutter;
  els.ap.textContent = p.aperture || (film ? (p.camera || 'film') : '');
  els.ss.textContent = p.shutter || '';
  els.iso.textContent = p.iso || '';
  els.fl.textContent = p.focal || '';
  els.count.textContent = `${pad(i + 1)} / ${pad(len)}`;

  els.caption.innerHTML = '';
  if (p.title) {
    const where = document.createElement('span');
    where.className = 'where';
    where.textContent = p.title;
    els.caption.append(where);
  }
  if (p.caption) els.caption.append(p.caption);
  els.caption.classList.toggle('has-text', Boolean(p.title || p.caption));
}

// Size the frame to the photo so the viewfinder corners hug its edges.
function fit() {
  const p = state.album?.photos[state.index];
  if (!p || state.view !== 'photo') return;
  const margin = innerWidth < 760 ? 20 : 36;
  const W = els.wrap.clientWidth - margin;
  const H = els.wrap.clientHeight - margin;
  const r = p.w / p.h;
  const w = Math.min(W, H * r);
  els.frame.style.width = `${Math.round(w)}px`;
  els.frame.style.height = `${Math.round(w / r)}px`;
}
new ResizeObserver(fit).observe(els.wrap);

const go = (d) => { if (state.view === 'photo') setPhoto(state.index + d); };

// ---------- linger ----------
function startLinger() { if (state.view === 'photo') document.body.classList.add('lingering'); }
function stopLinger() { document.body.classList.remove('lingering'); }
const lingering = () => document.body.classList.contains('lingering');

// ---------- contact sheet ----------
function showSheet(album) {
  if (album !== state.album) { state.album = album; state.index = -1; }
  els.sheetTitle.textContent = album.title;
  els.sheetNote.textContent = album.note || `${album.photos.length} frames`;
  els.sheetGrid.innerHTML = '';
  album.photos.forEach((p, i) => {
    const a = document.createElement('a');
    a.href = `#/${album.slug}/${i + 1}`;
    a.innerHTML = `<span class="num">▸ ${i + 1}</span>`;
    const img = document.createElement('img');
    img.src = p.thumb;
    img.loading = 'lazy';
    img.alt = p.title || p.caption || `Photo ${i + 1}`;
    a.append(img);
    els.sheetGrid.append(a);
  });
  show('sheet');
  els.sheetGrid.parentElement.scrollTop = 0;
}

// ---------- input ----------
$('.hit.prev').addEventListener('click', (e) => { if (!swallow(e)) go(-1); });
$('.hit.next').addEventListener('click', (e) => { if (!swallow(e)) go(1); });
$('.nav-prev').addEventListener('click', () => go(-1));
$('.nav-next').addEventListener('click', () => go(1));
$('.linger-hint').addEventListener('click', () => (lingering() ? stopLinger() : startLinger()));

// AF point follows the pointer and "locks" on press.
const moveAf = (e) => {
  const r = els.frame.getBoundingClientRect();
  els.af.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
  els.af.classList.add('on');
};
els.frame.addEventListener('pointermove', moveAf);
els.frame.addEventListener('pointerleave', () => els.af.classList.remove('on'));
els.frame.addEventListener('pointerdown', () => els.af.classList.add('lock'));
addEventListener('pointerup', () => els.af.classList.remove('lock'));

// Touch: press and hold to linger, swipe to move.
let holdTimer = null, held = false, startX = 0;
els.frame.addEventListener('pointerdown', (e) => {
  held = false;
  startX = e.clientX;
  if (e.pointerType === 'mouse') return;
  holdTimer = setTimeout(() => { held = true; startLinger(); }, 350);
});
els.frame.addEventListener('pointerup', (e) => {
  clearTimeout(holdTimer);
  if (held) { stopLinger(); return; }
  const dx = e.clientX - startX;
  if (e.pointerType !== 'mouse' && Math.abs(dx) > 50) { held = true; go(dx < 0 ? 1 : -1); }
});
els.frame.addEventListener('pointercancel', () => { clearTimeout(holdTimer); stopLinger(); });
els.frame.addEventListener('contextmenu', (e) => { if (held) e.preventDefault(); });
// After a hold or swipe, ignore the click that follows.
function swallow(e) {
  if (!held) return false;
  held = false;
  e.preventDefault();
  return true;
}

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && state.view === 'photo') {
    e.preventDefault();
    if (!e.repeat) startLinger();
  } else if (e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
  else if (e.key === 'g' && state.album) location.hash = state.view === 'sheet' ? `#/${state.album.slug}/${state.index + 1}` : '#/sheet';
  else if (e.key === 'Escape') {
    if (lingering()) stopLinger();
    else if (state.view !== 'photo' && state.album) location.hash = `#/${state.album.slug}/${state.index + 1}`;
  }
});
addEventListener('keyup', (e) => { if (e.key === ' ') stopLinger(); });
addEventListener('blur', stopLinger);
addEventListener('hashchange', route);

load();
