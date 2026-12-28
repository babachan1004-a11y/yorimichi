// よりみち帳。中身は data.json、選んだ結果は端末に保存し、つないであればスプレッドシートにも送る。
// marks = { id: { v: 1 貯める | 0 貯めない | -1 まだ, t: 時刻ms } }（新しい方が勝つ）
const $ = (s) => document.querySelector(s);
const LS = { marks: 'yorimichi-marks', dirty: 'yorimichi-dirty', sync: 'yorimichi-sync', sheet: 'yorimichi-sheet' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('この端末に保存できません'); } };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let cards = [], byId = {}, order = [];
let marks = load(LS.marks, {}), dirty = new Set(load(LS.dirty, []));
let syncUrl = load(LS.sync, ''), sheetUrl = load(LS.sheet, '');
let view = 'pick', seg = 1, cat = '', history_ = [], flying = false;

const val = (id) => (marks[id] ? marks[id].v : -1);
const undecided = () => order.filter((c) => val(c.id) === -1);

/* ---------- 表示 ---------- */
function cardInner(c) {
  const n = [...c.key].length;
  return `<div class="band"><div class="cat">${esc(c.cat)}</div><div class="key ${n > 6 ? 'l' : n > 4 ? 'm' : ''}">${esc(c.key)}</div></div>
  <div class="in"><h2>${esc(c.title)}</h2><p>${esc(c.body)}</p>
  <p class="use"><span>使いどころ</span>${esc(c.use)}</p>
  ${c.note ? `<p class="warn"><span>注意</span>${esc(c.note)}</p>` : ''}
  <p class="src">出典　${c.src.map((s) => `<a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.n)}</a>`).join('')}</p></div>`;
}
function drawDeck() {
  const rest = undecided(), deck = $('#deck');
  $('#left').textContent = rest.length ? `あと${rest.length}枚` : '';
  $('#acts').hidden = !rest.length && !history_.length;
  $('#yes').disabled = $('#no').disabled = !rest.length;
  $('#undo').disabled = !history_.length;
  deck.innerHTML = '';
  if (!rest.length) {
    deck.innerHTML = `<div class="done"><h2>全部見ました</h2><p>貯めた雑学は${count(1)}個です。<br>新しい雑学が入ると、ここに出ます。</p></div>`;
    return;
  }
  for (const c of rest.slice(0, 2).reverse()) {
    const el = document.createElement('article');
    el.className = 'card' + (c === rest[0] ? '' : ' back');
    el.dataset.id = c.id;
    el.innerHTML = cardInner(c) + '<div class="stamp y">貯める</div><div class="stamp n">貯めない</div>';
    if (c === rest[0]) drag(el); else el.setAttribute('aria-hidden', 'true'), el.inert = true;
    deck.append(el);
  }
}
const count = (v) => cards.filter((c) => val(c.id) === v).length;
function drawList() {
  $('#seg').innerHTML = [[1, '貯めた'], [0, '貯めない']].map(([v, n]) => `<button type="button" data-seg="${v}" aria-pressed="${seg === v}">${n}（${count(v)}）</button>`).join('');
  const pool = cards.filter((c) => val(c.id) === seg);
  const cats = [...new Set(pool.map((c) => c.cat))];
  if (cat && !cats.includes(cat)) cat = '';
  $('#chips').innerHTML = cats.length > 1 ? ['', ...cats].map((k) => `<button type="button" data-cat="${esc(k)}" aria-pressed="${cat === k}">${esc(k || 'すべて')}</button>`).join('') : '';
  const show = pool.filter((c) => !cat || c.cat === cat).sort((a, b) => marks[b.id].t - marks[a.id].t);
  $('#items').innerHTML = show.length ? show.map((c) => `<li><button type="button" data-open="${esc(c.id)}"><span class="k">${esc(c.key)}</span><span class="t">${esc(c.title)}<small>${esc(c.cat)}</small></span></button></li>`).join('')
    : `<li class="empty">${seg ? 'まだ貯めていません。<br>「えらぶ」で、右にスワイプすると貯まります。' : '「貯めない」にしたものは、ここに入ります。'}</li>`;
  const a = $('#sheetLink');
  a.hidden = !sheetUrl; if (sheetUrl) a.href = sheetUrl;
}
function draw() {
  $('#pick').hidden = view !== 'pick'; $('#list').hidden = view !== 'list';
  document.querySelectorAll('nav button').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('#count').textContent = count(1);
  if (view === 'pick') drawDeck(); else drawList();
}
let toastT;
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1600); }

/* ---------- 選ぶ ---------- */
function mark(id, v) {
  marks[id] = { v, t: Math.max(Date.now(), (marks[id]?.t || 0) + 1) };
  dirty.add(id); store(LS.marks, marks); store(LS.dirty, [...dirty]);
  schedule();
}
function choose(v, from) {
  const c = undecided()[0], el = $('#deck .card:not(.back)');
  if (!c || !el || flying) return;
  flying = true;
  el.classList.add('fly');
  el.querySelector(v ? '.stamp.y' : '.stamp.n').style.opacity = 1;
  requestAnimationFrame(() => { el.style.transform = `translate(${v ? 130 : -130}%, ${from || 0}px) rotate(${v ? 16 : -16}deg)`; el.style.opacity = 0; });
  navigator.vibrate?.(v ? 18 : 8);
  setTimeout(() => {
    flying = false; history_.push({ id: c.id, prev: marks[c.id] ? val(c.id) : -1 });
    mark(c.id, v); draw();
  }, 250);
}
function undo() {
  if (flying) return;
  const h = history_.pop(); if (!h) return;
  mark(h.id, h.prev);
  const i = order.findIndex((c) => c.id === h.id); if (i > 0) order.unshift(...order.splice(i, 1));
  draw(); toast('1つ戻しました');
}
function drag(el) {
  let x0, y0, dx = 0, on = false, pid = null, t0;
  el.addEventListener('pointerdown', (e) => { if (flying || pid !== null || e.button || e.target.closest('a')) return; pid = e.pointerId; x0 = e.clientX; y0 = e.clientY; dx = 0; on = false; t0 = e.timeStamp; el.classList.remove('home'); });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    dx = e.clientX - x0; const dy = e.clientY - y0;
    if (!on) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return; on = true; el.setPointerCapture(pid); }
    el.style.transform = `translate(${dx}px, ${dy * .15}px) rotate(${dx / 22}deg)`;
    el.querySelector('.stamp.y').style.opacity = Math.max(0, Math.min(1, dx / 90));
    el.querySelector('.stamp.n').style.opacity = Math.max(0, Math.min(1, -dx / 90));
  });
  const end = (e) => {
    if (e.pointerId !== pid) return; pid = null;
    if (!on) return;
    const far = Math.abs(dx) > Math.min(110, el.offsetWidth * .28), quick = Math.abs(dx) > 45 && Math.abs(dx) / (e.timeStamp - t0) > .5;
    if (e.type === 'pointerup' && (far || quick)) return choose(dx > 0 ? 1 : 0);
    el.classList.add('home'); el.style.transform = '';
    el.querySelectorAll('.stamp').forEach((s) => (s.style.opacity = 0));
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

/* ---------- 詳しい画面 ---------- */
const dlg = $('#dlg');
function open_(id) {
  const c = byId[id], v = val(id);
  dlg.innerHTML = `${cardInner(c)}<div class="dbtn"><button type="button" class="main" data-copy="${esc(id)}">文章をコピー</button><button type="button" data-set="${v ? 0 : 1}" data-id="${esc(id)}">${v ? '貯めないに変える' : '貯めるに変える'}</button><button type="button" data-close>閉じる</button></div>`;
  dlg.showModal(); dlg.querySelector('.in').scrollTop = 0;
}
function openSync() {
  const n = dirty.size;
  dlg.innerHTML = syncUrl
    ? `<div class="info"><h2>スプレッドシートと同期</h2><p>${{ ok: '同期できています。', wait: '同期しています。', err: `つながりませんでした。選んだ結果はこの端末に残っています。電波のあるところで、もう一度送ります。` }[state] || ''}${n ? `まだ送っていないもの：${n}件` : ''}</p></div><div class="dbtn"><button type="button" class="main" data-now>今すぐ同期</button><button type="button" data-close>閉じる</button><button type="button" data-off>この端末の同期をやめる</button></div>`
    : '<div class="info"><h2>まだつながっていません</h2><p>選んだ結果は、この端末に保存しています。専用のリンクを一度開くと、スプレッドシートにも入ります。それまでに選んだものも、まとめて送ります。</p></div><div class="dbtn"><button type="button" class="main" data-close>閉じる</button></div>';
  dlg.showModal();
}
dlg.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (e.target === dlg || b?.hasAttribute('data-close')) return dlg.close();
  if (!b) return;
  if (b.dataset.copy) {
    const c = byId[b.dataset.copy];
    try { await navigator.clipboard.writeText(`${c.title}\n${c.body}\n${c.note ? `注意：${c.note}\n` : ''}${c.src.map((s) => `出典：${s.n} ${s.u}`).join('\n')}`); toast('コピーしました'); } catch (err) { toast('コピーできませんでした'); }
  }
  if (b.dataset.set) { history_ = history_.filter((h) => h.id !== b.dataset.id); mark(b.dataset.id, +b.dataset.set); dlg.close(); draw(); toast(+b.dataset.set ? '貯めました' : '貯めないに変えました'); }
  if (b.hasAttribute('data-now')) { dlg.close(); sync(); }
  if (b.hasAttribute('data-off')) { syncUrl = sheetUrl = ''; localStorage.removeItem(LS.sync); localStorage.removeItem(LS.sheet); setState('off'); dlg.close(); draw(); }
});

/* ---------- 同期 ---------- */
let state = 'off', busy = false, timer, again = false;
function setState(s) {
  state = s; const b = $('#sync');
  b.className = 'sync ' + s;
  b.textContent = { off: 'シート未接続', wait: '同期中', ok: '同期済み', err: '未送信あり' }[s];
}
function schedule() { if (!syncUrl) return; setState('wait'); clearTimeout(timer); timer = setTimeout(sync, 1200); }
async function sync(keep) {
  if (!syncUrl) return;
  if (busy) { again = true; return; }
  busy = true; clearTimeout(timer); setState('wait');
  const sent = {}, body = { marks: {}, cards: {} };
  for (const id of dirty) if (marks[id]) { sent[id] = marks[id].t; body.marks[id] = marks[id]; if (byId[id]) body.cards[id] = byId[id]; }
  try {
    const has = Object.keys(sent).length;
    const r = await fetch(syncUrl, has ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), keepalive: keep === true } : { cache: 'no-store' });
    const j = await r.json();
    if (!j.marks) throw new Error(j.error || 'bad');
    for (const [id, t] of Object.entries(sent)) if (marks[id].t === t) dirty.delete(id);
    let changed = false;
    for (const [id, m] of Object.entries(j.marks)) if (!marks[id] || m.t > marks[id].t) { if (val(id) !== m.v) changed = true; marks[id] = m; dirty.delete(id); }
    for (const id of Object.keys(marks)) if (!j.marks[id] || marks[id].t > j.marks[id].t) { dirty.add(id); again = true; }
    if (j.sheet && j.sheet !== sheetUrl) { sheetUrl = j.sheet; store(LS.sheet, sheetUrl); changed = true; }
    store(LS.marks, marks); store(LS.dirty, [...dirty]);
    setState('ok');
    if (changed && !flying && !dlg.open) draw();
  } catch (e) { setState('err'); again = false; }
  busy = false;
  if (again) { again = false; if (dirty.size) schedule(); }
}
(function readLink() {
  const m = location.hash.match(/^#sync=([\w-]+)$/); if (!m) return;
  try {
    const u = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const ok = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec\?k=[\w-]+$/.test(u) || (location.hostname === 'localhost' && /^http:\/\/localhost:\d+\//.test(u));
    if (ok) { syncUrl = u; store(LS.sync, u); dirty = new Set(Object.keys(marks)); toast('スプレッドシートにつなぎました'); }
  } catch (e) { /* 壊れたリンクは無視 */ }
  history.replaceState(null, '', location.pathname);
})();
addEventListener('online', () => dirty.size && sync());
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (dirty.size) sync(true); } else sync(); });

/* ---------- 操作 ---------- */
$('#yes').onclick = () => choose(1); $('#no').onclick = () => choose(0); $('#undo').onclick = undo; $('#sync').onclick = openSync;
document.querySelector('nav').onclick = (e) => { const b = e.target.closest('button'); if (b) { view = b.dataset.view; draw(); } };
$('#seg').onclick = (e) => { const b = e.target.closest('button'); if (b) { seg = +b.dataset.seg; drawList(); } };
$('#chips').onclick = (e) => { const b = e.target.closest('button'); if (b) { cat = b.dataset.cat; drawList(); } };
$('#items').onclick = (e) => { const b = e.target.closest('button'); if (b) open_(b.dataset.open); };
addEventListener('keydown', (e) => { if (view !== 'pick' || dlg.open || e.repeat) return; if (e.key === 'ArrowRight') choose(1); if (e.key === 'ArrowLeft') choose(0); if (e.key === 'Backspace') undo(); });

// 分野がかたよらないように、分野ごとに均等にばらして並べる
function mix(list) {
  const g = {}; list.forEach((c) => (g[c.cat] ??= []).push(c));
  return Object.values(g).flatMap((a, k) => a.map((c, i) => [(i + (i ? .5 : k / 100)) / a.length, c])).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
setState(syncUrl ? 'wait' : 'off');
fetch('data.json').then((r) => r.json()).then((d) => {
  cards = d.cards; byId = Object.fromEntries(cards.map((c) => [c.id, c])); order = [cards[0], ...mix(cards).filter((c) => c !== cards[0])];
  draw(); sync();
}).catch(() => { $('#deck').innerHTML = '<div class="done"><p>読み込めませんでした。電波のあるところで、もう一度開いてください。</p></div>'; });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
