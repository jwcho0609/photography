// Viewfinder: one photo at a time, framed like a camera viewfinder.
const $ = (s, el = document) => el.querySelector(s);
const pad = (n) => String(n).padStart(3, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const els = {
  albums: $('.albums'),
  meta: $('.meta'),
  views: {
    home: $('.view-home'), photo: $('.view-photo'), sheet: $('.view-sheet'), about: $('.view-about'),
    contact: $('.view-contact'), empty: $('.view-empty'),
  },
  wrap: $('.frame-wrap'), frame: $('.frame'), img: $('.photo'), af: $('.af'),
  shutter: $('.shutter'), caption: $('.caption'),
  ap: $('.ap'), ss: $('.ss'), iso: $('.iso'), fl: $('.fl'), count: $('.count'),
  homeIndex: $('.home-index'), homePhoto: $('.home-photo'), homeFrame: $('.home-frame'),
  homeAlbum: $('.home-album'), homeExp: $('.home-exp'), homeEnter: $('.home-enter'),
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
  buildHome();
  route();
}

// ---------- routing ----------
function route() {
  const [, first, second] = location.hash.split('/');
  let view, album = null, n = 1;
  if (!state.albums.length) view = 'empty';
  else if (!first) view = 'home';
  else if (['about', 'contact'].includes(first)) view = first;
  else if (first === 'sheet') { view = 'sheet'; album = state.album || state.albums[0]; }
  else {
    album = state.albums.find((a) => a.slug === first) || state.albums[0];
    // An album link without a photo number opens its contact sheet first.
    if (album.slug === first && !second) view = 'sheet';
    else { view = 'photo'; n = Math.min(Math.max(parseInt(second, 10) || 1, 1), album.photos.length); }
  }

  // Moving to a different page (or a different album) fades; stepping between
  // photos in the same album keeps the shutter instead.
  const key = `${view}:${album?.slug || ''}`;
  const changed = key !== state.key;
  const swap = () => {
    if (view === 'sheet') return showSheet(album);
    if (view !== 'photo') return show(view);
    const sameAlbum = state.album === album;
    state.album = album;
    show('photo');
    if (!sameAlbum || n - 1 !== state.index || !els.img.src) setPhoto(n - 1, changed || !sameAlbum);
  };
  if (!changed) return swap();
  const wholePage = (view === 'home') !== (state.view === 'home') || !state.key;
  state.key = key;
  fade(swap, wholePage);
}

// Fade the page out, swap what it shows, fade back in.
const FADE_MS = reducedMotion ? 0 : 300;
let fadeToken = 0;
async function fade(swap, wholePage) {
  const token = ++fadeToken;
  const body = document.body;
  body.classList.add('fading');
  if (wholePage) body.classList.add('fading-all');
  if (FADE_MS && state.key && body.dataset.ready) await sleep(FADE_MS);
  if (token !== fadeToken) return;
  swap();
  body.dataset.ready = '1';
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (token === fadeToken) body.classList.remove('fading', 'fading-all');
  }));
}

function show(view) {
  state.view = view;
  stopLinger();
  for (const [k, el] of Object.entries(els.views)) el.hidden = k !== view;
  document.body.classList.toggle('home', view === 'home');
  view === 'home' ? startReel() : stopReel();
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

// ---------- landing ----------
// A slow reel of photos from every album; hovering an album shows its frames.
const home = { reel: [], i: 0, timer: null, hold: null, albumTimer: null };

function buildHome() {
  els.homeIndex.innerHTML = '';
  state.albums.forEach((a, n) => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = `#/${a.slug}`;
    const no = document.createElement('span'); no.className = 'no'; no.textContent = String(n + 1).padStart(2, '0');
    const t = document.createElement('span'); t.textContent = a.title;
    const ct = document.createElement('span'); ct.className = 'ct'; ct.textContent = `${a.photos.length} ${a.photos.length === 1 ? 'frame' : 'frames'}`;
    link.append(no, t, ct);
    // Hovering an album cycles through that album's own frames.
    const preview = () => {
      if (home.hold === a) return;
      home.hold = a;
      mark(link);
      let k = 0;
      const step = () => { showHomePhoto(a, a.photos[k % a.photos.length]); k++; };
      clearInterval(home.albumTimer);
      step();
      if (a.photos.length > 1) home.albumTimer = setInterval(step, 2200);
    };
    const release = () => { home.hold = null; clearInterval(home.albumTimer); mark(null); };
    link.addEventListener('mouseenter', preview);
    link.addEventListener('focus', preview);
    link.addEventListener('mouseleave', release);
    link.addEventListener('blur', release);
    li.append(link);
    els.homeIndex.append(li);
  });
  const mark = (on) => { for (const l of els.homeIndex.querySelectorAll('a')) l.classList.toggle('on', l === on); };

  // Up to 4 photos per album, interleaved, so the reel moves between places.
  const per = state.albums.map((a) => [...a.photos].sort(() => Math.random() - .5).slice(0, 4).map((p) => [a, p]));
  home.reel = [];
  for (let k = 0; k < 4; k++) for (const list of per) if (list[k]) home.reel.push(list[k]);
  home.i = 0;
  if (state.albums[0]) els.homeEnter.href = `#/${state.albums[0].slug}/1`;
}

let homeToken = 0;
async function showHomePhoto(album, p) {
  const token = ++homeToken;
  const img = new Image();
  img.src = p.src;
  const ready = img.decode().catch(() => {});
  if (els.homePhoto.src && !reducedMotion) {
    els.homePhoto.classList.add('fading');
    await Promise.all([ready, sleep(350)]);
  } else await ready;
  if (token !== homeToken) return;
  els.homePhoto.src = p.src;
  els.homePhoto.alt = p.title || p.caption || `${album.title}`;
  const i = album.photos.indexOf(p);
  els.homeFrame.href = `#/${album.slug}/${i + 1}`;
  els.homeAlbum.textContent = album.title;
  els.homeExp.textContent = [p.aperture, p.shutter, p.iso].filter(Boolean).join(' · ');
  els.homePhoto.classList.remove('fading');
}

function startReel() {
  if (!home.reel.length || home.timer) return;
  const step = () => {
    if (home.hold) return;
    const [a, p] = home.reel[home.i % home.reel.length];
    home.i++;
    showHomePhoto(a, p);
  };
  step();
  home.timer = setInterval(step, 4500);
}
function stopReel() { clearInterval(home.timer); clearInterval(home.albumTimer); home.timer = null; home.hold = null; }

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
    // Esc steps back out: linger → photo → its album's contact sheet → landing page.
    if (lingering()) stopLinger();
    else if (state.view === 'photo' && state.album) location.hash = `#/${state.album.slug}`;
    else if (state.view !== 'home') location.hash = '#/';
  }
});
addEventListener('keyup', (e) => { if (e.key === ' ') stopLinger(); });
addEventListener('blur', stopLinger);
addEventListener('hashchange', route);

load();
