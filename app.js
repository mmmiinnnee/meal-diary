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
  down: svg('M6 9h12l-6 7.5z'), gear: line('M19.27 9.78L21.85 10.26L21.85 13.74L19.27 14.22L18.71 15.57L20.19 17.74L17.74 20.19L15.57 18.71L14.22 19.27L13.74 21.85L10.26 21.85L9.78 19.27L8.43 18.71L6.26 20.19L3.81 17.74L5.29 15.57L4.73 14.22L2.15 13.74L2.15 10.26L4.73 9.78L5.29 8.43L3.81 6.26L6.26 3.81L8.43 5.29L9.78 4.73L10.26 2.15L13.74 2.15L14.22 4.73L15.57 5.29L17.74 3.81L20.19 6.26L18.71 8.43ZM12 8.6a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8z'), pencil: line('M4 20L5 15.5L16 4.5L19.5 8L8.5 19ZM13.8 6.7L17.3 10.2'), back: line('M15 4l-8 8l8 8'), prev: line('M14.5 6l-6 6l6 6'), next: line('M9.5 6l6 6l-6 6'), close: line('M5 5l14 14M19 5L5 19'),
};
const SLOTS = ['아침', '점심', '저녁', '간식'];
const nameOf = m => m.restaurant || '식당 미입력';
const mealSlot = m => m.slot || slotOf(m.ts);
const bg = url => `style="background-image:url(${url})"`;
const WDE = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const COLORS = ['pink', 'lavender', 'blue'];
const hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
/* 사진이 있으면 사진, 없으면 기록마다 정해진 색 (+그림) */
const media = (m, cls, art = true, inner = '') => m.photo ? `<div class="${cls}" ${bg(m.photo)}>${inner}</div>` : `<div class="${cls} noimg ${COLORS[hash(m.id) % 3]}">${art ? ART[(hash(m.id) >>> 3) % 3] : ''}${inner}</div>`;
const ymd = ts => toLocalInput(ts).slice(0, 10);
const HOUR = { 아침: 8, 점심: 12, 간식: 15, 저녁: 19 };
const tsFrom = (day, slot) => Math.min(new Date(`${day}T${String(HOUR[slot]).padStart(2, '0')}:00`).getTime(), Date.now());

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
const S = { meals: [], tab: 'home', mode: 'calendar', y: now0.getFullYear(), m: now0.getMonth(), stack: [], draft: null, stream: null, q: '', find: 'restaurant', period: 'month' };

/* ---------- 유틸 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const won = n => (n == null || n === '') ? '' : Number(n).toLocaleString('ko-KR') + '원';
const hm = ts => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function slotOf(ts) { const h = new Date(ts).getHours(); if (h >= 4 && h < 11) return '아침'; if (h >= 11 && h < 15) return '점심'; if (h >= 15 && h < 17) return '간식'; return '저녁'; }
function toLocalInput(ts) { const d = new Date(ts); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
function toast(msg) { $app.querySelectorAll('.toast').forEach(t => t.remove()); const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; $app.appendChild(t); setTimeout(() => t.remove(), 2200); }
const mealsOfMonth = () => S.meals.filter(m => { const d = new Date(m.ts); return d.getFullYear() === S.y && d.getMonth() === S.m; });
const byDay = list => { const g = new Map(); list.slice().sort((a, b) => a.ts - b.ts).forEach(m => { const k = dayKey(m.ts); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }); return g; };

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
/* 사진에 찍힌 위치. 없거나 지워졌으면 null */
function exifGps(buf) {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xFFD8) return null;
    for (let off = 2; off < v.byteLength; off += 2 + v.getUint16(off + 2)) {
      if (v.getUint16(off) !== 0xFFE1 || v.getUint32(off + 4) !== 0x45786966) continue;
      const t = off + 10, le = v.getUint16(t) === 0x4949;
      const g16 = o => v.getUint16(o, le), g32 = o => v.getUint32(o, le);
      const entries = ifd => Object.fromEntries(Array.from({ length: g16(ifd) }, (_, i) => ifd + 2 + i * 12).map(e => [g16(e), e + 8]));
      const root = entries(t + g32(t + 4)); if (!root[0x8825]) return null;
      const gps = entries(t + g32(root[0x8825])); if (!gps[2] || !gps[4]) return null;
      const deg = at => [0, 1, 2].reduce((sum, i) => { const p = t + g32(at) + i * 8; return sum + g32(p) / g32(p + 4) / 60 ** i; }, 0);
      const ref = at => at ? String.fromCharCode(v.getUint8(at)) : '';
      const latitude = deg(gps[2]) * (ref(gps[1]) === 'S' ? -1 : 1);
      const longitude = deg(gps[4]) * (ref(gps[3]) === 'W' ? -1 : 1);
      return Number.isFinite(latitude) && Number.isFinite(longitude) && (latitude || longitude) ? { latitude, longitude } : null;
    }
  } catch (e) { /* 위치 정보 없음 */ }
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
  return { photo, ts: ts || Date.now(), fromExif: !!ts, gps: exifGps(buf) };
}

/* ---------- 화면 그리기 ---------- */
const iconBtn = (act, icon, label) => `<button class="iconbtn" data-act="${act}" aria-label="${label}">${ICON[icon]}</button>`;
const monthButton = size => `<button class="monthbtn" data-act="picker" aria-label="다른 달 고르기"><h1 class="${size}">${S.m + 1}월</h1>${ICON.down}</button>`;
const monthHead = () => `<div class="head">${monthButton('month')}${S.y === now0.getFullYear() ? '' : `<span class="year t4">${S.y}</span>`}<span class="grow"></span><button class="record" data-act="add">${ICON.pencil}기록하기</button><button class="iconbtn" data-act="settings" aria-label="설정">${ICON.gear}</button></div>`;
const topView = () => S.stack[S.stack.length - 1];
const dateLabel = ts => { const d = new Date(ts); return `${d.getFullYear() === now0.getFullYear() ? '' : d.getFullYear() + '년 '}${d.getMonth() + 1}월 ${d.getDate()}일`; };
const dayMeals = key => S.meals.filter(m => dayKey(m.ts) === key).sort((a, b) => a.ts - b.ts);

/* 뒤로가기: 화면을 쌓은 만큼 브라우저 기록도 쌓아서 폰의 뒤로가기가 한 화면씩 닫히게 한다 */
function syncHistory() {
  const cur = history.state?.d || 0, want = S.stack.length;
  if (want > cur) for (let i = cur + 1; i <= want; i++) history.pushState({ d: i }, '');
  else if (want < cur) history.go(want - cur);
}
function push(view) { S.stack.push(view); render(); }
function back() {
  const v = topView(); if (!v) return;
  if (v.name === 'record' && S.draft) {
    const changed = !S.draft.id || JSON.stringify(S.draft) !== v.before;
    if (changed && !confirm('저장하지 않고 닫을까요?')) return syncHistory();
    S.draft = null;
  }
  stopStream(); S.stack.pop(); render();
}
window.addEventListener('popstate', e => { if ((e.state?.d || 0) < S.stack.length) back(); });

function render() {
  stopStream();
  /* 목록이나 하루가 비면 그 화면은 닫는다 */
  while (topView() && ((topView().name === 'detail' && !dayMeals(topView().day).length) || (topView().name === 'list' && !listMeals(topView()).length))) S.stack.pop();
  $app.querySelectorAll(':scope > :not(.splash):not(.toast)').forEach(x => x.remove());
  const main = document.createElement('div'); main.className = 'screen';
  main.innerHTML = ({ home: homeHTML, find: findHTML, summary: summaryHTML, group: groupHTML })[S.tab]();
  $app.appendChild(main);
  const tabs = document.createElement('nav'); tabs.className = S.tab === 'home' ? 'tabbar with-cam' : 'tabbar';
  tabs.innerHTML = [['home', '홈'], ['find', '찾기'], ['summary', '요약'], ['group', '그룹']].map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}" aria-label="${l}">${ICON[k]}</button>`).join('');
  $app.appendChild(tabs);
  if (S.tab === 'home') { const f = document.createElement('button'); f.className = 'fab'; f.dataset.act = 'camera'; f.setAttribute('aria-label', '촬영'); f.innerHTML = ICON.camera; $app.appendChild(f); }
  if (S.tab === 'find') bindFind(main);
  const v = topView();
  if (v) ({ camera: cameraUI, record: recordUI, detail: detailUI, list: listUI, settings: settingsUI, picker: pickerUI, add: addUI, place: placeUI, map: mapUI })[v.name](v);
  syncHistory();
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
  const now = Date.now();
  for (let d = 1; d <= last; d++) {
    const k = `${S.y}-${S.m + 1}-${d}`; const ms = g.get(k);
    const past = !ms && new Date(S.y, S.m, d).getTime() <= now;
    cells += `<div class="cell ${ms ? 'has' : ''} ${past ? 'add' : ''} ${k === today ? 'today' : ''}" ${ms ? `data-day="${k}"` : ''} ${past ? `data-add="${ymd(new Date(S.y, S.m, d, 12).getTime())}"` : ''}><span class="d">${d}</span>${ms ? media(ms.find(m => m.photo) || ms[0], 'ph', false) : `<div class="ph">${past ? '+' : ''}</div>`}</div>`;
  }
  return `<div class="weekdays">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="grid">${cells}</div>`;
}

function timelineHTML() {
  const g = byDay(mealsOfMonth()); const today = dayKey(Date.now());
  const rots = [-4, 1, 5], xs = [0, 92, 184];
  return [...g.keys()].reverse().map(k => {
    const ms = g.get(k); const d = new Date(ms[0].ts);
    const title = k === today ? 'Today' : `${d.getDate()} <span>${WDE[d.getDay()]}</span>`;
    const pols = ms.slice(0, 3).map((m, i) => `<div class="pol" data-i="${i}" style="left:${xs[i]}px;transform:rotate(${rots[i]}deg);z-index:${i}">${media(m, 'p')}</div>`).join('');
    return `<div class="day" data-day="${k}"><div class="dayhead"><h3>${title}</h3><button class="more-day" data-day="${k}">하루 보기 ›</button></div><div class="fan">${pols}${ms.length > 3 ? `<span class="more t4">+${ms.length - 3}</span>` : ''}</div></div>`;
  }).join('') || (ym(S.y, S.m) === thisMonth() ? '<p class="empty-msg t3">이번 달 기록이 아직 없어요.<br>아래 카메라 버튼으로 첫 식사를 남겨보세요.</p>' : '<p class="empty-msg t3">이 달에는 기록이 없어요.<br>달력의 +를 눌러 지난 식사를 남길 수 있어요.</p>');
}

/* ---------- 찾기 ---------- */
const FIND = [['restaurant', '식당'], ['menu', '메뉴'], ['with', '누구와'], ['date', '날짜']];
const keysOf = (m, by) => ({ restaurant: m.restaurant ? [m.restaurant] : [], menu: m.menus, with: m.with || [], date: [dateLabel(m.ts)] })[by];
const newest = () => S.meals.slice().sort((a, b) => b.ts - a.ts);
const listMeals = v => newest().filter(m => keysOf(m, v.by).includes(v.key));
const mealRow = (m, attrs, title, sub, trail = '') => `<div class="row" ${attrs}>${media(m, 'thumb')}<div class="main"><b>${title}</b><span class="t3 muted">${sub}</span></div><span class="t4 subtle">${trail}</span></div>`;
function findRows() {
  const g = new Map();
  newest().forEach(m => keysOf(m, S.find).forEach(k => { if (!g.has(k)) g.set(k, []); g.get(k).push(m); }));
  const q = S.q.trim().toLowerCase();
  return [...g].filter(([k]) => k.toLowerCase().includes(q)).map(([k, ms]) => mealRow(ms[0], S.find === 'date' ? `data-day="${dayKey(ms[0].ts)}"` : `data-list="${esc(k)}"`, esc(k), S.find === 'date' ? '' : `마지막 ${dateLabel(ms[0].ts)}`, `${ms.length}${S.find === 'date' ? '끼' : '번'}`)).join('') || '<p class="empty-msg t3">찾는 기록이 없어요.</p>';
}
function findHTML() {
  return `<div class="head"><h1>찾기</h1></div><div class="scroll"><input class="input" id="q" placeholder="식당, 메뉴, 사람 검색" value="${esc(S.q)}" autocomplete="off"><div class="chips">${FIND.map(([k, l]) => `<button class="chip ${S.find === k ? 'on' : ''}" data-find="${k}">${l}</button>`).join('')}</div><div id="rows" style="margin-top:12px">${findRows()}</div></div>`;
}
function bindFind(root) { $('#q', root).oninput = e => { S.q = e.target.value; $('#rows', root).innerHTML = findRows(); }; }
function listUI(v) {
  const ms = listMeals(v);
  const el = document.createElement('div'); el.className = 'screen list';
  el.innerHTML = `<div class="head">${iconBtn('back', 'back', '뒤로')}<h2>${esc(v.key)}</h2></div><div class="scroll"><p class="t3 muted" style="margin-bottom:8px">${ms.length}번</p>${ms.map(m => mealRow(m, `data-day="${dayKey(m.ts)}" data-id="${m.id}"`, `${dateLabel(m.ts)} · ${mealSlot(m)}`, esc([m.restaurant, m.menus.join(', ')].filter(Boolean).join(' · ')) || '메뉴 없음')).join('')}</div>`;
  $app.appendChild(el);
}

/* ---------- 요약 ---------- */
function summaryHTML() {
  const week = S.period === 'week';
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const list = week ? S.meals.filter(m => m.ts >= start.getTime() && m.ts < start.getTime() + 7 * 864e5) : mealsOfMonth();
  const total = list.reduce((a, m) => a + (Number(m.amount) || 0), 0);
  const alc = new Set(list.filter(m => m.alcohol).map(m => dayKey(m.ts))).size;
  const rank = pick => { const c = {}; list.forEach(m => pick(m).forEach(k => { c[k] = (c[k] || 0) + 1; })); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5); };
  /* 서브텍스트: 식당은 마지막으로 간 날, 사람은 세는 기간 */
  const lastAt = name => { const d = new Date(Math.max(...list.filter(m => m.restaurant === name).map(m => m.ts))); return `마지막 ${d.getMonth() + 1}월 ${d.getDate()}일`; };
  const span = week ? '이번 주' : S.y === now0.getFullYear() && S.m === now0.getMonth() ? '이번 달' : `${S.m + 1}월`;
  const sec = (title, items, sub) => items.length ? `<div class="sec"><h3>${title}</h3>${items.map(([n, v]) => `<div class="row" style="cursor:default"><div class="main"><b>${esc(n)}</b><span class="t3 subtle">${sub(n)}</span></div><span class="t4 subtle">${v}번</span></div>`).join('')}</div>` : '';
  return `<div class="head">${week ? '<h1>이번 주</h1>' : monthButton('')}${week || S.y === now0.getFullYear() ? '' : `<span class="year t4">${S.y}</span>`}</div><div class="scroll">
  <div class="chips"><button class="chip ${week ? 'on' : ''}" data-period="week">주</button><button class="chip ${week ? '' : 'on'}" data-period="month">월</button></div>
  <div class="stats"><div><span class="t3 muted">식사</span><b>${list.length}끼</b></div><div><span class="t3 muted">지출</span><b>${won(total) || '0원'}</b></div><div><span class="t3 muted">술</span><b>${alc}일</b></div></div>
  ${sec('자주 간 식당', rank(m => m.restaurant ? [m.restaurant] : []), lastAt)}${sec('함께 많이 먹은 사람', rank(m => m.with || []), () => span)}
  <p class="t2 subtle sec">적은 기록이 있는 항목만 보여요. 금액은 내가 낸 금액만 합산해요.</p></div>`;
}

function groupHTML() {
  return `<div class="head"><h1>그룹</h1></div><div class="scroll" style="padding-top:96px"><h2 style="font-size:var(--font-size-t8);line-height:var(--line-height-t8)">친구와 함께 볼 수 있어요</h2>
  <p class="muted" style="margin-top:12px">그룹을 만들거나 초대 링크로 참가하면<br>서로의 식사 기록을 볼 수 있어요.</p>
  <p class="subtle t3" style="margin-top:12px">그룹은 선택 사항이에요. 혼자서도 모든 기능을 쓸 수 있어요.</p>
  <p class="muted t3 sec">준비 중이에요. 카카오 로그인을 붙인 뒤 열려요.</p></div>`;
}

function settingsUI() {
  const el = document.createElement('div'); el.className = 'screen settings';
  el.innerHTML = `<div class="head">${iconBtn('back', 'back', '뒤로')}<h2>설정</h2></div><div class="scroll"><div class="info" style="margin-top:0;gap:4px"><b>내 폰에만 저장돼요</b><p class="muted t3">지금은 이 기기 안에만 기록이 있어요. 가끔 내려받아 두면 되살릴 수 있어요. 기록 ${S.meals.length}개</p></div>
  <div style="display:grid;gap:8px;margin-top:32px"><button class="btn weak" data-act="export">기록 내려받기 (사진 포함)</button><button class="btn weak" data-act="import">내려받은 파일 불러오기</button><button class="btn critical" data-act="wipe">모든 기록 지우기</button></div><input type="file" accept="application/json,.json" hidden id="restore"></div>`;
  $app.appendChild(el);
  $('#restore', el).onchange = async e => {
    try {
      const list = JSON.parse(await e.target.files[0].text());
      const ok = list.filter(m => m && m.id && Number.isFinite(m.ts) && (!m.photo || /^data:image\//.test(m.photo)));
      if (!ok.length) return toast('불러올 기록이 없어요');
      for (const m of ok) await DB.put({ ...m, id: String(m.id).replace(/[^\w-]/g, ''), approx: !!m.approx, photo: String(m.photo || '').replace(/["'()\\\s]/g, ''), restaurant: String(m.restaurant || ''), menus: [].concat(m.menus || []).map(String), with: [].concat(m.with || []).map(String), amount: m.amount ? Math.abs(Number(m.amount)) || null : null, slot: SLOTS.includes(m.slot) ? m.slot : slotOf(m.ts), memo: String(m.memo || ''), alcohol: !!m.alcohol });
      S.meals = await DB.all(); render(); toast(`${ok.length}개를 불러왔어요`);
    } catch (err) { toast('파일을 읽을 수 없어요'); }
  };
}

/* ---------- 촬영 ---------- */
function cameraUI() {
  const el = document.createElement('div'); el.className = 'screen cam';
  el.innerHTML = `<div class="head">${iconBtn('back', 'close', '닫기')}</div>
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
function openDraft(photo, ts, exact, gps) {
  stopStream();
  S.draft = { photo, gps, ts, fromExif: exact, exact, approx: false, slot: slotOf(ts), restaurant: '', menus: [], with: [], amount: '', alcohol: false, memo: '' };
  if (['camera', 'add'].includes(topView()?.name)) S.stack.pop();
  push({ name: 'record' });
}
/* 사진 없이 적기 */
function openManual(day) {
  const slot = day === ymd(Date.now()) ? slotOf(Date.now()) : '점심';
  S.draft = { photo: '', ts: tsFrom(day, slot), slot, slotPicked: true, approx: false, restaurant: '', menus: [], with: [], amount: '', alcohol: false, memo: '' };
  if (topView()?.name === 'add') S.stack.pop();
  push({ name: 'record', before: '' });
}
function pickImage(done) {
  const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; input.hidden = true; document.body.appendChild(input);
  input.oncancel = () => input.remove();
  input.onchange = async () => { const f = input.files[0]; input.remove(); if (!f) return; try { done(await fromFile(f)); } catch (err) { toast('사진을 열 수 없어요'); } };
  input.click();
}
/* 지난 식사 기록하기: 날짜를 고르고 앨범 또는 사진 없이 */
function addUI(v) {
  const today = ymd(Date.now()), yest = ymd(Date.now() - 864e5);
  v.day = v.day || today;
  const el = document.createElement('div'); el.className = 'dim';
  const custom = v.day !== today && v.day !== yest;
  el.innerHTML = `<div class="sheet"><h2 class="t6">지난 식사 기록하기</h2><span class="lab">언제 먹었나요?</span>
  <div class="chips"><button class="chip ${v.day === today ? 'on' : ''}" data-day-pick="${today}">오늘</button><button class="chip ${v.day === yest ? 'on' : ''}" data-day-pick="${yest}">어제</button><label class="chip date ${custom ? 'on' : ''}">${custom ? dateLabel(new Date(v.day + 'T12:00').getTime()) : '날짜 선택'}<input type="date" id="day" max="${today}" value="${v.day}"></label></div>
  <button class="btn" id="album-add">앨범에서 사진 고르기</button><button class="btn weak" id="manual">사진 없이 적기</button></div>`;
  $app.appendChild(el);
  $('#day', el).onchange = e => { if (e.target.value && e.target.value <= today) { v.day = e.target.value; render(); } };
  $('#album-add', el).onclick = () => pickImage(r => openDraft(r.photo, r.fromExif ? r.ts : tsFrom(v.day, '점심'), r.fromExif, r.gps));
  $('#manual', el).onclick = () => openManual(v.day);
  el.addEventListener('click', e => { const c = e.target.closest('[data-day-pick]'); if (c) { v.day = c.dataset.dayPick; return render(); } if (e.target === el) back(); });
}
function openEdit(m, focus) {
  S.draft = { id: m.id, photo: m.photo || '', approx: !!m.approx, ts: m.ts, slot: mealSlot(m), slotPicked: mealSlot(m) !== slotOf(m.ts), restaurant: m.restaurant || '', menus: [...m.menus], with: [...(m.with || [])], amount: m.amount == null ? '' : String(m.amount), alcohol: !!m.alcohol, memo: m.memo || '' };
  push({ name: 'record', focus, before: JSON.stringify(S.draft) });
}
async function saveDraft() {
  const d = S.draft, view = topView(); if (!d || view.saving) return;
  if (d.ts > Date.now() + 5 * 60000) return toast('아직 오지 않은 시각이에요');
  if (!d.photo && !d.restaurant.trim() && !d.menus.length) return toast('메뉴나 식당 중 하나는 적어주세요');
  view.saving = true;
  const meal = { id: d.id || String(Date.now()) + Math.random().toString(16).slice(2, 6), ts: d.ts, slot: d.slot, restaurant: d.restaurant.trim(), menus: d.menus, with: d.with, amount: Number(d.amount) || null, alcohol: d.alcohol, memo: d.memo.trim(), photo: d.photo, approx: d.approx };
  try { await DB.put(meal); S.meals = await DB.all(); }
  catch (e) { view.saving = false; return toast('저장하지 못했어요. 다시 눌러주세요'); }
  S.draft = null; S.stack.pop();
  const day = dayKey(meal.ts);
  if (d.id && topView()?.name === 'detail') { topView().day = day; topView().id = meal.id; }
  else if (!d.id) { const dt = new Date(meal.ts); S.y = dt.getFullYear(); S.m = dt.getMonth(); S.tab = 'home'; }
  render(); toast(d.id ? '수정했어요' : '저장했어요');
}

/* ---------- 식당 검색 (카카오맵) ----------
   JavaScript 키는 공개용이며 카카오에 등록한 도메인에서만 동작한다. */
const KAKAO_KEY = 'dba625b38260a23278e479df12f96ffc';
let kakaoReady;
function loadKakao() {
  return kakaoReady ||= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}&libraries=services&autoload=false`;
    s.onload = () => window.kakao.maps.load(ok);
    s.onerror = () => { kakaoReady = null; s.remove(); fail(); };
    document.head.appendChild(s);
  });
}

function placeUI() {
  const d = S.draft; if (!d) return;
  const el = document.createElement('div'); el.className = 'screen rec place';
  el.innerHTML = `<div class="head">${iconBtn('back', 'back', '뒤로')}<h2>식당 검색</h2></div>
  <div class="scroll"><input class="input" id="pq" placeholder="식당 이름 입력" value="${esc(d.restaurant)}" enterkeyhint="search" autocomplete="off"><button class="btn weak" id="pmap" style="margin-top:8px">지도에서 고르기</button><p class="t2 muted" id="plabel"></p><div id="plist"></div></div>
  <div class="bottom"><p class="t2 muted">찾는 곳이 없으면 적은 이름 그대로 저장해요</p><button class="btn weak" id="puse"></button></div>`;
  $app.appendChild(el);
  const input = $('#pq', el), label = $('#plabel', el), list = $('#plist', el), use = $('#puse', el);
  const choose = name => { d.restaurant = name; back(); };
  const row = (name, sub) => `<button class="row prow" data-name="${esc(name)}"><div class="main"><b>${esc(name)}</b><span class="t3 subtle">${esc(sub)}</span></div></button>`;
  let here = null, seq = 0, timer;
  const recent = () => {
    const names = [...new Set(S.meals.slice().sort((a, b) => b.ts - a.ts).map(m => m.restaurant).filter(Boolean))].slice(0, 10);
    label.textContent = names.length ? '최근 간 곳' : '';
    list.innerHTML = names.map(n => row(n, '')).join('');
  };
  const search = async () => {
    const q = input.value.trim(), mine = ++seq;
    use.textContent = q ? `‘${q}’ 그대로 입력` : '이름 그대로 입력'; use.disabled = !q;
    if (!q) return recent();
    try { await loadKakao(); } catch (e) { if (mine === seq) { label.textContent = '검색을 불러오지 못했어요. 이름 그대로 입력할 수 있어요'; list.innerHTML = ''; } return; }
    const { maps } = window.kakao, { Status, SortBy, Places } = maps.services;
    const options = here ? { location: new maps.LatLng(here.latitude, here.longitude), sort: SortBy.DISTANCE } : {};
    new Places().keywordSearch(q, (data, status) => {
      if (mine !== seq || !el.isConnected) return;
      label.textContent = status === Status.OK ? (here ? '검색 결과 · 가까운 순' : '검색 결과') : status === Status.ZERO_RESULT ? '검색 결과가 없어요' : '검색하지 못했어요. 이름 그대로 입력할 수 있어요';
      list.innerHTML = status === Status.OK ? data.map(p => row(p.place_name, [p.category_name.split(' > ')[1] || p.category_group_name, here && p.distance ? distLabel(Number(p.distance)) : p.road_address_name || p.address_name].filter(Boolean).join(' · '))).join('') : '';
    }, options);
  };
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(search, 300); };
  input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); input.blur(); clearTimeout(timer); search(); } };
  use.onclick = () => choose(input.value.trim());
  $('#pmap', el).onclick = () => push({ name: 'map' });
  list.onclick = e => { const b = e.target.closest('[data-name]'); if (b) choose(b.dataset.name); };
  search();
  if (!d.restaurant) input.focus();
  /* 가까운 순 정렬용. 허용하지 않으면 정확도 순으로 보여준다 */
  if (d.gps) { here = d.gps; if (input.value.trim()) search(); }
  else navigator.geolocation?.getCurrentPosition(p => { here = p.coords; if (el.isConnected && input.value.trim()) search(); }, () => {}, { timeout: 8000, maximumAge: 300000 });
}

const distLabel = m => m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`;
const locate = () => new Promise((ok, fail) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok(p.coords), fail, { timeout: 8000, maximumAge: 300000 }) : fail());

/* 사진 찍은 곳(없으면 지금 있는 곳)에서 가까운 음식점·카페 10곳 */
async function nearbyPlaces(at) {
  const [here] = await Promise.all([at || locate(), loadKakao()]);
  const { maps } = window.kakao, { Status, SortBy, Places } = maps.services;
  const find = code => new Promise(ok => new Places().categorySearch(code, (data, status) => ok(status === Status.OK ? data : []),
    { location: new maps.LatLng(here.latitude, here.longitude), radius: 500, sort: SortBy.DISTANCE, size: 10 }));
  const found = (await Promise.all([find('FD6'), find('CE7')])).flat();
  return found.sort((a, b) => a.distance - b.distance).slice(0, 10).map(p => ({ name: p.place_name, distance: Number(p.distance) }));
}

/* 지도에서 고르기: 지도를 옮기거나 확대하면 보이는 범위의 음식점·카페를 다시 찍는다 */
function mapUI() {
  const d = S.draft; if (!d) return;
  const el = document.createElement('div'); el.className = 'screen rec mapview';
  el.innerHTML = `<div class="head">${iconBtn('back', 'back', '뒤로')}<h2>지도에서 고르기</h2></div><div id="map"></div>
  <div class="bottom"><div class="picked"><b id="mname">지도에서 식당을 눌러주세요</b><p class="t3 muted" id="msub">지도를 옮기거나 확대할 수 있어요</p></div><button class="btn" id="mok" disabled>이 식당으로 입력</button></div>`;
  $app.appendChild(el);
  const box = $('#map', el), ok = $('#mok', el);
  let chosen = null, pins = [], seq = 0;
  /* 검색 화면까지 함께 닫고 기록 화면으로 */
  ok.onclick = () => { if (!chosen) return; d.restaurant = chosen.place_name; S.stack.pop(); back(); };
  const fail = () => { $('#mname', el).textContent = '지도를 불러오지 못했어요'; $('#msub', el).textContent = '뒤로 가서 이름으로 검색해 주세요'; };
  Promise.all([d.gps || locate().catch(() => null), loadKakao()]).then(([here]) => {
    if (!el.isConnected) return;
    const { maps } = window.kakao, { Status, Places } = maps.services;
    const at = here || { latitude: 37.5665, longitude: 126.978 };
    const map = new maps.Map(box, { center: new maps.LatLng(at.latitude, at.longitude), level: 2 });
    map.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
    el.kakaoMap = map;
    const select = (p, pin) => {
      chosen = p; ok.disabled = false;
      box.querySelectorAll('.pin.on').forEach(x => x.classList.remove('on')); pin.classList.add('on');
      $('#mname', el).textContent = p.place_name;
      $('#msub', el).textContent = [p.category_name.split(' > ')[1] || p.category_group_name, p.road_address_name || p.address_name].filter(Boolean).join(' · ');
    };
    const draw = list => {
      pins.forEach(o => o.setMap(null));
      const used = [], proj = map.getProjection();
      pins = list.map(p => {
        const pos = new maps.LatLng(p.y, p.x), xy = proj.containerPointFromCoords(pos);
        const on = chosen?.id === p.id;
        /* 이름이 겹치면 점만 보여준다. 확대하면 이름이 더 나온다 */
        const free = !used.some(u => Math.abs(u.x - xy.x) < 80 && Math.abs(u.y - xy.y) < 28);
        if (free) used.push(xy);
        const pin = document.createElement('button');
        pin.className = `pin${on ? ' on' : ''}${free ? '' : ' dot'}`;
        pin.setAttribute('aria-label', p.place_name);
        pin.innerHTML = `<i></i><span>${esc(p.place_name)}</span>`;
        pin.onclick = () => select(p, pin);
        const o = new maps.CustomOverlay({ position: pos, content: pin, yAnchor: 0, clickable: true, zIndex: on ? 2 : 1 });
        o.setMap(map); return o;
      });
    };
    const find = code => new Promise(res => new Places().categorySearch(code, (data, status) => res(status === Status.OK ? data : []), { bounds: map.getBounds(), size: 15 }));
    const refresh = async () => {
      const mine = ++seq;
      const list = (await Promise.all([find('FD6'), find('CE7')])).flat();
      if (mine === seq && el.isConnected) draw(list);
    };
    maps.event.addListener(map, 'idle', refresh);
    refresh();
  }).catch(fail);
}

/* ---------- 기록: 사진만 있으면 저장 ---------- */
function recordUI(view) {
  const d = S.draft; if (!d) return;
  const edit = !!d.id;
  const recent = S.meals.slice().sort((a, b) => b.ts - a.ts);
  const rests = [...new Set(recent.map(m => m.restaurant).filter(Boolean))].slice(0, 3);
  const el = document.createElement('div'); el.className = 'screen rec';
  el.innerHTML = `<div class="head">${iconBtn('back', 'close', '닫기')}<h2>${edit ? '식사 수정' : '식사 기록'}</h2></div>
  <div class="scroll ${d.photo ? 'photo-first' : ''}">
    ${d.photo ? `<div class="preview" ${bg(d.photo)}></div>` : ''}
    ${d.photo ? `<input class="input" id="ts" type="datetime-local" style="margin-top:8px" value="${toLocalInput(d.ts)}" max="${toLocalInput(Date.now())}">
    <p class="t2 muted" style="margin-top:8px">${edit ? '먹은 시각' : d.fromExif ? '사진에서 시각을 가져왔어요' : '틀리면 시각을 고쳐주세요'}</p>` : `<span class="lab">언제</span><input class="input" id="date" type="date" value="${ymd(d.ts)}" max="${ymd(Date.now())}">`}
    <div class="group"><span class="lab">끼니</span><div class="chips" id="slots"></div></div>
    <div class="group"><span class="lab">식당</span><input class="input" id="rest" placeholder="식당 검색" value="${esc(d.restaurant)}" readonly><div class="recent" id="rests"></div></div>
    <div class="group"><span class="lab">메뉴</span><input class="input" id="menu" placeholder="메뉴 이름 입력" enterkeyhint="done" autocomplete="off"><div class="chips" id="menus"></div><div class="recent" id="menus-recent"></div></div>
    <div class="group"><span class="lab">누구와</span><input class="input" id="who" placeholder="이름 입력" enterkeyhint="done" autocomplete="off"><div class="chips" id="whos"></div><div class="recent" id="whos-recent"></div></div>
    <div class="group" id="g-amt" hidden><span class="lab">금액 · 내가 낸 금액</span><input class="input" id="amt" inputmode="numeric" placeholder="예: 9000" value="${esc(d.amount)}"></div>
    <div class="group" id="g-memo" hidden><span class="lab">메모</span><input class="input" id="memo" placeholder="한 줄 메모" value="${esc(d.memo)}"></div>
    <div class="group"><span class="lab">더 적기 (선택)</span><div class="chips"><button class="chip add" data-open="amt">+ 금액</button><button class="chip add" data-open="memo">+ 메모</button><button class="chip" id="alc">술</button></div></div>
    ${edit ? '<button class="btn critical group" data-act="delete">이 기록 삭제</button>' : ''}
  </div>
  <div class="bottom">${d.photo ? '' : '<p class="t2 muted">메뉴나 식당 중 하나는 적어주세요</p>'}<button class="btn" data-act="save">저장</button></div>`;
  $app.appendChild(el);
  const chip = (key, value, on) => `<button class="chip ${on ? 'on' : ''}" data-pick="${key}" data-v="${esc(value)}">${esc(value)}</button>`;
  /* 최근에 적은 것 10개. 메뉴는 고른 식당에서 먹은 것을 앞에 */
  const known = key => {
    const from = key === 'menus' && d.restaurant ? [...recent.filter(m => m.restaurant === d.restaurant), ...recent] : recent;
    return [...new Set(from.flatMap(m => m[key] || []))].filter(v => !d[key].includes(v)).slice(0, 10);
  };
  const picked = key => d[key].map(v => `<button class="chip on" data-remove="${key}" data-v="${esc(v)}" aria-label="${esc(v)} 빼기">${esc(v)} ✕</button>`).join('');
  const suggest = (title, chips, cls = 'chips') => chips ? `<span class="t3 subtle">${title}</span><div class="${cls}">${chips}</div>` : '';
  const recentRow = (title, key) => suggest(title, known(key).map(v => chip(key, v, false)).join(''));
  const paint = () => {
    $('#slots', el).innerHTML = SLOTS.map(s => chip('slot', s, d.slot === s)).join('');
    const scrolled = $('.rows2', el)?.scrollLeft || 0;
    /* 주변 식당을 먼저 보여주고, 못 찾으면 최근에 간 곳 */
    const nearTitle = d.gps ? '사진 찍은 곳 근처 식당' : '내 근처 식당';
    /* gps가 null이면 앨범 사진인데 위치가 없는 경우 */
    $('#rests', el).innerHTML = (d.gps === null ? '<p class="t2 muted" style="margin-bottom:12px">사진에 위치 정보가 없어요</p>' : '') + (view.near === 'loading' ? suggest(nearTitle, '<span class="t3 muted">찾는 중…</span>')
      : view.near?.length ? suggest(nearTitle, [0, 1].map(row => `<div>${view.near.filter((_, i) => i % 2 === row).map(p => `<button class="chip ${d.restaurant === p.name ? 'on' : ''}" data-pick="restaurant" data-v="${esc(p.name)}">${esc(p.name)} <span class="subtle">${distLabel(p.distance)}</span></button>`).join('')}</div>`).join(''), 'rows2')
      : suggest('최근 간 식당', rests.map(r => chip('restaurant', r, d.restaurant === r)).join('')));
    const rows = $('.rows2', el); if (rows) rows.scrollLeft = scrolled;
    $('#menus', el).innerHTML = picked('menus');
    $('#menus-recent', el).innerHTML = recentRow('최근 먹은 메뉴', 'menus');
    $('#whos', el).innerHTML = picked('with');
    $('#whos-recent', el).innerHTML = recentRow('최근 함께한 사람', 'with');
    $('#alc', el).className = 'chip' + (d.alcohol ? ' on' : '');
  };
  /* 방금 먹은 식사를 새로 적을 때만. 지난 식사에는 지금 위치가 맞지 않는다 */
  if (!edit && (d.gps || (!d.approx && Math.abs(Date.now() - d.ts) < 3 * 36e5)) && view.near === undefined) {
    view.near = 'loading';
    nearbyPlaces(d.gps).catch(() => []).then(list => { view.near = list; if (topView() === view && S.draft === d) view.repaint(); });
  }
  view.repaint = paint;
  paint();
  if (d.photo) $('#ts', el).oninput = e => { const t = new Date(e.target.value).getTime(); if (!isNaN(t)) { d.ts = t; d.approx = false; if (!d.slotPicked) d.slot = slotOf(t); paint(); } };
  else $('#date', el).onchange = e => { if (e.target.value) { d.ts = tsFrom(e.target.value, d.slot); d.approx = false; } };
  const search = () => { flush.forEach(f => f()); view.scroll = $('.scroll', el).scrollTop; push({ name: 'place' }); };
  $('#rest', el).onclick = search;
  $('#amt', el).oninput = e => { d.amount = e.target.value = e.target.value.replace(/\D/g, '').slice(0, 9); };
  $('#memo', el).oninput = e => { d.memo = e.target.value; };
  $('#alc', el).onclick = () => { d.alcohol = !d.alcohol; paint(); };
  const adder = (input, key) => {
    const i = $(input, el);
    const add = () => { const v = i.value.trim(); if (!v) return; if (!d[key].includes(v)) d[key].push(v); i.value = ''; paint(); };
    i.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); add(); } };
    i.onblur = add;
    return add;
  };
  const flush = [adder('#menu', 'menus'), adder('#who', 'with')];
  /* 버튼을 누를 때 입력칸이 먼저 닫히며 화면이 밀리지 않게 */
  el.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  $('[data-act=save]', el).addEventListener('click', () => { flush.forEach(f => f()); saveDraft(); });
  const open = key => { $(`#g-${key}`, el).hidden = false; $(`[data-open=${key}]`, el).hidden = true; };
  if (edit || d.amount) open('amt');
  if (edit || d.memo) open('memo');
  el.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => { open(b.dataset.open); $(`#${b.dataset.open}`, el).focus(); }; });
  if (edit) $('[data-act=delete]', el).onclick = async () => {
    if (!confirm('이 기록을 삭제할까요?')) return;
    try { await DB.del(d.id); S.meals = await DB.all(); } catch (e) { return toast('삭제하지 못했어요'); }
    S.draft = null; S.stack.pop(); if (topView()?.name === 'detail') topView().id = null; render(); toast('삭제했어요');
  };
  const target = { restaurant: '#rest', menu: '#menu', with: '#who', amt: '#amt', memo: '#memo', alc: '#alc' }[view.focus];
  view.focus = null;
  if (target === '#rest') requestAnimationFrame(search);
  else if (target) requestAnimationFrame(() => { const x = $(target, el); x.scrollIntoView({ block: 'center' }); x.focus(); });
  else if (view.scroll) $('.scroll', el).scrollTop = view.scroll;
  el.addEventListener('click', e => {
    const r = e.target.closest('[data-remove]'); if (r) { d[r.dataset.remove] = d[r.dataset.remove].filter(x => x !== r.dataset.v); return paint(); }
    const c = e.target.closest('[data-pick]'); if (!c) return; const k = c.dataset.pick, v = c.dataset.v;
    if (k === 'slot') { d.slot = v; d.slotPicked = true; if (!d.photo) d.ts = tsFrom(ymd(d.ts), v); }
    else if (k === 'restaurant') { d.restaurant = d.restaurant === v ? '' : v; $('#rest', el).value = d.restaurant; }
    else d[k] = d[k].includes(v) ? d[k].filter(x => x !== v) : [...d[k], v];
    paint();
  });
}

/* ---------- 하루 상세: 항목은 항상 같은 자리에, 비어 있으면 '추가' ---------- */
function detailUI(view) {
  const ms = dayMeals(view.day);
  const d = new Date(ms[0].ts);
  let cur = Math.max(0, ms.findIndex(m => m.id === view.id));
  const el = document.createElement('div'); el.className = 'screen detail';
  const empty = (key, label) => `<button class="empty" data-edit="${key}">${label}</button>`;
  el.innerHTML = `<div class="head">${iconBtn('back', 'back', '뒤로')}<h2 class="grow">${dateLabel(d)} ${WD[d.getDay()]}요일</h2><button class="txt" data-edit="">수정</button></div>
  <div class="scroll photo-first">${ms.length > 1 ? `<div class="chips mealtabs" id="tabs">${ms.map((m, i) => `<button class="chip" data-meal="${i}">${mealSlot(m)}${m.photo && !m.approx ? ' ' + hm(m.ts) : ''}</button>`).join('')}</div>` : ''}<div class="pager" id="pager">${ms.map(m => `<div class="bigpol">${media(m, 'p', true, m.photo ? '' : '<button class="chip addphoto" data-photo>+ 사진</button>')}<div class="cap"><div class="t3 muted">${m.restaurant ? esc(m.restaurant) : empty('restaurant', '+ 식당')} · ${mealSlot(m)} · ${m.approx ? `${d.getMonth() + 1}월 ${d.getDate()}일쯤` : m.photo ? hm(m.ts) : `${d.getMonth() + 1}월 ${d.getDate()}일`}</div><div class="t">${m.menus.length ? esc(m.menus.join(', ')) : empty('menu', '+ 메뉴')}</div></div></div>`).join('')}</div>
  <div class="info" id="info"></div><button class="btn weak more-add" data-more>+ 이 날 식사 추가</button></div>`;
  $app.appendChild(el);
  const info = i => {
    const m = ms[i]; cur = i; view.id = m.id;
    const rows = [['with', '누구와', esc((m.with || []).join(', '))], ['amt', '금액', won(m.amount)], ['alc', '술', m.alcohol ? '마심' : ''], ['memo', '메모', esc(m.memo)]];
    $('#info', el).innerHTML = rows.map(([key, k, v]) => `<div><span>${k}</span>${v ? `<span>${v}</span>` : empty(key, '추가')}</div>`).join('');
    const tabs = $('#tabs', el);
    if (tabs) { [...tabs.children].forEach((x, j) => x.classList.toggle('on', j === i)); const on = tabs.children[i]; tabs.scrollLeft = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2; }
  };
  const pager = $('#pager', el);
  const stride = () => pager.firstElementChild.offsetWidth + 8;
  pager.scrollLeft = cur * stride();
  info(cur);
  pager.addEventListener('scroll', () => { const i = Math.round(pager.scrollLeft / stride()); if (i !== cur && ms[i]) info(i); }, { passive: true });
  el.addEventListener('click', e => {
    const t = e.target.closest('[data-meal]'); if (t) { const i = Number(t.dataset.meal); pager.scrollTo({ left: i * stride() }); return info(i); }
    const b = e.target.closest('[data-edit]'); if (b) return openEdit(ms[cur], b.dataset.edit);
    if (e.target.closest('[data-more]')) return push({ name: 'add', day: ymd(d.getTime()) });
    if (e.target.closest('[data-photo]')) { const m = ms[cur]; pickImage(async r => { try { await DB.put({ ...m, photo: r.photo }); S.meals = await DB.all(); render(); toast('사진을 넣었어요'); } catch (err) { toast('저장하지 못했어요'); } }); }
  });
}

/* ---------- 월 이동: 좌우로 밀기, 또는 월을 눌러 한 번에 고르기 ---------- */
const ym = (y, m) => y * 12 + m;
const thisMonth = () => { const d = new Date(); return ym(d.getFullYear(), d.getMonth()); };
function shiftMonth(delta) { const d = new Date(S.y, S.m + delta, 1); if (ym(d.getFullYear(), d.getMonth()) > thisMonth()) return false; S.y = d.getFullYear(); S.m = d.getMonth(); return true; }
function pickerUI(v) {
  v.year = v.year || S.y;
  const has = new Set(S.meals.map(m => { const d = new Date(m.ts); return ym(d.getFullYear(), d.getMonth()); }));
  const el = document.createElement('div'); el.className = 'dim';
  el.innerHTML = `<div class="sheet"><div class="yearrow"><button class="iconbtn" data-year="-1" aria-label="이전 해">${ICON.prev}</button><b class="t4">${v.year}년</b><button class="iconbtn" data-year="1" aria-label="다음 해" ${v.year >= new Date().getFullYear() ? 'disabled' : ''}>${ICON.next}</button></div>
  <div class="months">${Array.from({ length: 12 }, (_, m) => `<button class="chip ${v.year === S.y && m === S.m ? 'on' : ''} ${has.has(ym(v.year, m)) ? 'has' : ''}" data-month="${m}" ${ym(v.year, m) > thisMonth() ? 'disabled' : ''}>${m + 1}월</button>`).join('')}</div></div>`;
  $app.appendChild(el);
  el.addEventListener('click', e => {
    const y = e.target.closest('[data-year]'), m = e.target.closest('[data-month]');
    if (y) { v.year += Number(y.dataset.year); return render(); }
    if (m) { S.y = v.year; S.m = Number(m.dataset.month); return back(); }
    if (e.target === el) back();
  });
}
let touch = null;
$app.addEventListener('touchstart', e => {
  const p = e.touches[0];
  const monthly = S.tab === 'home' || (S.tab === 'summary' && S.period === 'month');
  /* 화면 가장자리는 폰의 뒤로가기 제스처 자리라 제외 */
  touch = !S.stack.length && monthly && e.touches.length === 1 && p.clientX > 24 && p.clientX < innerWidth - 24 && e.target.closest('.scroll') ? { x: p.clientX, y: p.clientY } : null;
}, { passive: true });
$app.addEventListener('touchend', e => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y; touch = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && shiftMonth(dx < 0 ? 1 : -1)) render();
}, { passive: true });

/* ---------- 이벤트 ---------- */
$app.addEventListener('click', async e => {
  const t = e.target.closest('button, [data-day], [data-add], [data-list]'); if (!t) return;
  if (t.dataset.tab) { S.tab = t.dataset.tab; return render(); }
  if (t.dataset.mode) { S.mode = t.dataset.mode; return render(); }
  if (t.dataset.find) { S.find = t.dataset.find; return render(); }
  if (t.dataset.period) { S.period = t.dataset.period; return render(); }
  if (t.dataset.add) return push({ name: 'add', day: t.dataset.add });
  if (t.dataset.list) return push({ name: 'list', by: S.find, key: t.dataset.list });
  if (t.dataset.day) {
    const i = e.target.closest('.pol')?.dataset.i;
    return push({ name: 'detail', day: t.dataset.day, id: t.dataset.id || (i != null ? dayMeals(t.dataset.day)[i].id : null) });
  }
  switch (t.dataset.act) {
    case 'camera': push({ name: 'camera' }); break;
    case 'add': push({ name: 'add' }); break;
    case 'settings': push({ name: 'settings' }); break;
    case 'picker': push({ name: 'picker' }); break;
    case 'back': back(); break;
    case 'flip': facing = facing === 'environment' ? 'user' : 'environment'; startStream($('.cam')); break;
    case 'album': $('#album').click(); $('#album').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { const r = await fromFile(f); openDraft(r.photo, r.ts, r.fromExif, r.gps); } catch (err) { toast('사진을 열 수 없어요'); } }; break;
    case 'shoot': { const v = $('.cam video'); if (!v.videoWidth) return; openDraft(squareFrom(v, v.videoWidth, v.videoHeight), Date.now(), false); break; }
    case 'import': $('#restore').click(); break;
    case 'export': { const blob = new Blob([JSON.stringify(S.meals)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'kkirok-backup.json'; a.click(); break; }
    case 'wipe': if (confirm('모든 기록을 지울까요? 되돌릴 수 없어요.')) { await DB.clear(); S.meals = []; render(); toast('지웠어요'); } break;
  }
});

/* ---------- 자동 업데이트 ----------
   서버의 version.json이 지금 앱보다 새로우면 다시 불러온다. 저장한 기록은 건드리지 않는다.
   배포할 때 APP_VERSION, version.json, index.html의 ?v= 를 같은 숫자로 올린다. */
const APP_VERSION = 18;
async function checkUpdate() {
  try {
    const { v } = await (await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })).json();
    /* 기록 중이거나 화면이 열려 있으면 다음 기회에. 같은 버전으로는 한 번만 시도한다 */
    if (!(v > APP_VERSION) || S.stack.length || sessionStorage.getItem('updated') === String(v)) return;
    sessionStorage.setItem('updated', String(v));
    location.replace(`${location.pathname}?v=${v}`);
  } catch (e) { /* 오프라인이면 그대로 쓴다 */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
window.addEventListener('pageshow', checkUpdate);

(async function init() {
  const splash = $('.splash');
  setTimeout(() => { splash?.classList.add('out'); setTimeout(() => splash?.remove(), 350); }, 900);
  history.replaceState({ d: 0 }, '');
  navigator.storage?.persist?.();
  try { await DB.open(); S.meals = await DB.all(); } catch (e) { console.error(e); toast('저장 공간을 열 수 없어요'); }
  render();
})();
