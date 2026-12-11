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
    contact: $('.view-contact'), empty: $('.view-empty'), albums: $('.view-albums'), map: $('.view-map'),
  },
  wrap: $('.frame-wrap'), frame: $('.frame'), img: $('.photo'), af: $('.af'),
  shutter: $('.shutter'), caption: $('.caption'),
  ap: $('.ap'), ss: $('.ss'), iso: $('.iso'), fl: $('.fl'), count: $('.count'),
  homeIndex: $('.home-index'), homePhoto: $('.home-photo'), homeFrame: $('.home-frame'),
  homeAlbum: $('.home-album'), homeExp: $('.home-exp'), homeEnter: $('.home-enter'),
  allAlbums: $('.all-albums'), albumsList: $('.albums-list'),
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
  const marker = document.createElement('span');
  marker.className = 'albums-marker'; marker.setAttribute('aria-hidden', 'true'); marker.textContent = '▸';
  els.albums.append(marker);
  new ResizeObserver(() => moveMarker(true)).observe(els.albums);
  buildHome();
  buildAlbums();
  buildMap();
  route();
}

// ---------- routing ----------
function route() {
  const [, first, second] = location.hash.split('/');
  let view, album = null, n = 1;
  if (!state.albums.length) view = 'empty';
  else if (!first) view = 'home';
  else if (['about', 'contact', 'albums', 'map'].includes(first)) view = first;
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
  resetZoom();
  for (const [k, el] of Object.entries(els.views)) el.hidden = k !== view;
  document.body.classList.toggle('home', view === 'home');
  view === 'home' ? startReel() : stopReel();
  for (const a of els.albums.querySelectorAll('a')) a.setAttribute('aria-current', String((view === 'photo' || view === 'sheet') && a.dataset.slug === state.album?.slug));
  moveMarker();
  for (const a of els.meta.children) a.setAttribute('aria-current', String(a.dataset.view === view));
  els.allAlbums.setAttribute('aria-current', String(view === 'albums'));
  if (view === 'albums') els.views.albums.scrollTop = 0;
  if (view === 'photo') fit();
}

function setHash(hash) {
  try { history.replaceState(null, '', hash); } catch { /* some embedded viewers block this */ }
}

// The sidebar arrow glides to the selected album (it appears in place the first time).
function moveMarker(snap = false) {
  const m = els.albums.querySelector('.albums-marker');
  const cur = els.albums.querySelector('a[aria-current="true"]');
  if (!m) return;
  if (!cur) { m.classList.remove('on'); return; }
  const first = !m.classList.contains('on');
  m.classList.toggle('snap', snap || first);
  // Line it up with the first line of the album's name.
  const lh = parseFloat(getComputedStyle(cur).lineHeight) || cur.offsetHeight;
  m.style.transform = `translate(${cur.offsetLeft}px, ${cur.offsetTop + (Math.min(lh, cur.offsetHeight) - m.offsetHeight) / 2}px)`;
  void m.offsetWidth;
  m.classList.add('on');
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

  resetZoom();
  delete els.img.dataset.zoomed;
  // If the new photo has a different shape, let the corners slide to it
  // while the shutter is still closed, then open onto the new frame.
  const moved = fit(!instant && !reducedMotion);
  if (moved) await sleep(620);
  els.img.src = p.src;
  els.af.classList.remove('on');
  els.img.alt = p.title || p.caption || `${album.title}, photo ${i + 1}`;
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
// Returns true when the frame changes size with a slide.
function fit(animate = false) {
  const p = state.album?.photos[state.index];
  if (!p || state.view !== 'photo') return false;
  const margin = innerWidth < 760 ? 20 : 36;
  const W = els.wrap.clientWidth - margin;
  const H = els.wrap.clientHeight - margin;
  const r = p.w / p.h;
  const w = Math.round(Math.min(W, H * r)), h = Math.round(w / r);
  return size(els.frame, w, h, animate);
}
function size(el, w, h, animate) {
  const ow = parseFloat(el.style.width) || 0, oh = parseFloat(el.style.height) || 0;
  const moved = animate && ow > 0 && (Math.abs(ow - w) > 2 || Math.abs(oh - h) > 2);
  el.classList.toggle('snap', !moved);
  if (!moved) void el.offsetWidth;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  return moved;
}
new ResizeObserver(() => { fit(); homeFit(); }).observe(els.wrap);
new ResizeObserver(() => homeFit()).observe(els.homeFrame.parentElement);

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

// Size the landing frame to the photo's shape so its corners can slide.
function homeFit(animate = false) {
  const p = home.photo;
  if (!p || state.view !== 'home') return false;
  const W = els.homeFrame.parentElement.clientWidth;
  const H = innerHeight * (innerWidth < 760 ? .52 : .66);
  const r = p.w / p.h;
  const w = Math.round(Math.min(W, H * r)), h = Math.round(w / r);
  return size(els.homeFrame, w, h, animate);
}

// Where each album was made, for the map behind the landing page.
// An album can also set "place": [lat, lon] in its album.json.
const PLACES = {
  'peru': [-13.53, -71.97], 'cusco': [-13.53, -71.97], 'hong-kong': [22.32, 114.17], 'tokyo': [35.68, 139.69],
  'kyoto': [35.01, 135.77], 'osaka': [34.69, 135.5], 'seoul': [37.57, 126.98], 'los-angeles': [34.05, -118.24],
  'new-york': [40.71, -74.01], 'sequoia': [36.49, -118.57], 'yosemite': [37.75, -119.59], 'san-francisco': [37.77, -122.42],
  'paris': [48.86, 2.35], 'london': [51.51, -0.13], 'taipei': [25.03, 121.57], 'busan': [35.18, 129.08],
};
const placeOf = (a) => a.place || Object.entries(PLACES).find(([k]) => a.slug.includes(k))?.[1] || null;
const els2 = { mapInner: $('.map-inner'), pin: $('.pin') };
function pinTo(album) {
  const ll = album && placeOf(album);
  const moved = home.at !== album;
  home.at = album;
  if (!ll) { els2.pin.classList.remove('on'); return; }
  const place = () => {
    if (home.at !== album) return;
    const [lat, lon] = ll;
    const fx = (lon + 180) / 360, fy = (84 - lat) / 142; // matches assets/world.svg
    els2.pin.style.setProperty('--px', `${fx * 100}%`);
    els2.pin.style.setProperty('--py', `${fy * 100}%`);
    // On narrow screens the map is wider than the screen: pan so the pin stays in view.
    const w = els2.mapInner.offsetWidth, vw = innerWidth;
    const off = w > vw * 1.2 ? Math.max(-(w - vw) / 2, Math.min((w - vw) / 2, (0.5 - fx) * w)) : 0;
    els2.mapInner.style.setProperty('--mx', `${Math.round(off)}px`);
    // On phones the photo sits on top: slide the map so the pin shows just below it.
    let offY = 0;
    if (innerWidth < 760) {
      const h = els2.mapInner.offsetHeight;
      const want = els.homeFrame.parentElement.getBoundingClientRect().bottom + 34;
      offY = want - (innerHeight / 2 - h / 2 + fy * h);
    }
    els2.mapInner.style.setProperty('--my', `${Math.round(offY)}px`);
    els2.pin.classList.add('on');
  };
  // A new place: fade the pin out, move it while hidden, fade it back in.
  if (moved && els2.pin.classList.contains('on') && !reducedMotion) {
    els2.pin.classList.remove('on');
    clearTimeout(home.pinTimer);
    home.pinTimer = setTimeout(place, 600);
  } else place();
}
$('.view-home').addEventListener('scroll', () => { if (innerWidth < 760 && home.at) pinTo(home.at); }, { passive: true });
addEventListener('resize', () => home.at && pinTo(home.at));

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
  home.photo = p;
  if (homeFit(!reducedMotion && els.homePhoto.src)) {
    await sleep(620);
    if (token !== homeToken) return;
  }
  els.homePhoto.src = p.src;
  pinTo(album);
  els.homePhoto.alt = p.title || p.caption || `${album.title}`;
  const i = album.photos.indexOf(p);
  // The photo on screen and "enter the viewfinder" both lead to this frame.
  els.homeFrame.href = els.homeEnter.href = `#/${album.slug}/${i + 1}`;
  els.homeAlbum.textContent = album.title;
  els.homeExp.textContent = [p.aperture, p.shutter, p.iso].filter(Boolean).join(' · ');
  els.homePhoto.classList.remove('fading');
}

function startReel() {
  if (!home.reel.length || home.timer) return;
  // While the opening screen is up, the album page underneath waits, so its photos don't compete for the connection.
  if (document.body.classList.contains('intro-open')) {
    addEventListener('introdone', () => { if (state.view === 'home') startReel(); }, { once: true });
    return;
  }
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

// ---------- all albums: every contact sheet, stacked ----------
function buildAlbums() {
  els.albumsList.innerHTML = '';
  state.albums.forEach((album, n) => {
    const sec = document.createElement('section');
    sec.className = 'albums-item';
    const head = document.createElement('header');
    head.className = 'sheet-head';
    const no = document.createElement('span'); no.className = 'albums-no'; no.textContent = String(n + 1).padStart(2, '0');
    const title = document.createElement('a'); title.className = 'sheet-title'; title.href = `#/${album.slug}`; title.textContent = album.title;
    const note = document.createElement('p'); note.className = 'sheet-note'; note.textContent = album.note || `${album.photos.length} ${album.photos.length === 1 ? 'frame' : 'frames'}`;
    head.append(no, title, note);
    const grid = document.createElement('div');
    grid.className = 'sheet-grid albums-grid';
    album.photos.forEach((p, i) => {
      const a = document.createElement('a');
      a.href = `#/${album.slug}/${i + 1}`;
      const num = document.createElement('span'); num.className = 'num'; num.textContent = `▸ ${i + 1}`;
      const img = document.createElement('img');
      img.src = p.thumb; img.loading = 'lazy'; img.alt = p.title || p.caption || `${album.title}, photo ${i + 1}`;
      a.append(num, img);
      grid.append(a);
    });
    // One sliding row per album; "open" lays the whole sheet out.
    const tools = document.createElement('div'); tools.className = 'strip-tools';
    const mk = (cls, label, txt) => { const b = document.createElement('button'); b.className = cls; b.type = 'button'; b.setAttribute('aria-label', label); b.textContent = txt; tools.append(b); return b; };
    const prev = mk('strip-prev', 'Slide left', '←');
    const next = mk('strip-next', 'Slide right', '→');
    const open = mk('strip-open', 'Show every frame', 'open');
    head.append(tools);
    const by = (d) => grid.scrollBy({ left: d * grid.clientWidth * .8, behavior: reducedMotion ? 'auto' : 'smooth' });
    prev.addEventListener('click', () => by(-1));
    next.addEventListener('click', () => by(1));
    const ends = () => {
      const max = grid.scrollWidth - grid.clientWidth;
      const opened = sec.classList.contains('open');
      sec.classList.toggle('fits', max < 4 && !opened);
      prev.disabled = opened || grid.scrollLeft < 4;
      next.disabled = opened || grid.scrollLeft > max - 4;
      sec.classList.toggle('more-r', !opened && grid.scrollLeft < max - 4);
      sec.classList.toggle('more-l', !opened && grid.scrollLeft > 4);
    };
    open.addEventListener('click', () => {
      const o = sec.classList.toggle('open');
      open.textContent = o ? 'close' : 'open';
      open.setAttribute('aria-expanded', o);
      if (!o) { grid.scrollLeft = 0; if (sec.getBoundingClientRect().top < 0) sec.scrollIntoView({ block: 'start' }); }
      ends();
    });
    grid.addEventListener('scroll', ends, { passive: true });
    new ResizeObserver(ends).observe(grid);
    sec.append(head, grid);
    els.albumsList.append(sec);
  });
}

// ---------- about: the name in three spellings ----------
(() => {
  const box = $('.name-cycle'); if (!box) return;
  const words = ['Joe', '조우', 'Jou'];
  let i = 0, timer = null;
  const widthOf = (w) => { const m = document.createElement('span'); m.textContent = w; m.style.cssText = 'position:absolute;visibility:hidden'; box.append(m); const x = m.getBoundingClientRect().width; m.remove(); return x; };
  // The old spelling drifts up and out while the new one rises in, and the sentence eases to the new width.
  const next = () => {
    if (!box.offsetWidth) return; // the about page isn't showing
    i = (i + 1) % words.length;
    const old = box.querySelector('span:not(.out)');
    box.style.width = `${box.getBoundingClientRect().width}px`;
    const neu = document.createElement('span'); neu.textContent = words[i]; neu.className = 'in';
    box.append(neu);
    void neu.offsetWidth;
    box.style.width = `${widthOf(words[i])}px`;
    old.classList.add('out'); neu.classList.remove('in');
    box.setAttribute('aria-label', words[i]);
    setTimeout(() => old.remove(), 950);
  };
  const run = () => { clearInterval(timer); if (!reducedMotion) timer = setInterval(next, 3000); };
  // Hover or tap moves it along at once.
  box.addEventListener('pointerenter', () => { next(); run(); });
  box.addEventListener('click', () => { next(); run(); });
  run();
})();

// ---------- map: every album where it was made ----------
function buildMap() {
  const pins = $('.map-pins'), list = $('.map-list'); pins.innerHTML = list.innerHTML = '';
  const placed = state.albums.map((a) => [a, placeOf(a)]).filter(([, ll]) => ll);
  const n = placed.reduce((s, [a]) => s + a.photos.length, 0);
  $('.map-note').textContent = `${placed.length} places · ${n} frames`;
  placed.forEach(([a, [lat, lon]], k) => {
    const pin = document.createElement('a');
    pin.className = 'map-pin'; pin.href = `#/${a.slug}`;
    pin.style.left = `${(lon + 180) / 360 * 100}%`;
    pin.style.top = `${(84 - lat) / 142 * 100}%`; // matches assets/world.svg
    pin.style.setProperty('--d', `${(k * .7) % 5.4}s`); // the rings don't all pulse together
    const p = a.photos[0];
    pin.innerHTML = '<i class="ring"></i><i class="dot"></i>';
    const card = document.createElement('span'); card.className = 'map-card';
    const img = document.createElement('img'); img.alt = ''; img.loading = 'lazy'; img.dataset.src = p.thumb;
    const t = document.createElement('b'); t.textContent = a.title;
    const c = document.createElement('small'); c.textContent = `${a.photos.length} ${a.photos.length === 1 ? 'frame' : 'frames'}`;
    card.append(img, t, c); pin.append(card);
    pin.setAttribute('aria-label', `${a.title}, ${a.photos.length} frames`);
    // Thumbnails load the first time someone reaches for a pin.
    const warm = () => {
      if (!img.src) img.src = img.dataset.src;
      // Open the card toward the room that's left, wherever the pin sits after zooming.
      const r = pin.getBoundingClientRect(), v = $('.map-view').getBoundingClientRect();
      pin.classList.toggle('west', r.x - v.x > v.width - 180);
      pin.classList.toggle('south', r.y - v.y < 170);
    };
    pin.addEventListener('pointerenter', warm); pin.addEventListener('focus', warm);
    // On touch, the first tap shows the card and the second opens the album.
    pin.addEventListener('click', (e) => {
      if (lastPointerType === 'mouse' || pin.classList.contains('open')) return;
      e.preventDefault(); warm();
      for (const o of pins.querySelectorAll('.open')) o.classList.remove('open');
      pin.classList.add('open');
    });
    pins.append(pin);
    // The same places as a list; pointing at one lights up its pin.
    const li = document.createElement('li'), l = document.createElement('a');
    l.href = `#/${a.slug}`;
    l.innerHTML = `<span class="no">${String(k + 1).padStart(2, '0')}</span>`;
    l.append(a.title);
    const on = (v) => () => { pin.classList.toggle('lit', v); if (v) warm(); };
    l.addEventListener('pointerenter', on(true)); l.addEventListener('pointerleave', on(false));
    l.addEventListener('focus', on(true)); l.addEventListener('blur', on(false));
    li.append(l); list.append(li);
  });
  mapZoom();
}

// Zoom with the wheel, a pinch, a double-click or the buttons; drag to look around.
function mapZoom() {
  const view = $('.map-view'), world = $('.map-world');
  if (view.dataset.ready) return; view.dataset.ready = '1';
  let z = 1, tx = 0, ty = 0, moved = false;
  const MAX = 2.5;
  const apply = (ease = false) => {
    const W = view.clientWidth, H = view.clientHeight;
    z = Math.min(MAX, Math.max(1, z));
    tx = Math.min(0, Math.max(W - W * z, tx)); ty = Math.min(0, Math.max(H - H * z, ty));
    world.classList.toggle('ease', ease);
    world.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`;
    view.style.setProperty('--z', z);
    view.classList.toggle('zoomed', z > 1.01);
    $('.zin', view).disabled = z >= MAX - .01; $('.zout', view).disabled = $('.zfit', view).disabled = z <= 1.01;
  };
  const zoomAt = (px, py, nz, ease) => { nz = Math.min(MAX, Math.max(1, nz)); tx = px - (px - tx) * nz / z; ty = py - (py - ty) * nz / z; z = nz; apply(ease); };
  const local = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  view.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = local(e); zoomAt(x, y, z * Math.exp(-e.deltaY * .0025)); }, { passive: false });
  view.addEventListener('dblclick', (e) => { if (e.target.closest('.map-zoom')) return; const [x, y] = local(e); zoomAt(x, y, z * 2, true); });
  $('.zin', view).addEventListener('click', () => zoomAt(view.clientWidth / 2, view.clientHeight / 2, z * 1.6, true));
  $('.zout', view).addEventListener('click', () => zoomAt(view.clientWidth / 2, view.clientHeight / 2, z / 1.6, true));
  $('.zfit', view).addEventListener('click', () => { z = 1; tx = ty = 0; apply(true); });
  const pts = new Map(); let start = null;
  view.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.map-zoom')) return;
    pts.set(e.pointerId, local(e)); moved = false;
    start = { z, tx, ty, pts: new Map(pts) };
    if (z > 1.01 || pts.size > 1) view.setPointerCapture(e.pointerId);
  });
  view.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !start) return;
    pts.set(e.pointerId, local(e));
    const [a, b] = [...pts.values()], [a0, b0] = [...start.pts.values()];
    if (pts.size >= 2 && b && b0) {               // pinch: scale around the fingers' midpoint
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]), d0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, m0x = (a0[0] + b0[0]) / 2, m0y = (a0[1] + b0[1]) / 2;
      const nz = Math.min(MAX, Math.max(1, start.z * d / d0));
      tx = mx - (m0x - start.tx) * nz / start.z; ty = my - (m0y - start.ty) * nz / start.z; z = nz; moved = true; apply();
    } else if (z > 1.01) {                         // drag to pan
      const dx = a[0] - a0[0], dy = a[1] - a0[1];
      if (Math.hypot(dx, dy) > 4) { moved = true; view.classList.add('dragging'); }
      tx = start.tx + dx; ty = start.ty + dy; apply();
    }
  });
  const end = (e) => { pts.delete(e.pointerId); view.classList.remove('dragging'); start = pts.size ? { z, tx, ty, pts: new Map(pts) } : null; };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  // A drag that ends on a pin shouldn't open it.
  view.addEventListener('click', (e) => { if (moved && e.target.closest('.map-pin')) { e.preventDefault(); e.stopImmediatePropagation(); } moved = false; }, true);
  new ResizeObserver(() => apply()).observe(view);
  apply();
}

// ---------- input ----------
// A click while zoomed just zooms back out.
$('.hit.prev').addEventListener('click', (e) => { if (!swallow(e)) zoomed() ? resetZoom() : go(-1); });
$('.hit.next').addEventListener('click', (e) => { if (!swallow(e)) zoomed() ? resetZoom() : go(1); });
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

// ---------- zoom ----------
// Scroll wheel / trackpad pinch, Z, or two-finger pinch. Zooming loads the
// 3600px copy so detail stays sharp up to 3x.
const ZOOM_MAX = 3, ZOOM_KEY = 2.2;
const zoom = { s: 1, ox: 50, oy: 50, pts: new Map(), startDist: 0, startS: 1, pinched: false, moved: false };
const zoomed = () => zoom.s > 1;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
function applyZoom() {
  els.img.style.transformOrigin = `${zoom.ox}% ${zoom.oy}%`;
  els.img.style.transform = zoomed() ? `scale(${zoom.s})` : '';
  els.frame.classList.toggle('zoomed', zoomed());
}
function aimAt(x, y) {
  const r = els.frame.getBoundingClientRect();
  zoom.ox = clamp(((x - r.left) / r.width) * 100, 0, 100);
  zoom.oy = clamp(((y - r.top) / r.height) * 100, 0, 100);
}
function setZoom(s) {
  zoom.s = clamp(s, 1, ZOOM_MAX);
  if (zoom.s < 1.03) zoom.s = 1;
  if (zoomed()) { stopLinger(); loadZoomCopy(); }
  applyZoom();
}
// Swap in the sharper copy the first time someone zooms into a photo.
function loadZoomCopy() {
  const p = state.album?.photos[state.index];
  if (!p?.zoom || els.img.dataset.zoomed === p.zoom) return;
  els.img.dataset.zoomed = p.zoom;
  const big = new Image();
  big.src = p.zoom;
  big.decode().then(() => {
    if (state.album?.photos[state.index] === p) els.img.src = p.zoom;
  }).catch(() => {});
}
function resetZoom() { zoom.s = 1; zoom.pts.clear(); applyZoom(); }

els.frame.addEventListener('wheel', (e) => {
  if (state.view !== 'photo') return;
  e.preventDefault();
  aimAt(e.clientX, e.clientY);
  setZoom(zoom.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)));
}, { passive: false });

let lastPointer = null;
els.frame.addEventListener('pointermove', (e) => {
  lastPointer = [e.clientX, e.clientY];
  if (e.pointerType === 'mouse') { if (zoomed()) { aimAt(e.clientX, e.clientY); applyZoom(); } return; }
  if (!zoom.pts.has(e.pointerId)) return;
  const prev = zoom.pts.get(e.pointerId);
  zoom.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (Math.hypot(e.clientX - prev.x0, e.clientY - prev.y0) > 8) zoom.moved = true;
  zoom.pts.get(e.pointerId).x0 = prev.x0; zoom.pts.get(e.pointerId).y0 = prev.y0;
  const pts = [...zoom.pts.values()];
  if (pts.length === 2) {
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    aimAt((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
    setZoom(zoom.startS * (d / zoom.startDist));
  } else if (pts.length === 1 && zoomed()) {
    aimAt(e.clientX, e.clientY);
    applyZoom();
  }
});
els.frame.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  if (!zoom.pts.size) { zoom.pinched = false; zoom.moved = false; }
  zoom.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (zoom.pts.size === 2) {
    const [a, b] = [...zoom.pts.values()];
    zoom.startDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    zoom.startS = zoom.s;
    zoom.pinched = true;
    clearTimeout(holdTimer);
    els.frame.classList.add('pinching');
  }
});
const endPointer = (e) => {
  zoom.pts.delete(e.pointerId);
  if (!zoom.pts.size) els.frame.classList.remove('pinching');
};
els.frame.addEventListener('pointerup', endPointer);
els.frame.addEventListener('pointercancel', endPointer);

// Touch: press and hold to linger, swipe to move.
let holdTimer = null, held = false, startX = 0;
els.frame.addEventListener('pointerdown', (e) => {
  held = false;
  startX = e.clientX;
  if (e.pointerType === 'mouse' || zoomed()) return;
  holdTimer = setTimeout(() => { if (!zoom.pinched) { held = true; startLinger(); } }, 350);
});
els.frame.addEventListener('pointerup', (e) => {
  clearTimeout(holdTimer);
  if (held) { stopLinger(); return; }
  // A pinch, or a drag while zoomed, is not a tap or a swipe.
  if (e.pointerType !== 'mouse' && (zoom.pinched || (zoomed() && zoom.moved))) { held = true; return; }
  if (zoomed()) return;
  const dx = e.clientX - startX;
  if (e.pointerType !== 'mouse' && Math.abs(dx) > 50) { held = true; go(dx < 0 ? 1 : -1); }
});
els.frame.addEventListener('pointercancel', () => { clearTimeout(holdTimer); stopLinger(); });
els.frame.addEventListener('contextmenu', (e) => { if (held) e.preventDefault(); });
// On touch screens a long press is for lingering, not for the save/share menu.
let lastPointerType = 'mouse';
addEventListener('pointerdown', (e) => { lastPointerType = e.pointerType; }, true);
addEventListener('contextmenu', (e) => { if (lastPointerType !== 'mouse' && e.target.closest('img, canvas, .frame, .home-frame, .sheet-grid')) e.preventDefault(); });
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
    if (!e.repeat && !zoomed()) startLinger();
  } else if (e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
  else if ((e.key === 'z' || e.key === 'Z') && state.view === 'photo') {
    if (zoomed()) resetZoom();
    else {
      const r = els.frame.getBoundingClientRect();
      const [x, y] = lastPointer || [r.left + r.width / 2, r.top + r.height / 2];
      aimAt(x, y);
      setZoom(ZOOM_KEY);
    }
  }
  else if (e.key === 'g' && state.album) location.hash = state.view === 'sheet' ? `#/${state.album.slug}/${state.index + 1}` : '#/sheet';
  else if (e.key === 'Escape') {
    // Esc steps back out: linger → photo → its album's contact sheet → landing page.
    if (lingering()) stopLinger();
    else if (zoomed()) resetZoom();
    else if (state.view === 'photo' && state.album) location.hash = `#/${state.album.slug}`;
    else if (state.view !== 'home') location.hash = '#/';
  }
});
addEventListener('keyup', (e) => { if (e.key === ' ') stopLinger(); });
addEventListener('blur', stopLinger);
addEventListener('hashchange', route);

load();
