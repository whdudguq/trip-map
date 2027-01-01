(() => {
'use strict';
const V = document.documentElement.dataset.v, $ = s => document.querySelector(s);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장소를 못 쓰면 링크의 열쇠만 쓴다 */ } } };
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const keyFrom = t => { const m = /(?:^|[#&?]k=)([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/.exec(t || ''); return m ? m[1] : null; };
async function unlock(k) {
  const key = await crypto.subtle.importKey('raw', b64u(k), 'AES-GCM', false, ['decrypt']);
  const r = await fetch('guide.bin?v=' + V); if (!r.ok) throw new Error('net');
  const b = new Uint8Array(await r.arrayBuffer());
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, key, b.subarray(12)));
}
async function boot(k) {
  const msg = $('#gateMsg'), form = $('#gateForm');
  if (!k) { msg.textContent = '받은 링크를 처음부터 끝까지 눌러서 열어 주세요.'; form.hidden = false; return; }
  try {
    const html = await unlock(k); store.set('trip-key', k);
    if (keyFrom(location.hash) !== k) history.replaceState(null, '', '#k=' + k);
    $('#gate').hidden = true; $('#app').hidden = false; start(html, k);
  } catch (e) {
    msg.textContent = (e instanceof TypeError || e.message === 'net') ? '인터넷 연결을 확인하고 다시 열어 주세요.' : '열쇠가 맞지 않습니다. 받은 링크를 다시 눌러 주세요.';
    form.hidden = false;
  }
}
$('#gateForm').addEventListener('submit', ev => { ev.preventDefault(); boot(keyFrom($('#gateKey').value.trim())); });
boot(keyFrom(location.hash) || store.get('trip-key'));

/* 본문은 내가 만들어 잠근 HTML 이고 열쇠로 풀릴 때 위조 여부도 확인된다. 바깥 글자는 들어오지 않는다. */
function start(html, k) {
  const doc = $('#doc'), chips = $('#chips'); doc.innerHTML = html;
  doc.querySelectorAll('a.map').forEach(a => { a.href = './#k=' + k; });
  const secs = [...doc.querySelectorAll('details.sec')], t = Date.now();
  const now = secs.find(s => s.dataset.from && t >= Date.parse(s.dataset.from) && t < Date.parse(s.dataset.to));
  const go = s => { s.open = true; s.scrollIntoView({ block: 'start' }); };
  for (const s of secs) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = s.dataset.chip; if (s === now) b.className = 'now';
    b.addEventListener('click', () => go(s)); chips.append(b);
    if (s === now) s.open = true;
  }
  if (now) { const a = doc.querySelector('.nowlink'); if (a) { a.hidden = false; a.textContent = '지금 볼 일정: ' + now.querySelector('summary').textContent; a.addEventListener('click', () => go(now)); } }
  doc.querySelectorAll('input[type=checkbox]').forEach(c => { const id = 'chk:' + c.dataset.k, v = store.get(id); if (v !== null) c.checked = v === '1'; c.addEventListener('change', () => store.set(id, c.checked ? '1' : '0')); });
}
})();
