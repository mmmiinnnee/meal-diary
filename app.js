/* 끼록 — 내 폰에만 저장하는 1차 버전 (IndexedDB). 로그인·클라우드·그룹은 다음 단계. */
'use strict';

const $app = document.getElementById('app');
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const svg = d => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${d}"/></svg>`;
const line = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  home: svg('M3.5 10L12 2.5L20.5 10V21H3.5Z'),
  find: svg('M10 2.5a7.5 7.5 0 1 0 0 15a7.5 7.5 0 1 0 0-15zM10 6a4 4 0 1 1 0 8a4 4 0 1 1 0-8zM13.8 16.3l2.5-2.5L22 19.5L19.5 22z'),
  summary: svg('M3 11h4.5v10H3zM9.75 3h4.5v18h-4.5zM16.5 8H21v13h-4.5z'),
  group: svg('M4.25 4h5.5v5.5h-5.5zM2 20v-6l2.5-2.5h5L12 14v6zM14.25 4h5.5v5.5h-5.5zM12.75 20v-6.8l1.75-1.7h5L22 14v6z'),
  camera: line('M3 7h4.5L9 4.5h6L16.5 7H21v13H3zM12 9.5a4 4 0 1 0 0 8a4 4 0 1 0 0-8z'),
  back: line('M15 4l-8 8l8 8'), prev: line('M14.5 6l-6 6l6 6'), next: line('M9.5 6l6 6l-6 6'), close: line('M5 5l14 14M19 5L5 19'),
};
const SLOTS = ['아침', '점심', '저녁', '간식'];
const nameOf = m => m.restaurant || '식당 미입력';
const mealSlot = m => m.slot || slotOf(m.ts);
const bg = url => `style="background-image:url(${url})"`;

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
const S = { meals: [], tab: 'home', mode: 'calendar', y: now0.getFullYear(), m: now0.getMonth(), overlay: null, draft: null, detailDay: null, stream: null, q: '', find: 'restaurant', period: 'month' };

/* ---------- 유틸 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const won = n => (n == null || n === '') ? '' : Number(n).toLocaleString('ko-KR') + '원';
const hm = ts => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function slotOf(ts) { const h = new Date(ts).getHours(); if (h >= 4 && h < 11) return '아침'; if (h >= 11 && h < 15) return '점심'; if (h >= 15 && h < 17) return '간식'; return '저녁'; }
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
const iconBtn = (act, icon, label) => `<button class="iconbtn" data-act="${act}" aria-label="${label}">${ICON[icon]}</button>`;
const monthHead = () => `<div class="head"><h1 class="month">${S.m + 1}월</h1><span class="year t4">${S.y}</span><button class="iconbtn" data-nav="-1" aria-label="이전 달">${ICON.prev}</button><button class="iconbtn" data-nav="1" aria-label="다음 달">${ICON.next}</button><span class="grow"></span><button class="txt" data-act="settings">설정</button></div>`;

function render() {
  $app.querySelectorAll(':scope > :not(.splash)').forEach(x => x.remove());
  const main = document.createElement('div'); main.className = 'screen';
  main.innerHTML = ({ home: homeHTML, find: findHTML, summary: summaryHTML, group: groupHTML, settings: settingsHTML })[S.tab]();
  $app.appendChild(main);
  if (S.tab !== 'settings') {
    const tabs = document.createElement('nav'); tabs.className = 'tabbar';
    tabs.innerHTML = [['home', '홈'], ['find', '찾기'], ['summary', '요약'], ['group', '그룹']].map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${ICON[k]}${l}</button>`).join('');
    $app.appendChild(tabs);
  }
  if (S.tab === 'home') { const f = document.createElement('button'); f.className = 'fab'; f.dataset.act = 'camera'; f.setAttribute('aria-label', '촬영'); f.innerHTML = ICON.camera; $app.appendChild(f); }
  if (S.tab === 'find') bindFind(main);
  if (S.overlay === 'camera') cameraUI();
  if (S.overlay === 'record') recordUI();
  if (S.overlay === 'detail') detailUI();
}

function homeHTML() {
  const seg = `<div class="segrow"><div class="seg"><button data-mode="calendar" class="${S.mode === 'calendar' ? 'on' : ''}">달력</button><button data-mode="timeline" class="${S.mode === 'timeline' ? 'on' : ''}">타임라인</button></div></div>`;
  return monthHead() + seg + `<div class="scroll">${S.mode === 'calendar' ? calendarHTML() : timelineHTML()}</div>`;
}

function calendarHTML() {
  const g = byDay(mealsOfMonth());
  const first = new Date(S.y, S.m, 1).getDay(); const last = new Date(S.y, S.m + 1, 0).getDate();
  const today = dayKey(Date.now());
  let cells = '<div class="cell void"></div>'.repeat(first);
  for (let d = 1; d <= last; d++) {
    const k = `${S.y}-${S.m + 1}-${d}`; const ms = g.get(k);
    cells += `<div class="cell ${ms ? 'has' : ''} ${k === today ? 'today' : ''}" ${ms ? `data-day="${k}"` : ''}><span class="d">${d}</span><div class="ph" ${ms ? bg(ms[0].photo) : ''}></div></div>`;
  }
  return `<div class="weekdays">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="grid">${cells}</div>`;
}

function timelineHTML() {
  const g = byDay(mealsOfMonth()); const today = dayKey(Date.now());
  const rots = [-4, 1, 5], xs = [0, 92, 184];
  return [...g.keys()].reverse().map(k => {
    const ms = g.get(k); const d = new Date(ms[0].ts);
    const title = (k === today ? '오늘 · ' : '') + `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
    const pols = ms.slice(0, 3).map((m, i) => `<div class="pol" style="left:${xs[i]}px;transform:rotate(${rots[i]}deg);z-index:${i}"><div class="p" ${bg(m.photo)}></div></div>`).join('');
    return `<div class="day" data-day="${k}"><h3>${title}</h3><div class="fan">${pols}</div></div>`;
  }).join('') || '<p class="empty-msg t3">이번 달 기록이 아직 없어요.<br>아래 카메라 버튼으로 첫 식사를 남겨보세요.</p>';
}

/* ---------- 찾기 ---------- */
const FIND = [['restaurant', '식당'], ['menu', '메뉴'], ['with', '누구와'], ['date', '날짜']];
function findRows() {
  const g = new Map();
  S.meals.slice().sort((a, b) => b.ts - a.ts).forEach(m => {
    const d = new Date(m.ts);
    const keys = { restaurant: m.restaurant ? [m.restaurant] : [], menu: m.menus, with: m.with || [], date: [`${d.getMonth() + 1}월 ${d.getDate()}일`] }[S.find];
    keys.forEach(k => { if (!g.has(k)) g.set(k, []); g.get(k).push(m); });
  });
  const q = S.q.trim().toLowerCase();
  return [...g].filter(([k]) => k.toLowerCase().includes(q)).map(([k, ms]) => `<div class="row" data-day="${dayKey(ms[0].ts)}"><div class="thumb" ${bg(ms[0].photo)}></div><div class="main"><b>${esc(k)}</b><span class="t3 muted">마지막 ${new Date(ms[0].ts).getMonth() + 1}월 ${new Date(ms[0].ts).getDate()}일</span></div><span class="t4 subtle">${ms.length}번</span></div>`).join('') || '<p class="empty-msg t3">찾는 기록이 없어요.</p>';
}
function findHTML() {
  return `<div class="head"><h1>찾기</h1></div><div class="scroll"><input class="input" id="q" placeholder="식당, 메뉴, 사람 검색" value="${esc(S.q)}" autocomplete="off"><div class="chips">${FIND.map(([k, l]) => `<button class="chip ${S.find === k ? 'on' : ''}" data-find="${k}">${l}</button>`).join('')}</div><div id="rows" style="margin-top:12px">${findRows()}</div></div>`;
}
function bindFind(root) { $('#q', root).oninput = e => { S.q = e.target.value; $('#rows', root).innerHTML = findRows(); }; }

/* ---------- 요약 ---------- */
function summaryHTML() {
  const week = S.period === 'week';
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const list = week ? S.meals.filter(m => m.ts >= start.getTime() && m.ts < start.getTime() + 7 * 864e5) : mealsOfMonth();
  const total = list.reduce((a, m) => a + (Number(m.amount) || 0), 0);
  const alc = new Set(list.filter(m => m.alcohol).map(m => dayKey(m.ts))).size;
  const rank = pick => { const c = {}; list.forEach(m => pick(m).forEach(k => { c[k] = (c[k] || 0) + 1; })); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5); };
  const sec = (title, items) => items.length ? `<div class="sec"><h3>${title}</h3>${items.map(([n, v]) => `<div class="row" style="cursor:default"><div class="main"><b>${esc(n)}</b></div><span class="t4 subtle">${v}번</span></div>`).join('')}</div>` : '';
  const nav = week ? '' : `<button class="iconbtn" data-nav="-1" aria-label="이전 달">${ICON.prev}</button><button class="iconbtn" data-nav="1" aria-label="다음 달">${ICON.next}</button>`;
  return `<div class="head"><h1>${week ? '이번 주' : (S.m + 1) + '월'}</h1>${nav}</div><div class="scroll">
  <div class="chips"><button class="chip ${week ? 'on' : ''}" data-period="week">주</button><button class="chip ${week ? '' : 'on'}" data-period="month">월</button></div>
  <div class="stats"><div><span class="t3 muted">식사</span><b>${list.length}끼</b></div><div><span class="t3 muted">지출</span><b>${won(total) || '0원'}</b></div><div><span class="t3 muted">술</span><b>${alc}일</b></div></div>
  ${sec('자주 간 식당', rank(m => m.restaurant ? [m.restaurant] : []))}${sec('함께 많이 먹은 사람', rank(m => m.with || []))}
  <p class="t2 subtle sec">적은 기록이 있는 항목만 보여요. 금액은 내가 낸 금액만 합산해요.</p></div>`;
}

function groupHTML() {
  return `<div class="head"><h1>그룹</h1></div><div class="scroll" style="padding-top:96px"><h2 style="font-size:var(--font-size-t8);line-height:var(--line-height-t8)">친구와 함께 볼 수 있어요</h2>
  <p class="muted" style="margin-top:12px">그룹을 만들거나 초대 링크로 참가하면<br>서로의 식사 기록을 볼 수 있어요.</p>
  <p class="subtle t3" style="margin-top:12px">그룹은 선택 사항이에요. 혼자서도 모든 기능을 쓸 수 있어요.</p>
  <p class="muted t3 sec">준비 중이에요. 카카오 로그인을 붙인 뒤 열려요.</p></div>`;
}

function settingsHTML() {
  return `<div class="head">${iconBtn('close-settings', 'back', '뒤로')}<h2>설정</h2></div><div class="scroll"><div class="info" style="margin-top:0;gap:4px"><b>내 폰에만 저장돼요</b><p class="muted t3">지금은 이 기기 안에만 기록이 있어요. 로그인을 붙이면 폰을 바꿔도 이어서 쓸 수 있어요. 기록 ${S.meals.length}개</p></div>
  <div style="display:grid;gap:8px;margin-top:32px"><button class="btn weak" data-act="export">기록 내려받기 (JSON)</button><button class="btn critical" data-act="wipe">모든 기록 지우기</button></div></div>`;
}

/* ---------- 촬영 ---------- */
function cameraUI() {
  const el = document.createElement('div'); el.className = 'screen cam';
  el.innerHTML = `<div class="head">${iconBtn('close-cam', 'close', '닫기')}</div>
  <div class="view"><video playsinline muted autoplay></video><div class="msg t4" hidden></div></div><p class="hint t4">식사가 잘 보이게 찍어주세요</p>
  <div class="bar"><button class="side" data-act="album">앨범</button><button class="shutter" data-act="shoot" aria-label="촬영"></button><button class="side" data-act="flip">전환</button></div>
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
  S.draft = { photo, ts, fromExif, slot: slotOf(ts), restaurant: '', menus: [], with: [], amount: '', alcohol: false, memo: '' };
  S.overlay = 'record'; render();
}

/* ---------- 기록: 사진만 있으면 저장 ---------- */
function recordUI() {
  const d = S.draft;
  const recent = S.meals.slice().sort((a, b) => b.ts - a.ts);
  const rests = [...new Set(recent.map(m => m.restaurant).filter(Boolean))].slice(0, 3);
  const el = document.createElement('div'); el.className = 'screen rec';
  el.innerHTML = `<div class="head">${iconBtn('close-rec', 'close', '닫기')}<h2>식사 기록</h2></div>
  <div class="scroll photo-first">
    <div class="preview" ${bg(d.photo)}></div>
    <p class="t2 muted" style="margin:8px 0">${d.fromExif ? '사진에서 시각을 가져왔어요' : '지금 시각이에요. 틀리면 고쳐주세요'}</p>
    <input class="input" id="ts" type="datetime-local" value="${toLocalInput(d.ts)}">
    <div class="group"><span class="lab">끼니</span><div class="chips" id="slots"></div></div>
    <div class="group"><span class="lab">식당</span><input class="input" id="rest" placeholder="식당 이름 입력" value="${esc(d.restaurant)}" autocomplete="off"><div class="chips" id="rests"></div></div>
    <div class="group"><span class="lab">메뉴</span><div class="addline"><input class="input" id="menu" placeholder="메뉴 이름 입력" autocomplete="off"><button class="chip" data-act="add-menu">추가</button></div><div class="chips" id="menus" style="margin-top:8px"></div></div>
    <div class="group"><span class="lab">누구와</span><div class="addline"><input class="input" id="who" placeholder="이름 입력" autocomplete="off"><button class="chip" data-act="add-who">추가</button></div><div class="chips" id="whos" style="margin-top:8px"></div></div>
    <div class="group"><span class="lab">금액 · 내가 낸 금액</span><input class="input" id="amt" type="number" inputmode="numeric" placeholder="예: 9000" value="${esc(d.amount)}"></div>
    <div class="group"><span class="lab">더 적기 (선택)</span><input class="input" id="memo" placeholder="한 줄 메모" value="${esc(d.memo)}"><div class="chips"><button class="chip" id="alc">술</button></div></div>
  </div>
  <div class="bottom"><button class="btn" data-act="save">저장</button></div>`;
  $app.appendChild(el);
  const chip = (key, value, on) => `<button class="chip ${on ? 'on' : ''}" data-pick="${key}" data-v="${esc(value)}">${esc(value)}</button>`;
  const known = key => [...new Set([...recent.flatMap(m => m[key] || []), ...d[key]])].slice(0, 8);
  const paint = () => {
    $('#slots', el).innerHTML = SLOTS.map(s => chip('slot', s, d.slot === s)).join('');
    $('#rests', el).innerHTML = rests.map(r => chip('restaurant', r, d.restaurant === r)).join('');
    $('#menus', el).innerHTML = known('menus').map(m => chip('menus', m, d.menus.includes(m))).join('');
    $('#whos', el).innerHTML = known('with').map(w => chip('with', w, d.with.includes(w))).join('');
    $('#alc', el).className = 'chip' + (d.alcohol ? ' on' : '');
  };
  paint();
  $('#ts', el).oninput = e => { const t = new Date(e.target.value).getTime(); if (!isNaN(t)) { d.ts = t; d.slot = slotOf(t); paint(); } };
  $('#rest', el).oninput = e => { d.restaurant = e.target.value; paint(); };
  $('#amt', el).oninput = e => { d.amount = e.target.value; };
  $('#memo', el).oninput = e => { d.memo = e.target.value; };
  $('#alc', el).onclick = () => { d.alcohol = !d.alcohol; paint(); };
  const adder = (input, key, act) => {
    const add = () => { const i = $(input, el); const v = i.value.trim(); if (v && !d[key].includes(v)) d[key].push(v); i.value = ''; paint(); };
    $(`[data-act=${act}]`, el).onclick = add;
    $(input, el).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    return add;
  };
  const flush = [adder('#menu', 'menus', 'add-menu'), adder('#who', 'with', 'add-who')];
  $('[data-act=save]', el).addEventListener('click', () => flush.forEach(f => f()));
  el.addEventListener('click', e => {
    const c = e.target.closest('[data-pick]'); if (!c) return; const k = c.dataset.pick, v = c.dataset.v;
    if (k === 'slot') d.slot = v;
    else if (k === 'restaurant') { d.restaurant = d.restaurant === v ? '' : v; $('#rest', el).value = d.restaurant; }
    else d[k] = d[k].includes(v) ? d[k].filter(x => x !== v) : [...d[k], v];
    paint();
  });
}

/* ---------- 하루 상세 ---------- */
function detailUI() {
  const ms = (S.meals.filter(m => dayKey(m.ts) === S.detailDay)).sort((a, b) => a.ts - b.ts);
  if (!ms.length) { S.overlay = null; return render(); }
  const d = new Date(ms[0].ts);
  const el = document.createElement('div'); el.className = 'screen detail';
  el.innerHTML = `<div class="head">${iconBtn('close-detail', 'back', '뒤로')}<h2>${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일</h2></div>
  <div class="scroll photo-first"><div class="pager" id="pager">${ms.map(m => `<div class="bigpol"><div class="p" ${bg(m.photo)}></div><div class="cap"><div class="t3 muted">${m.restaurant ? esc(m.restaurant) + ' · ' : ''}${mealSlot(m)} · ${hm(m.ts)}</div><div class="t">${esc(m.menus.join(', '))}</div></div></div>`).join('')}</div>
  <div class="dots" id="dots" ${ms.length > 1 ? '' : 'hidden'}>${ms.map(() => '<i></i>').join('')}</div><div class="info" id="info"></div></div>
  <div class="bottom"><button class="btn critical" data-act="delete">이 기록 삭제</button></div>`;
  $app.appendChild(el);
  let cur = 0;
  const info = i => {
    const m = ms[i]; cur = i;
    const rows = [['누구와', esc((m.with || []).join(', '))], ['금액', won(m.amount)], ['술', m.alcohol ? '마심' : ''], ['메모', esc(m.memo)]].filter(r => r[1]);
    $('#info', el).innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('');
    $('#info', el).hidden = !rows.length; $('#info', el).style.display = rows.length ? '' : 'none';
    [...$('#dots', el).children].forEach((x, j) => x.classList.toggle('on', j === i));
  };
  info(0);
  $('#pager', el).addEventListener('scroll', e => { const p = e.currentTarget; const i = Math.round(p.scrollLeft / p.clientWidth); if (i !== cur && ms[i]) info(i); }, { passive: true });
  $('[data-act=delete]', el).onclick = async () => { if (!confirm('이 기록을 삭제할까요?')) return; await DB.del(ms[cur].id); S.meals = await DB.all(); S.overlay = null; render(); toast('삭제했어요'); };
}

/* ---------- 이벤트 ---------- */
$app.addEventListener('click', async e => {
  const t = e.target.closest('button, [data-day]'); if (!t) return;
  if (t.dataset.tab) { S.tab = t.dataset.tab; return render(); }
  if (t.dataset.mode) { S.mode = t.dataset.mode; return render(); }
  if (t.dataset.find) { S.find = t.dataset.find; return render(); }
  if (t.dataset.period) { S.period = t.dataset.period; return render(); }
  if (t.dataset.nav) { shiftMonth(+t.dataset.nav); return render(); }
  if (t.dataset.day) { S.detailDay = t.dataset.day; S.overlay = 'detail'; return render(); }
  switch (t.dataset.act) {
    case 'camera': S.overlay = 'camera'; render(); break;
    case 'settings': S.tab = 'settings'; render(); break;
    case 'close-settings': S.tab = 'home'; render(); break;
    case 'close-cam': case 'close-rec': closeOverlay(); break;
    case 'close-detail': S.overlay = null; render(); break;
    case 'flip': facing = facing === 'environment' ? 'user' : 'environment'; startStream($('.cam')); break;
    case 'album': $('#album').click(); $('#album').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { const r = await fromFile(f); openDraft(r.photo, r.ts, r.fromExif); } catch (err) { toast('사진을 열 수 없어요'); } }; break;
    case 'shoot': { const v = $('.cam video'); if (!v.videoWidth) return; openDraft(squareFrom(v, v.videoWidth, v.videoHeight), Date.now(), false); break; }
    case 'save': {
      const d = S.draft; if (!d) return;
      S.draft = null;
      await DB.put({ id: String(Date.now()) + Math.random().toString(16).slice(2, 6), ts: d.ts, slot: d.slot, restaurant: d.restaurant.trim(), menus: d.menus, with: d.with, amount: d.amount === '' ? null : Number(d.amount), alcohol: d.alcohol, memo: d.memo.trim(), photo: d.photo });
      S.meals = await DB.all(); const dt = new Date(d.ts); S.y = dt.getFullYear(); S.m = dt.getMonth(); S.overlay = null; S.tab = 'home'; render(); toast('저장했어요'); break;
    }
    case 'export': { const blob = new Blob([JSON.stringify(S.meals.map(({ photo, ...r }) => r), null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'meal-diary.json'; a.click(); break; }
    case 'wipe': if (confirm('모든 기록을 지울까요? 되돌릴 수 없어요.')) { await DB.clear(); S.meals = []; render(); toast('지웠어요'); } break;
  }
});

(async function init() {
  const splash = $('.splash');
  setTimeout(() => { splash?.classList.add('out'); setTimeout(() => splash?.remove(), 350); }, 900);
  try { await DB.open(); S.meals = await DB.all(); } catch (e) { console.error(e); }
  render();
})();
