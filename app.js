(() => {
'use strict';
const V = document.documentElement.dataset.v;
const $ = s => document.querySelector(s);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장소를 못 쓰면 링크의 열쇠만 쓴다 */ } } };

/** DOM 만들기. 글자는 모두 textContent 로만 넣는다. */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

/* ---------------- 열쇠로 일정 열기 ---------------- */
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const keyFrom = text => { const m = /(?:^|[#&?]k=)([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/.exec(text || ''); return m ? m[1] : null; };
async function unlock(k) {
  const key = await crypto.subtle.importKey('raw', b64u(k), 'AES-GCM', false, ['decrypt']);
  const r = await fetch('data.bin?v=' + V);
  if (!r.ok) throw new Error('net');
  const buf = new Uint8Array(await r.arrayBuffer());
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12) }, key, buf.subarray(12));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function boot(k) {
  const msg = $('#gateMsg'), form = $('#gateForm');
  if (!k) { msg.textContent = '받은 링크를 처음부터 끝까지 눌러서 열어 주세요.'; form.hidden = false; return; }
  try {
    const data = await unlock(k);
    store.set('trip-key', k);
    if (keyFrom(location.hash) !== k) history.replaceState(null, '', '#k=' + k);
    $('#gate').hidden = true; $('#app').hidden = false;
    start(data);
  } catch (e) {
    msg.textContent = (e instanceof TypeError || e.message === 'net') ? '인터넷 연결을 확인하고 다시 열어 주세요.' : '열쇠가 맞지 않습니다. 받은 링크를 다시 눌러 주세요.';
    form.hidden = false;
  }
}
$('#gateForm').addEventListener('submit', ev => { ev.preventDefault(); const t = $('#gateKey').value.trim(); boot(keyFrom(t)); });
boot(keyFrom(location.hash) || store.get('trip-key'));

/* ---------------- 본 화면 ---------------- */
function start(D) {
  const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const mapName = isApple ? '애플 지도' : '구글 지도';
  const MODE = { walk: '걷기', mtr: '지하철', taxi: '택시', uber: '우버', boat: '배', bus: '빅버스', ael: '공항 직행열차' };
  const LINE = {
    walk: { color: '#12715c', weight: 5, dashArray: '1 9', lineCap: 'round' }, mtr: { color: '#1c3f7c', weight: 4, dashArray: '9 7' },
    taxi: { color: '#b3261e', weight: 4, opacity: .8 }, boat: { color: '#0b6aa2', weight: 3, dashArray: '8 7' }, bus: { color: '#8c1d4f', weight: 4, opacity: .85 }, ael: { color: '#1c3f7c', weight: 4, dashArray: '2 6' },
  };
  const spot = id => D.places[id] || D.exits[id];
  const P = id => { const s = spot(id); return { id, ko: s.ko, en: s.en, zh: s.zh || '', ad: s.ad || '', ll: s.ll, c: s.c || 'exit', ref: s.ref }; };
  const ll = a => a.map(v => v.toFixed(5)).join(',');
  const km = m => m < 950 ? Math.max(10, Math.round(m / 10) * 10) + 'm' : (m / 1000).toFixed(1) + 'km';

  function dirUrl(to, mode, from) {
    if (isApple) return 'https://maps.apple.com/directions?' + (from ? 'source=' + ll(from) + '&' : '') + 'destination=' + ll(to) + '&mode=' + ({ walk: 'walking', mtr: 'transit', taxi: 'driving', boat: 'transit' }[mode] || 'walking');
    return 'https://www.google.com/maps/dir/?api=1' + (from ? '&origin=' + ll(from) : '') + '&destination=' + ll(to) + '&travelmode=' + ({ walk: 'walking', mtr: 'transit', taxi: 'driving', boat: 'transit' }[mode] || 'walking');
  }
  function searchUrl(p) {
    const q = encodeURIComponent(p.en + (p.zh && p.c !== 'exit' ? ' ' + p.zh : ''));
    return isApple ? 'https://maps.apple.com/search?query=' + q + '&center=' + ll(p.ll) : 'https://www.google.com/maps/search/?api=1&query=' + q;
  }
  const link = (text, href, cls) => h('a', { class: 'btn ' + (cls || ''), href, target: '_blank', rel: 'noopener noreferrer' }, text);
  function copyBtn(text, label) {
    return h('button', { type: 'button', class: 'btn sm', onclick: async () => {
      try { await navigator.clipboard.writeText(text); toast('복사했습니다: ' + text); } catch { toast('길게 눌러 복사하세요: ' + text, 6000); }
    } }, label || '이름 복사');
  }
  let toastT;
  function toast(t, ms) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; }, ms || 3200); }

  /* 지도 */
  const map = L.map('map', { zoomControl: false, attributionControl: true, tapTolerance: 20, maxZoom: 19 });
  map.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
  map.setView([22.2855, 114.165], 13);
  const lines = L.layerGroup().addTo(map), pins = L.layerGroup().addTo(map), ab = L.layerGroup().addTo(map);
  let fitBox = null, tab = null;
  const markerOf = new Map();

  function pinIcon(p, text, kind) {
    const e = h('div', { class: 'pin c-' + p.c + (kind ? ' ' + kind : '') }, text || '');
    const s = kind === 'exit' ? [26, 22] : kind === 'small' ? [20, 20] : kind === 'ab' ? [32, 32] : [30, 30];
    return L.divIcon({ className: '', html: e, iconSize: s, iconAnchor: [s[0] / 2, s[1] / 2], popupAnchor: [0, -s[1] / 2] });
  }
  function popup(p) {
    const d = me.ll ? h('div', {}, '내 위치에서 직선으로 ' + km(map.distance(me.ll, p.ll))) : null;
    return h('div', {}, h('b', {}, p.ko), h('div', {}, [p.en, p.zh].filter(Boolean).join(' ')), p.ad ? h('div', {}, p.ad) : null, d,
      h('div', { class: 'btns' }, link(mapName + '로 걷기', dirUrl(p.ll, 'walk'), 'pri sm'), copyBtn(p.en),
        h('button', { type: 'button', class: 'btn sm', onclick: () => setEnd('a', { id: p.id, ll: p.ll, name: p.ko }, true) }, '출발로'),
        h('button', { type: 'button', class: 'btn sm', onclick: () => setEnd('b', { id: p.id, ll: p.ll, name: p.ko }, true) }, '도착으로')));
  }
  function addPin(id, text, kind, onTap) {
    const p = P(id), m = L.marker(p.ll, { icon: pinIcon(p, text, kind), title: p.ko, alt: p.ko, keyboard: true, zIndexOffset: kind === 'small' ? -200 : kind === 'exit' ? -100 : 0 });
    m.on('click', () => { if (tab === 'route') { pick({ id, ll: p.ll, name: p.ko }); return; } m.unbindPopup().bindPopup(popup(p), POP).openPopup(); if (onTap) onTap(); });
    pins.addLayer(m); markerOf.set(id, m); return m;
  }
  function drawLeg(leg, dim) { for (const [m, g] of leg.g || []) L.polyline(g, { ...LINE[m], ...(dim ? { opacity: .35 } : {}), interactive: false }).addTo(lines); }
  // 움직이는 중에 또 맞추면 Leaflet 이 무시하므로 애니메이션 없이 바로 맞춘다
  const fit = box => { map.stop(); map.invalidateSize({ animate: false }); if (box || fitBox) map.fitBounds(box || fitBox, { paddingTopLeft: [24, 30], paddingBottomRight: [72, 24], maxZoom: 17, animate: false }); };
  const POP = { maxWidth: 280, autoPanPaddingTopLeft: [8, 8], autoPanPaddingBottomRight: [74, 8] };
  /** 설명 풍선이 잘리지 않게 핀을 지도 아래쪽에 두고 연다 */
  function show(id) { const p = P(id), z = Math.max(map.getZoom(), 17), m = markerOf.get(id); map.stop(); map.closePopup(); map.setView(map.unproject(map.project(p.ll, z).subtract([-20, Math.min(95, map.getSize().y / 2 - 30)]), z), z, { animate: false }); if (m) m.unbindPopup().bindPopup(popup(p), POP).openPopup(); }

  /* 이동 방법 한 줄 */
  const won = c => Array.isArray(c) ? 'HKD ' + c[0] + '~' + c[1] : 'HKD ' + Number(c).toFixed(1);
  function exitBtn(id) { const p = P(id); return h('button', { type: 'button', class: 'btn sm', onclick: () => show(id) }, p.ko); }
  function legRow(leg, to, tagText) {
    const more = [];
    if (leg.m === 'mtr') {
      more.push(h('div', {}, P(leg.from).ko + ' → ' + P(leg.to).ko), h('div', {}, leg.pf + '번 승강장 ' + leg.tw + ' 방향' + (leg.ic ? ', ' + leg.ic : '') + '. 타는 시간 ' + leg.ride + '분, 막차 ' + leg.last),
        h('div', { class: 'btns' }, exitBtn(leg.from), exitBtn(leg.to)));
    } else if (leg.m === 'walk' && leg.via) more.push(h('div', {}, P(leg.via).ko + '까지 걸은 뒤 에스컬레이터로 올라갑니다'));
    return h('div', { class: 'opt-row' }, h('span', { class: 'mode ' + leg.m }, MODE[leg.m]),
      h('span', { class: 'num' }, '약 ' + leg.min + '분' + (leg.cost ? ', ' + won(leg.cost) : leg.dist ? ', ' + km(leg.dist) : ''), tagText ? h('span', { class: 'tag' }, tagText) : null),
      leg.m === 'bus' ? null : link('길찾기', dirUrl(leg.via ? spot(leg.via).ll : to, leg.m === 'uber' ? 'taxi' : leg.m === 'ael' ? 'mtr' : leg.m), 'sm'), more.length ? h('div', { class: 'more' }, more) : null);
  }

  /* 날짜별 일정 */
  const panel = $('#panel');
  function stepCard(it, no, nowIt) {
    const p = P(it.p);
    const head = h('button', { type: 'button', class: 'head', onclick: () => { select(li); show(it.p); } },
      h('span', { class: 'badge c-' + p.c }, no || '·'),
      h('span', {}, h('time', {}, it.t), h('strong', {}, it.title, it.opt ? h('span', { class: 'tag opt' }, '빼도 됨') : null, nowIt ? h('span', { class: 'tag' }, '지금') : null)));
    const alt = it.alt ? h('div', { class: 'alt' }, h('strong', {}, it.alt.title), it.alt.memo.map(t => h('p', {}, t)),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn sm', onclick: () => show(it.alt.p) }, '지도에서 보기'), link(mapName, searchUrl(P(it.alt.p)), 'sm'), copyBtn(P(it.alt.p).en))) : null;
    const li = h('li', { class: 'step' + (nowIt ? ' now' : '') }, head, it.memo.length ? h('ul', {}, it.memo.map(t => h('li', {}, t))) : null,
      h('p', { class: 'where' }, h('b', {}, p.en), p.zh ? ' ' + p.zh : '', p.ad ? h('br') : null, p.ad), h('div', { class: 'btns' }, link(mapName + ' 길찾기', dirUrl(p.ll, 'walk'), 'pri'), link('검색해서 보기', searchUrl(p)), copyBtn(p.en)), alt);
    return li;
  }
  function select(li) { panel.querySelectorAll('.step.sel').forEach(e => e.classList.remove('sel')); if (li) li.classList.add('sel'); }

  function renderDay(day) {
    lines.clearLayers(); pins.clearLayers(); ab.clearLayers(); markerOf.clear();
    const now = Date.now(); let nowIt = null;
    for (const d of D.days) for (const it of d.items) if (it.iso && Date.parse(it.iso) <= now) nowIt = it;
    const last = D.days[D.days.length - 1].items.at(-1); if (nowIt === last && now > Date.parse(last.iso) + 12 * 36e5) nowIt = null;
    const ul = h('ol', { class: 'steps' }); let no = 0; const seen = new Map(), used = new Set(); let nowLi = null;
    day.items.forEach(it => {
      if (it.by.length) {
        const to = spot(it.p).ll;
        ul.append(h('li', { class: 'leg' }, it.by.map((g, i) => legRow(g, to, it.by.length > 1 && i === it.rec ? '추천' : ''))));
        drawLeg(it.by[it.rec]); if (it.by[it.rec].join) drawLeg(it.by[it.rec].join);
        for (const g of it.by) if (g.m === 'mtr') { used.add(g.from); used.add(g.to); }
        if (it.by[it.rec].boat) L.polyline(D.loop, { ...LINE.boat, interactive: false }).addTo(lines);
      }
      const num = it.n ? String(++no) : '';
      const li = stepCard(it, num, it === nowIt); if (it === nowIt) nowLi = li;
      if (it.alt) { drawLeg(it.alt.leg, true); used.add('alt:' + it.alt.p); }
      if (num) { if (!seen.has(it.p)) seen.set(it.p, { nums: [], li }); seen.get(it.p).nums.push(num); }
      ul.append(li);
    });
    for (const id of used) id.startsWith('alt:') ? addPin(id.slice(4), '＋') : addPin(id, spot(id).ref, 'exit');
    for (const [id, s] of seen) addPin(id, s.nums.length > 1 ? s.nums[0] + '·' : s.nums[0], '', () => { select(s.li); s.li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    const pts = (day.fit || [...seen.keys()]).map(id => spot(id).ll); fitBox = L.latLngBounds(pts);
    const chips = day.areas ? h('div', { class: 'chips' }, [['전체', null], ...day.areas].map(([t, ids], i) => h('button', { type: 'button', 'aria-pressed': String(i === 0), onclick: () => { me.follow = false; setArea(i); map.closePopup(); fit(ids ? L.latLngBounds(ids.map(id => spot(id).ll)) : null); } }, t))) : '';
    const modes = new Set(day.items.flatMap(it => it.by.flatMap(g => [g.m === 'uber' ? 'taxi' : g.m, g.boat ? 'boat' : g.m === 'uber' ? 'taxi' : g.m])));
    panel.replaceChildren(h('h1', {}, day.title), h('p', { class: 'note' }, h('a', { class: 'glink', href: 'guide.html' + location.hash }, '여행 가이드 열기')), ...(day.note || []).map(t => h('p', { class: 'note' }, t)), chips,
      h('ul', { class: 'legend' }, [['walk', '걷기'], ['mtr', '지하철'], ['taxi', '택시'], ['boat', '배'], ['bus', '빅버스'], ['ael', '공항 직행열차']].filter(([k]) => modes.has(k)).map(([k, t]) => h('li', { class: 'l-' + k }, h('i'), t))), ul,
      ...(day.foot || []).map(t => h('p', { class: 'fine' }, t)), h('p', { class: 'fine' }, '요금은 모두 둘이 합친 금액입니다. 시간과 택시비는 어림값이고, 지하철 시간에는 개찰구와 승강장을 오가는 5분을 더했습니다.'));
    panel.scrollTop = 0; fit();
    if (nowLi) requestAnimationFrame(() => nowLi.scrollIntoView({ block: 'start' }));
  }

  function renderPhotos() {
    lines.clearLayers(); pins.clearLayers(); ab.clearLayers(); markerOf.clear();
    const out = [h('h1', {}, '사진 찍기 좋은 곳'), h('p', { class: 'note' }, '누르면 지도에서 위치를 보여 줍니다.')]; let no = 0; const box = [];
    D.photos.forEach(([name, list], gi) => {
      out.push(h('h2', {}, name));
      for (const [id, tip] of list) {
        const n = String(++no), p = P(id);
        const b = h('button', { type: 'button', class: 'spot', onclick: () => show(id) }, h('span', { class: 'badge c-' + p.c }, n), h('span', { class: 't' }, h('b', {}, p.ko), h('small', {}, tip), h('small', {}, p.en + (p.zh ? ' ' + p.zh : ''))));
        out.push(b); addPin(id, n, '', () => b.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); if (gi < 3) box.push(p.ll);
      }
    });
    fitBox = L.latLngBounds(box); panel.replaceChildren(...out); panel.scrollTop = 0; fit();
  }

  /* ---------------- 두 지점 길찾기 ---------------- */
  const R = { a: null, b: null, on: 'a', seq: 0 };
  const kln = p => p[0] > 22.3005 || (p[0] > 22.2926 && p[1] < 114.187);
  const city = p => p[0] > 22.24 && p[0] < 22.34 && p[1] > 114.12 && p[1] < 114.24;
  const idx = id => id ? D.mat.ids.indexOf(id) : -1;
  const crow = (a, b) => map.distance(a, b) * 1.35;
  /** 가까운 역 출구. 일정에 있는 장소는 미리 계산한 도보 시간을, 새로 찍은 점은 직선거리로 어림한다. */
  function nearSt(pt) {
    const n = pt.id && D.near[pt.id]; if (n) return Object.entries(n).map(([s, v]) => ({ s, ref: v[0], sec: v[1], ll: [v[3], v[4]] }));
    const best = {};
    for (const [s, ref, la, lo] of D.ex) { const sec = crow(pt.ll, [la, lo]) / 1.25; if (sec <= 1500 && (!best[s] || sec < best[s].sec)) best[s] = { s: String(s), ref, sec, ll: [la, lo] }; }
    return Object.values(best);
  }
  function bestRail(a, b) {
    let best = null;
    for (const x of nearSt(a)) for (const y of nearSt(b)) {
      const m = D.mtr[x.s + '_' + y.s]; if (!m) continue;
      const min = Math.ceil(x.sec / 60 + y.sec / 60 + m[0] + 5); if (!best || min < best.min) best = { min, x, y, m };
    }
    return best;
  }
  function bestFerry(a, b) {
    if (kln(a.ll) === kln(b.ll)) return null;
    const pa = kln(a.ll) ? 'tstpier' : 'pier7', pb = kln(a.ll) ? 'pier7' : 'tstpier';
    const w = (p, q) => { const i = idx(p.id), j = idx(q); return i >= 0 && j >= 0 ? D.mat.foot.t[i][j] : crow(p.ll, spot(q).ll) / 1.25; };
    const wa = w(a, pa), wb = w(b, pb); if (wa > 1500 || wb > 1500) return null;
    return { min: Math.ceil(wa / 60 + wb / 60 + 15), pa, pb, wa: Math.ceil(wa / 60), wb: Math.ceil(wb / 60) };
  }
  function meter(d) { const u = Math.max(0, Math.ceil((d - 2000) / 200)); let c = 29 + 2.1 * u; if (c > 102.5) { const n = Math.ceil(73.5 / 2.1); c = 29 + 2.1 * n + 1.4 * (u - n); } return c; }
  function cab(d, sec, a, b) { const c = meter(d) + (kln(a.ll) !== kln(b.ll) ? 50 : 0); return { min: Math.max(5, 5 * Math.round((sec / 60 * 1.5 + 4) / 5)), cost: [5 * Math.round(c / 5), 5 * Math.ceil(c * 1.12 / 5)] }; }
  const cache = new Map(); let gate = Promise.resolve();
  /** OSM 길찾기 서버. 규칙에 맞춰 1초에 한 번만 묻는다. */
  function osrm(prof, a, b) {
    const k = prof + ll(a) + '>' + ll(b); if (cache.has(k)) return cache.get(k);
    const job = gate.then(async () => {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
      try {
        const r = await fetch('https://routing.openstreetmap.de/routed-' + prof + '/route/v1/driving/' + a[1].toFixed(5) + ',' + a[0].toFixed(5) + ';' + b[1].toFixed(5) + ',' + b[0].toFixed(5) + '?overview=' + (prof === 'foot' ? 'full' : 'false') + '&geometries=geojson', { signal: ctl.signal });
        const j = await r.json(); if (j.code !== 'Ok') throw new Error(j.code); const q = j.routes[0];
        return { d: q.distance, t: q.duration, g: q.geometry ? q.geometry.coordinates.map(c => [c[1], c[0]]) : null };
      } finally { clearTimeout(t); }
    });
    gate = job.catch(() => {}).then(() => new Promise(r => setTimeout(r, 1100)));
    cache.set(k, job); job.catch(() => cache.delete(k)); return job;
  }
  function setEnd(which, pt, go) { R[which] = pt; R.on = which === 'a' ? 'b' : 'a'; if (R.a && R.b) R.on = 'b'; if (go && tab !== 'route') { map.closePopup(); openTab('route'); } else renderRoute(); }
  const pick = pt => setEnd(R.on, pt);
  function myPoint() { return me.ll ? { id: null, ll: [...me.ll], name: '내 위치', me: true } : null; }

  function field(which, label) {
    const cur = R[which];
    const sel = h('select', { id: 'sel-' + which, onfocus: () => { R.on = which; mark(); }, onchange: e => {
      const v = e.target.value; if (!v) return;
      if (v === '@tap') { R[which] = null; R.on = which; renderRoute(); toast('지도를 눌러 ' + label + ' 지점을 찍으세요'); return; }
      if (v === '@me') { const m = myPoint(); if (m) setEnd(which, m); else { me.want = which; locate(true); } return; }
      setEnd(which, { id: v, ll: spot(v).ll, name: spot(v).ko });
    } },
      h('option', { value: '' }, cur && !cur.id ? cur.name : '장소 고르기'), h('option', { value: '@me' }, '내 위치 쓰기'), h('option', { value: '@tap' }, '지도에서 찍기'),
      [['숙소와 역', ['hotel', 'airbnb', ...Object.keys(D.exits)]], ['바와 식당', Object.keys(D.places).filter(k => ['food', 'bar'].includes(D.places[k].c))], ['사진, 야경, 부두', Object.keys(D.places).filter(k => ['photo', 'night', 'boat'].includes(D.places[k].c))]]
        .map(([g, ids]) => h('optgroup', { label: g }, ids.map(k => h('option', { value: k, selected: cur && cur.id === k }, spot(k).ko)))));
    return h('div', { class: 'field' + (R.on === which ? ' on' : ''), id: 'f-' + which }, h('label', { for: 'sel-' + which }, label), sel);
  }
  function mark() { for (const k of ['a', 'b']) { const f = $('#f-' + k); if (f) f.classList.toggle('on', R.on === k); } hint(); }
  function hint() { const e = $('#pickHint'); e.hidden = tab !== 'route' || !!(R.a && R.b); e.textContent = R.on === 'a' ? '지도를 눌러 출발 지점을 찍으세요' : '지도를 눌러 도착 지점을 찍으세요'; }

  async function renderRoute() {
    const seq = ++R.seq; lines.clearLayers(); pins.clearLayers(); ab.clearLayers(); markerOf.clear();
    for (const id of Object.keys(D.places)) if (city(spot(id).ll)) addPin(id, '', 'small');
    const res = h('div', { class: 'res' });
    panel.replaceChildren(h('div', { class: 'title' }, h('h1', {}, '두 지점 사이 길찾기'), R.a && R.b ? h('button', { type: 'button', class: 'btn sm', onclick: () => { [R.a, R.b] = [R.b, R.a]; renderRoute(); } }, '서로 바꾸기') : ''), field('a', '출발'), field('b', '도착'),
      R.a && R.b ? '' : h('p', { class: 'note' }, '지도에서 두 곳을 차례로 누르거나 목록에서 고르세요.'), res,
      h('p', { class: 'fine' }, '요금은 둘이 합친 금액입니다. 시간과 택시비는 어림값이고 언덕, 신호, 교통체증은 빠져 있습니다. 길을 계산할 때 두 지점의 좌표가 OpenStreetMap 길찾기 서버(FOSSGIS)로 전송됩니다. ', h('a', { href: 'https://www.openstreetmap.org/fixthemap', target: '_blank', rel: 'noopener' }, '지도에서 틀린 곳 알리기')));
    hint();
    for (const k of ['a', 'b']) if (R[k]) L.marker(R[k].ll, { icon: pinIcon({ c: 'exit' }, k === 'a' ? '출' : '도', 'ab'), zIndexOffset: 900, interactive: false }).addTo(ab);
    if (!(R.a && R.b)) return;
    const a = R.a, b = R.b; fitBox = L.latLngBounds([a.ll, b.ll]); fit();
    if (!city(a.ll) || !city(b.ll)) { res.append(h('p', {}, '시내를 벗어난 곳은 ' + mapName + '에서 확인하세요.'), h('div', { class: 'btns' }, link('대중교통', dirUrl(b.ll, 'mtr', a.me ? null : a.ll), 'pri'), link('차', dirUrl(b.ll, 'taxi', a.me ? null : a.ll)))); return; }
    const i = idx(a.id), j = idx(b.id), known = i >= 0 && j >= 0;
    const S = { walk: known ? { t: D.mat.foot.t[i][j], d: D.mat.foot.d[i][j] } : { t: crow(a.ll, b.ll) / 1.25, d: crow(a.ll, b.ll), rough: true }, car: known ? { t: D.mat.car.t[i][j], d: D.mat.car.d[i][j] } : null, g: null, fail: false };
    const paint = () => { if (seq !== R.seq) return; result(res, a, b, S); };
    paint(); panel.scrollTop = 0;
    try { const w = await osrm('foot', a.ll, b.ll); if (seq !== R.seq) return; S.walk = { t: w.t, d: w.d }; S.g = w.g; } catch { S.fail = true; }
    paint();
    if (!S.car) { try { const c = await osrm('car', a.ll, b.ll); S.car = { t: c.t, d: c.d }; } catch { S.fail = true; } paint(); }
  }
  const hkMin = () => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':'); return +p[0] * 60 + +p[1]; };
  function result(res, a, b, S) {
    const src = a.me ? null : a.ll, rows = [], cross = kln(a.ll) !== kln(b.ll);
    const wmin = Math.max(1, Math.ceil(S.walk.t / 60));
    if (!cross) rows.push({ k: 'walk', min: wmin, text: km(S.walk.d) + (S.walk.rough ? ' (계산 중)' : ''), more: [] });
    const r = bestRail(a, b), night = hkMin() > 40 && hkMin() < 355;
    if (r && (cross || r.min < wmin + 5)) {
      const s = id => D.sn[id][0] + '역 ', ic = r.m[4];
      rows.push({ k: 'mtr', min: r.min, text: won(r.m[1] * 2), more: [s(r.x.s) + r.x.ref + ' 출구 → ' + s(r.y.s) + r.y.ref + ' 출구', [r.m[3] ? r.m[2] + '번 승강장 ' + r.m[3] + ' 방향' : '', ic].filter(Boolean).join(', '), '출구까지 걷기 ' + Math.ceil(r.x.sec / 60) + '분, 타기 ' + r.m[0] + '분, 내려서 걷기 ' + Math.ceil(r.y.sec / 60) + '분. 막차 ' + r.m[5], night ? '지금은 지하철이 다니지 않는 시간대일 수 있습니다.' : null].filter(Boolean),
        btn: [link('타는 출구 찾기', dirUrl(r.x.ll, 'walk', src), 'sm'), copyBtn(D.sn[r.x.s][1] + ' Station Exit ' + r.x.ref, '출구 이름 복사')], line: [a.ll, r.x.ll, r.y.ll, b.ll] });
    }
    const f = bestFerry(a, b); if (f) rows.push({ k: 'boat', name: '스타페리', min: f.min, text: 'HKD 13', more: ['선착장까지 걷기 ' + f.wa + '분, 기다리고 건너기 약 15분, 내려서 걷기 ' + f.wb + '분'], btn: [link('선착장 찾기', dirUrl(spot(f.pa).ll, 'walk', src), 'sm')] });
    if (S.car) { const c = cab(S.car.d, S.car.t, a, b); if (S.car.d > 600) rows.push({ k: 'taxi', min: c.min, text: won(c.cost), more: cross ? ['해저터널 요금 HKD 50 포함'] : [] }); }
    rows.sort((x, y) => x.min - y.min);
    const rec = rows.find(x => x.k === 'walk' && x.min <= 15) || rows.find(x => x.k === 'mtr' || x.k === 'boat') || rows[0]; // rows 는 빠른 순서
    rows.splice(rows.indexOf(rec), 1); rows.unshift(rec);
    res.replaceChildren(...rows.map(x => h('div', { class: 'opt-row' }, h('span', { class: 'mode ' + x.k }, x.name || MODE[x.k]), h('span', {}, h('span', { class: 'big' }, '약 ' + x.min + '분'), ' ' + x.text, x === rec ? h('span', { class: 'tag' }, '추천') : null), link(mapName, dirUrl(b.ll, x.k, src), 'sm'),
        x.more.length || x.btn ? h('div', { class: 'more' }, x.more.map(t => h('div', {}, t)), x.btn ? h('div', { class: 'btns' }, x.btn) : null) : null)),
      S.car ? '' : S.fail ? '' : h('p', { class: 'note' }, '택시 시간을 계산하고 있습니다.'),
      S.fail ? h('p', { class: 'note' }, '길 계산 서버에 연결하지 못해 직선거리로 어림했습니다. 정확한 길은 ' + mapName + '에서 확인하세요.') : '');
    lines.clearLayers();
    if (rec.k === 'mtr') { const q = r; L.polyline([a.ll, q.x.ll], LINE.walk).addTo(lines); L.polyline([q.x.ll, q.y.ll], LINE.mtr).addTo(lines); L.polyline([q.y.ll, b.ll], LINE.walk).addTo(lines); }
    else if (rec.k === 'walk') L.polyline(S.g || [a.ll, b.ll], LINE.walk).addTo(lines);
    else L.polyline([a.ll, b.ll], LINE[rec.k]).addTo(lines);
  }
  map.on('click', e => { if (tab === 'route') pick({ id: null, ll: [e.latlng.lat, e.latlng.lng], name: '찍은 지점' }); });

  /* ---------------- 내 위치 ---------------- */
  const me = { on: false, follow: false, ll: null, dot: null, ring: null, want: null };
  const btnMe = $('#btnMe');
  function locate(follow) { me.on = true; me.follow = follow; btnMe.setAttribute('aria-pressed', 'true'); toast('위치를 찾는 중입니다'); map.locate({ watch: true, enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 }); }
  function stopLocate() { map.stopLocate(); me.on = me.follow = false; me.ll = null; me.want = null; btnMe.setAttribute('aria-pressed', 'false'); for (const k of ['dot', 'ring']) if (me[k]) { me[k].remove(); me[k] = null; } }
  btnMe.addEventListener('click', () => { if (!me.on) return locate(true); if (!me.follow && me.ll) { me.follow = true; map.setView(me.ll, Math.max(map.getZoom(), 16)); return; } stopLocate(); toast('내 위치 표시를 껐습니다'); });
  map.on('dragstart', () => { me.follow = false; });
  map.on('locationfound', e => {
    if (!me.on) return; const first = !me.ll; me.ll = [e.latlng.lat, e.latlng.lng];
    if (!me.dot) { me.ring = L.circle(me.ll, { radius: e.accuracy, color: '#1a73e8', weight: 1, fillOpacity: .12, interactive: false }).addTo(map); me.dot = L.marker(me.ll, { icon: L.divIcon({ className: '', html: h('div', { class: 'me' }), iconSize: [20, 20], iconAnchor: [10, 10] }), interactive: false, zIndexOffset: 1000 }).addTo(map); }
    me.dot.setLatLng(me.ll); me.ring.setLatLng(me.ll).setRadius(e.accuracy);
    if (first) { $('#toast').hidden = true; if (e.accuracy > 300) toast('위치가 대략적입니다. 아이폰 설정에서 정확한 위치를 켜 주세요.', 6000); }
    if (me.want) { const w = me.want; me.want = null; me.follow = false; setEnd(w, myPoint()); return; }
    if (me.follow) map.setView(me.ll, first ? Math.max(map.getZoom(), 16) : map.getZoom(), { animate: !first });
  });
  map.on('locationerror', e => {
    if (me.ll) return; // 잡고 있던 위치가 있으면 그대로 둔다
    stopLocate();
    toast(e.code === 1 ? '위치 사용이 막혀 있습니다. 아이폰 설정 > 개인정보 보호 및 보안 > 위치 서비스 > Safari 웹 사이트에서 허용해 주세요.' : '위치를 찾지 못했습니다. 밖으로 나가거나 잠시 뒤 다시 눌러 주세요.', 8000);
  });
  $('#btnFit').addEventListener('click', () => { me.follow = false; fit(); setArea(0); });
  const setArea = i => panel.querySelectorAll('.chips button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  $('#btnBig').addEventListener('click', e => { const on = $('#app').classList.toggle('big'); e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.querySelector('span').textContent = on ? '작게' : '크게'; map.invalidateSize(); });

  /* ---------------- 탭 ---------------- */
  const TABS = [...D.days.map(d => [d.id, d.tab]), ['photo', '사진'], ['route', '길찾기']];
  const nav = $('#tabs');
  for (const [id, t] of TABS) nav.append(h('button', { type: 'button', role: 'tab', id: 'tab-' + id, 'aria-controls': 'panel', onclick: () => openTab(id) }, t));
  function openTab(id) {
    tab = id; map.closePopup(); for (const b of nav.children) b.setAttribute('aria-selected', String(b.id === 'tab-' + id));
    $('#pickHint').hidden = true;
    const d = D.days.find(x => x.id === id);
    if (d) renderDay(d); else if (id === 'photo') renderPhotos(); else { fitBox = L.latLngBounds(['airbnb', 'hotel', 'leone', 'cat'].map(k => spot(k).ll)); renderRoute(); if (!(R.a && R.b)) fit(); }
  }
  const firstTab = () => (D.days.filter(d => Date.parse(d.start) <= Date.now()).at(-1) || D.days[0]).id;
  openTab(firstTab());
  addEventListener('resize', () => map.invalidateSize());
  if (/KAKAOTALK/i.test(navigator.userAgent)) {
    const bar = h('div', { class: 'alt' }, h('strong', {}, '카카오톡 안에서는 내 위치가 안 잡힐 수 있습니다'), h('div', { class: 'btns' }, h('a', { class: 'btn pri sm', href: 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href) }, 'Safari로 열기')));
    panel.prepend(bar);
  }
}
})();
