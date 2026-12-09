/* 끼록 — 내 폰에만 저장하는 1차 버전 (IndexedDB). 로그인·클라우드·그룹은 다음 단계. */
'use strict';

const $app = document.getElementById('app');
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const CAM_ICON = '<svg viewBox="0 0 28 28" fill="none"><path d="M4 9a2 2 0 0 1 2-2h2.5l1.6-2.4A1 1 0 0 1 10.9 4h6.2a1 1 0 0 1 .8.6L19.5 7H22a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9z" stroke="#191919" stroke-width="2" stroke-linejoin="round"/><circle cx="14" cy="14.5" r="4" stroke="#191919" stroke-width="2"/></svg>';

/* ---------- 저장소 (IndexedDB) ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('meal-diary', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('meals', { keyPath: 'id' });
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(mode) { return this.db.transaction('meals', mode).objectStore('meals'); },
  all() { return new Promise((res, rej) => { const q = this.tx('readonly').getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  put(m) { return new Promise((res, rej) => { const q = this.tx('readwrite').put(m); q.onsuccess = () => res(); q.onerror = () => rej(q.error); }); },
  del(id) { return new Promise((res, rej) => { const q = this.tx('readwrite').delete(id); q.onsuccess = () => res(); q.onerror = () => rej(q.error); }); },
  clear() { return new Promise((res, rej) => { const q = this.tx('readwrite').clear(); q.onsuccess = () => res(); q.onerror = () => rej(q.error); }); },
};

/* ---------- 상태 ---------- */
const now0 = new Date();
const S = { meals: [], tab: 'home', mode: 'calendar', y: now0.getFullYear(), m: now0.getMonth(), overlay: null, draft: null, detailDay: null, stream: null };

/* ---------- 유틸 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const won = n => (n == null || n === '') ? '' : Number(n).toLocaleString('ko-KR') + '원';
const hm = ts => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function slotOf(ts) { const h = new Date(ts).getHours(); if (h >= 5 && h < 11) return '아침'; if (h >= 11 && h < 15) return '점심'; if (h >= 15 && h < 17) return '간식'; if (h >= 17 && h < 22) return '저녁'; return '야식'; }
function toLocalInput(ts) { const d = new Date(ts); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; $app.appendChild(t); setTimeout(() => t.remove(), 2200); }
const mealsOfMonth = () => S.meals.filter(m => { const d = new Date(m.ts); return d.getFullYear() === S.y && d.getMonth() === S.m; });
const byDay = list => { const g = new Map(); list.slice().sort((a, b) => a.ts - b.ts).forEach(m => { const k = dayKey(m.ts); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }); return g; };
function shiftMonth(delta) { const d = new Date(S.y, S.m + delta, 1); S.y = d.getFullYear(); S.m = d.getMonth(); }

/* ---------- 사진 처리 ---------- */
function exifTime(buf) {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xFFD8) return null;
    let off = 2;
    while (off < v.byteLength) {
      const marker = v.getUint16(off); const len = v.getUint16(off + 2);
      if (marker === 0xFFE1 && v.getUint32(off + 4) === 0x45786966) {
        const t = off + 10; const le = v.getUint16(t) === 0x4949;
        const g16 = o => v.getUint16(o, le), g32 = o => v.getUint32(o, le);
        const readIfd = (ifd, want) => {
          const n = g16(ifd);
          for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (g16(e) === want) return { type: g16(e + 2), cnt: g32(e + 4), val: g32(e + 8) }; }
          return null;
        };
        const ifd0 = t + g32(t + 4);
        const sub = readIfd(ifd0, 0x8769); if (!sub) return null;
        const dt = readIfd(t + sub.val, 0x9003); if (!dt) return null;
        let s = ''; for (let i = 0; i < dt.cnt - 1; i++) s += String.fromCharCode(v.getUint8(t + dt.val + i));
        const m = s.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
        return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
      }
      off += 2 + len;
    }
  } catch (e) { /* 시간 정보 없음 */ }
  return null;
}
function squareFrom(source, sw, sh, size = 900) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const s = Math.min(sw, sh); c.getContext('2d').drawImage(source, (sw - s) / 2, (sh - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.82);
}
async function fromFile(file) {
  const buf = await file.arrayBuffer();
  const ts = exifTime(buf);
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const photo = squareFrom(img, img.naturalWidth, img.naturalHeight);
  URL.revokeObjectURL(url);
  return { photo, ts: ts || Date.now(), fromExif: !!ts };
}

/* ---------- 화면 그리기 ---------- */
function render() {
  $app.innerHTML = '';
  const main = document.createElement('div'); main.className = 'screen';
  main.innerHTML = ({ home: homeHTML, summary: summaryHTML, group: groupHTML, settings: settingsHTML })[S.tab]();
  $app.appendChild(main);
  const tabs = document.createElement('nav'); tabs.className = 'tabbar';
  tabs.innerHTML = [['home', '홈'], ['summary', '요약'], ['group', '그룹'], ['settings', '설정']].map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('');
  $app.appendChild(tabs);
  if (S.tab === 'home') { const f = document.createElement('button'); f.className = 'fab'; f.dataset.act = 'camera'; f.setAttribute('aria-label', '촬영'); f.innerHTML = CAM_ICON; $app.appendChild(f); }
  if (S.overlay === 'camera') cameraUI();
  if (S.overlay === 'record') recordUI();
  if (S.overlay === 'detail') detailUI();
}

function segHTML() { return `<div class="segrow"><div class="seg"><button data-mode="calendar" class="${S.mode === 'calendar' ? 'on' : ''}">달력</button><button data-mode="timeline" class="${S.mode === 'timeline' ? 'on' : ''}">타임라인</button></div></div>`; }

function homeHTML() { return S.mode === 'calendar' ? calendarHTML() : timelineHTML(); }

function calendarHTML() {
  const list = mealsOfMonth(); const g = byDay(list);
  const first = new Date(S.y, S.m, 1).getDay(); const last = new Date(S.y, S.m + 1, 0).getDate();
  const today = dayKey(Date.now());
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<div class="cell void"><span class="d">0</span><div class="ph"></div></div>';
  for (let d = 1; d <= last; d++) {
    const k = `${S.y}-${S.m + 1}-${d}`; const ms = g.get(k);
    const cls = ['cell', ms ? 'has' : 'empty', k === today ? 'today' : ''].join(' ');
    const style = ms ? ` style="background-image:url(${ms[0].photo})"` : '';
    const badge = ms && ms.length > 1 ? `<b>${ms.length}</b>` : '';
    cells += `<div class="${cls}" ${ms ? `data-day="${k}"` : ''}><span class="d">${d}</span><div class="ph badge"${style}>${badge}</div></div>`;
  }
  const total = list.reduce((a, m) => a + (Number(m.amount) || 0), 0);
  const alc = new Set(list.filter(m => m.alcohol).map(m => dayKey(m.ts))).size;
  return `<div class="top"><div class="bigmonth"><span class="n">${S.m + 1}</span><span class="y">${S.y}</span><span class="m">월</span></div><div class="nav"><button data-nav="-1" aria-label="이전 달">‹</button><button data-nav="1" aria-label="다음 달">›</button></div></div>
  ${segHTML()}
  <div class="scroll"><div class="weekdays">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="grid">${cells}</div>
  <div class="card stats"><div><div class="k">식사</div><div class="v">${list.length}끼</div></div><div><div class="k">지출</div><div class="v">${won(total) || '0원'}</div></div><div><div class="k">술</div><div class="v">${alc}일</div></div></div>
  ${list.length ? '' : '<p class="empty-msg t3">이번 달 기록이 아직 없어요.<br>아래 카메라 버튼으로 첫 식사를 남겨보세요.</p>'}</div>`;
}

function timelineHTML() {
  const g = byDay(S.meals); const keys = [...g.keys()].reverse(); const today = dayKey(Date.now());
  const rots = [-5, 1, 5], xs = [0, 92, 184];
  const body = keys.map(k => {
    const ms = g.get(k); const d = new Date(ms[0].ts);
    const rests = [...new Set(ms.map(m => m.restaurant))];
    const title = (k === today ? '오늘 · ' : '') + `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
    const sub = rests[0] + (rests.length > 1 ? ` 외 ${rests.length - 1}곳` : '');
    const pols = ms.slice(0, 3).map((m, i) => `<div class="pol" style="left:${xs[i]}px;transform:rotate(${rots[i]}deg);z-index:${i}"><div class="p" style="background-image:url(${m.photo})"></div></div>`).join('');
    return `<div class="day" data-day="${k}"><h3>${esc(title)}</h3><div class="t2 muted">${esc(sub)}</div><div class="fan">${pols}</div></div>`;
  }).join('');
  return `<div class="top"><h1>끼록</h1></div>${segHTML()}<div class="scroll">${body || '<p class="empty-msg t3">아직 기록이 없어요.<br>아래 카메라 버튼으로 첫 식사를 남겨보세요.</p>'}</div>`;
}

function summaryHTML() {
  const list = mealsOfMonth();
  const total = list.reduce((a, m) => a + (Number(m.amount) || 0), 0);
  const paid = list.filter(m => m.amount);
  const alc = new Set(list.filter(m => m.alcohol).map(m => dayKey(m.ts))).size;
  const rc = {}; list.forEach(m => { rc[m.restaurant] = rc[m.restaurant] || { n: 0, sum: 0 }; rc[m.restaurant].n++; rc[m.restaurant].sum += Number(m.amount) || 0; });
  const top = Object.entries(rc).sort((a, b) => b[1].n - a[1].n).slice(0, 5);
  return `<div class="top"><div class="bigmonth"><span class="m" style="font-size:var(--font-size-t10);padding:0">${S.y}년 ${S.m + 1}월</span></div><div class="nav"><button data-nav="-1">‹</button><button data-nav="1">›</button></div></div>
  <div class="scroll"><div class="card stats" style="margin-top:0"><div><div class="k">총 지출</div><div class="v">${won(total) || '0원'}</div></div><div><div class="k">식사</div><div class="v">${list.length}끼</div></div><div><div class="k">술 마신 날</div><div class="v">${alc}일</div></div></div>
  <div class="card stats" style="grid-template-columns:1fr 1fr"><div><div class="k">한 끼 평균</div><div class="v">${paid.length ? won(Math.round(total / paid.length)) : '-'}</div></div><div><div class="k">기록한 날</div><div class="v">${new Set(list.map(m => dayKey(m.ts))).size}일</div></div></div>
  <h3 class="t3 bold" style="margin:var(--spacing-x5) 0 var(--spacing-x2)">자주 간 식당</h3>
  <div class="card list">${top.length ? top.map(([n, v]) => `<div class="r"><span>${esc(n)}</span><span class="muted t3">${v.n}회 · ${won(v.sum) || '-'}</span></div>`).join('') : '<p class="muted t3">이번 달 기록이 없어요.</p>'}</div>
  <p class="note">금액은 내가 낸 금액만 합산해요.</p></div>`;
}

function groupHTML() {
  return `<div class="top"><h1>그룹</h1></div><div class="scroll" style="padding-top:80px"><h2 style="font-size:var(--font-size-t8);line-height:var(--line-height-t8)">친구와 함께 볼 수 있어요</h2>
  <p class="muted t4" style="margin-top:8px">그룹을 만들거나 초대 링크로 참가하면<br>서로의 식사 기록을 볼 수 있어요.</p>
  <p class="subtle t3" style="margin-top:12px">그룹은 선택 사항이에요. 혼자서도 모든 기능을 쓸 수 있어요.</p>
  <p class="note" style="margin-top:24px">준비 중이에요. 카카오 로그인을 붙인 뒤 열려요.</p></div>`;
}

function settingsHTML() {
  return `<div class="top"><h1>설정</h1></div><div class="scroll"><div class="card"><div class="bold t4">내 폰에만 저장돼요</div><p class="muted t3" style="margin-top:4px">지금은 이 기기 안에만 기록이 있어요. 로그인을 붙이면 폰을 바꿔도 이어서 쓸 수 있어요. 기록 ${S.meals.length}개</p></div>
  <div style="display:grid;gap:10px;margin-top:20px"><button class="btn ghost" data-act="export">기록 내려받기 (JSON)</button><button class="btn danger" data-act="wipe">모든 기록 지우기</button></div></div>`;
}

/* ---------- 촬영 ---------- */
function cameraUI() {
  const el = document.createElement('div'); el.className = 'screen cam';
  el.innerHTML = `<button class="close" data-act="close-cam" aria-label="닫기">×</button><video playsinline muted autoplay></video><div class="msg t4" hidden></div><div class="guide"></div><div class="hint">식사가 잘 보이게 찍어주세요</div>
  <div class="bar"><button class="side" data-act="album"><span>🖼</span>앨범</button><button class="shutter" data-act="shoot" aria-label="촬영"></button><button class="side" data-act="flip"><span>⟲</span>전환</button></div>
  <input type="file" accept="image/*" hidden id="album">`;
  $app.appendChild(el);
  startStream(el);
}
let facing = 'environment';
async function startStream(el) {
  stopStream();
  const v = $('video', el), msg = $('.msg', el);
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
    v.srcObject = S.stream;
  } catch (e) {
    msg.hidden = false; msg.innerHTML = '카메라를 켤 수 없어요.<br>앨범에서 사진을 골라주세요.';
    $('.shutter', el).disabled = true;
  }
}
function stopStream() { if (S.stream) { S.stream.getTracks().forEach(t => t.stop()); S.stream = null; } }
function closeOverlay() { stopStream(); S.overlay = null; S.draft = null; render(); }
function openDraft(photo, ts, fromExif) {
  stopStream();
  const last = S.meals.slice().sort((a, b) => b.ts - a.ts)[0];
  S.draft = { photo, ts, fromExif, restaurant: '', menus: [], amount: '', alcohol: false, memo: '' };
  S.overlay = 'record'; render();
}

/* ---------- 기록 ---------- */
function recordUI() {
  const d = S.draft;
  const rests = [...new Set(S.meals.map(m => m.restaurant))];
  const el = document.createElement('div'); el.className = 'screen rec';
  const menusFor = () => [...new Set(S.meals.filter(m => m.restaurant === d.restaurant.trim()).flatMap(m => m.menus))];
  el.innerHTML = `<div class="head"><button class="back" data-act="close-rec" aria-label="닫기">×</button><h2>식사 기록</h2></div>
  <div class="scroll" style="padding-bottom:120px">
    <div class="preview" style="background-image:url(${d.photo})"></div>
    <div class="field"><label>먹은 시각 · <span id="slot">${slotOf(d.ts)}</span></label><input class="input" id="ts" type="datetime-local" value="${toLocalInput(d.ts)}">
      <div class="note">${d.fromExif ? '사진에 저장된 촬영 시각을 불러왔어요. 틀리면 고쳐주세요.' : '지금 시각이에요. 틀리면 고쳐주세요.'}</div></div>
    <div class="field"><label>식당</label><input class="input" id="rest" list="rests" placeholder="식당 이름" value="${esc(d.restaurant)}" autocomplete="off"><datalist id="rests">${rests.map(r => `<option value="${esc(r)}">`).join('')}</datalist></div>
    <div class="field"><label>메뉴</label><div class="chips" id="menuchips"></div><div style="display:flex;gap:8px;margin-top:8px"><input class="input" id="menu" placeholder="직접 입력해서 추가" autocomplete="off"><button class="chip" data-act="add-menu" style="flex:none">추가</button></div></div>
    <div class="field"><label>내가 낸 금액 (선택)</label><input class="input" id="amt" type="number" inputmode="numeric" placeholder="예: 9000" value="${esc(d.amount)}"></div>
    <div class="field row"><span class="bold t3">술을 마셨어요</span><button class="sw ${d.alcohol ? 'on' : ''}" id="alc" aria-label="술"></button></div>
    <div class="field"><label>메모 (선택)</label><input class="input" id="memo" placeholder="한 줄 메모" value="${esc(d.memo)}"></div>
  </div>
  <div class="bottom"><button class="btn" data-act="save" id="save">저장하기</button></div>`;
  $app.appendChild(el);
  const paint = () => {
    const known = menusFor();
    const all = [...new Set([...known, ...d.menus])];
    $('#menuchips', el).innerHTML = all.length ? all.map(m => `<button class="chip ${d.menus.includes(m) ? 'on' : ''}" data-menu="${esc(m)}">${esc(m)}</button>`).join('') : '<span class="note">메뉴를 입력해서 추가해주세요.</span>';
    $('#save', el).disabled = !(d.restaurant.trim() && d.menus.length);
  };
  paint();
  $('#ts', el).oninput = e => { const t = new Date(e.target.value).getTime(); if (!isNaN(t)) { d.ts = t; $('#slot', el).textContent = slotOf(t); } };
  $('#rest', el).oninput = e => { d.restaurant = e.target.value; paint(); };
  $('#amt', el).oninput = e => { d.amount = e.target.value; };
  $('#memo', el).oninput = e => { d.memo = e.target.value; };
  $('#alc', el).onclick = e => { d.alcohol = !d.alcohol; e.currentTarget.classList.toggle('on', d.alcohol); };
  const addMenu = () => { const i = $('#menu', el); const v = i.value.trim(); if (v && !d.menus.includes(v)) d.menus.push(v); i.value = ''; paint(); };
  $('[data-act=add-menu]', el).onclick = addMenu;
  $('#menu', el).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addMenu(); } };
  el.addEventListener('click', e => { const c = e.target.closest('[data-menu]'); if (!c) return; const m = c.dataset.menu; d.menus = d.menus.includes(m) ? d.menus.filter(x => x !== m) : [...d.menus, m]; paint(); });
}

/* ---------- 하루 상세 ---------- */
function detailUI() {
  const ms = (S.meals.filter(m => dayKey(m.ts) === S.detailDay)).sort((a, b) => a.ts - b.ts);
  if (!ms.length) { S.overlay = null; return render(); }
  const d = new Date(ms[0].ts);
  const el = document.createElement('div'); el.className = 'screen detail';
  el.innerHTML = `<div class="head"><button class="back" data-act="close-detail" aria-label="뒤로">‹</button><div style="flex:1"><h2>${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일</h2><div class="t2 muted">식사 ${ms.length}번</div></div></div>
  <div class="pager" id="pager">${ms.map(m => `<div class="bigpol"><div class="p" style="background-image:url(${m.photo})"></div><div class="cap"><div class="t2 muted">${esc(m.restaurant)} · ${slotOf(m.ts)} · ${hm(m.ts)}</div><div class="t">${esc(m.menus.join(', '))}</div></div></div>`).join('')}</div>
  <div class="dots" id="dots">${ms.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
  <div class="scroll" style="padding-top:0"><div class="card info" id="info"></div><button class="btn danger" data-act="delete" style="margin-top:16px">이 기록 삭제</button></div>`;
  $app.appendChild(el);
  let cur = 0;
  const info = i => { const m = ms[i]; cur = i; $('#info', el).innerHTML = `<div class="r"><span>금액</span><span>${won(m.amount) || '-'}</span></div><div class="r"><span>술</span><span>${m.alcohol ? '마셨어요' : '마시지 않음'}</span></div><div class="r"><span>메모</span><span>${esc(m.memo) || '-'}</span></div>`; [...$('#dots', el).children].forEach((x, j) => x.classList.toggle('on', j === i)); };
  info(0);
  $('#pager', el).addEventListener('scroll', e => { const p = e.currentTarget; const i = Math.round(p.scrollLeft / p.clientWidth); if (i !== cur && ms[i]) info(i); }, { passive: true });
  el.querySelector('[data-act=delete]').onclick = async () => { if (!confirm('이 기록을 삭제할까요?')) return; await DB.del(ms[cur].id); S.meals = await DB.all(); S.overlay = null; render(); toast('삭제했어요'); };
}

/* ---------- 이벤트 ---------- */
$app.addEventListener('click', async e => {
  const t = e.target.closest('button, [data-day]'); if (!t) return;
  if (t.dataset.tab) { S.tab = t.dataset.tab; return render(); }
  if (t.dataset.mode) { S.mode = t.dataset.mode; return render(); }
  if (t.dataset.nav) { shiftMonth(+t.dataset.nav); return render(); }
  if (t.dataset.day) { S.detailDay = t.dataset.day; S.overlay = 'detail'; return render(); }
  switch (t.dataset.act) {
    case 'camera': S.overlay = 'camera'; render(); break;
    case 'close-cam': case 'close-rec': closeOverlay(); break;
    case 'close-detail': S.overlay = null; render(); break;
    case 'flip': facing = facing === 'environment' ? 'user' : 'environment'; startStream($('.cam')); break;
    case 'album': $('#album').click(); $('#album').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { const r = await fromFile(f); openDraft(r.photo, r.ts, r.fromExif); } catch (err) { toast('사진을 열 수 없어요'); } }; break;
    case 'shoot': { const v = $('.cam video'); if (!v.videoWidth) return; openDraft(squareFrom(v, v.videoWidth, v.videoHeight), Date.now(), false); break; }
    case 'save': {
      const d = S.draft; if (!d.restaurant.trim() || !d.menus.length) return;
      await DB.put({ id: String(Date.now()) + Math.random().toString(16).slice(2, 6), ts: d.ts, restaurant: d.restaurant.trim(), menus: d.menus, amount: d.amount === '' ? null : Number(d.amount), alcohol: d.alcohol, memo: d.memo.trim(), photo: d.photo });
      S.meals = await DB.all(); const dt = new Date(d.ts); S.y = dt.getFullYear(); S.m = dt.getMonth(); S.overlay = null; S.draft = null; S.tab = 'home'; render(); toast('저장했어요'); break;
    }
    case 'export': { const blob = new Blob([JSON.stringify(S.meals.map(({ photo, ...r }) => r), null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'meal-diary.json'; a.click(); break; }
    case 'wipe': if (confirm('모든 기록을 지울까요? 되돌릴 수 없어요.')) { await DB.clear(); S.meals = []; render(); toast('지웠어요'); } break;
  }
});

(async function init() {
  try { await DB.open(); S.meals = await DB.all(); } catch (e) { console.error(e); }
  render();
})();
