// ===== ספר התניא — לוגיקה =====
//
// tanya.json (נבנה ע"י scripts/build.py מתוך ספריא):
//   parts: [{name, num}]                      — חמשת חלקי הספר
//   units: [{k, part, t, p:[html...]}]        — 122 יחידות (פרקים / אגרות / שער / הסכמות...)
//   sched: {p:{"חודש-יום":[unit,para]}, m:{…}} — תחילת שיעור חת"ת לכל יום (פ = שנה פשוטה, מ = מעוברת)
//   מספור חודשים: 1=ניסן … 7=תשרי … 12=אדר (אדר א' במעוברת), 13=אדר ב'

const perekSelect = document.getElementById('perekSelect');
const perekTitle = document.getElementById('perekTitle');
const perekBody = document.getElementById('perekBody');
const loader = document.getElementById('loader');
const chapterContent = document.getElementById('chapterContent');
const emptyState = document.getElementById('emptyState');
const chapterCounter = document.getElementById('chapterCounter');
const chapterSubtitle = document.getElementById('chapterSubtitle');

let TANYA = null;
let mode = 'general';      // 'general' — פרק שלם, 'daily' — שיעור יומי
let currentUnit = -1;      // אינדקס היחידה הפתוחה (קריאה כללית)
let currentIdx = -1;       // אינדקס היום הפתוח בשנת חת"ת (שיעור יומי)
let viewMonth = 0;         // החודש המוצג בלוח השיעור היומי

// =====================
// גימטריה
// =====================
function toGematria(num) {
    const letters = {1:'א',2:'ב',3:'ג',4:'ד',5:'ה',6:'ו',7:'ז',8:'ח',9:'ט',10:'י',20:'כ',30:'ל',40:'מ',50:'נ',60:'ס',70:'ע',80:'פ',90:'צ',100:'ק'};
    if (num <= 10) return letters[num];
    if (num < 100) {
        const tens = Math.floor(num / 10) * 10, units = num % 10;
        return (letters[tens] + (units ? letters[units] : '')).replace('יה', 'טו').replace('יו', 'טז');
    }
    return letters[100] + (num > 100 ? toGematria(num - 100) : '');
}

// =====================
// לוח עברי (חישוב מקומי)
// =====================
const HEB = (() => {
    const isLeap = y => ((7 * y) + 1) % 19 < 7;
    function elapsed(y) {
        const me = 235 * Math.floor((y - 1) / 19) + 12 * ((y - 1) % 19) + Math.floor((7 * ((y - 1) % 19) + 1) / 19);
        const pe = 204 + 793 * (me % 1080);
        const he = 5 + 12 * me + 793 * Math.floor(me / 1080) + Math.floor(pe / 1080);
        const d = 1 + 29 * me + Math.floor(he / 24), p = 1080 * (he % 24) + (pe % 1080);
        let ad = d;
        if (p >= 19440 || (d % 7 === 2 && p >= 9924 && !isLeap(y)) || (d % 7 === 1 && p >= 16789 && isLeap(y - 1))) ad = d + 1;
        if (ad % 7 === 0 || ad % 7 === 3 || ad % 7 === 5) return ad + 1;
        return ad;
    }
    const yearStart = y => elapsed(y) + 347997;
    function monthDays(y, m) {
        if ([2, 4, 6, 10, 13].includes(m)) return 29;
        if (m === 12 && !isLeap(y)) return 29;
        if (m === 8 && (elapsed(y + 1) - elapsed(y)) % 10 !== 5) return 29;
        if (m === 9 && (elapsed(y + 1) - elapsed(y)) % 10 === 3) return 29;
        return 30;
    }
    // סדר החודשים בשנה: תשרי (7) … סוף, ואז ניסן (1) … אלול (6)
    function monthOrder(y) {
        const o = [];
        for (let i = 7; i <= (isLeap(y) ? 13 : 12); i++) o.push(i);
        for (let i = 1; i <= 6; i++) o.push(i);
        return o;
    }
    function fromDate(date) {
        const gY = date.getFullYear(), gM = date.getMonth() + 1, gD = date.getDate();
        const a = Math.floor((14 - gM) / 12), yr = gY + 4800 - a, mo = gM + 12 * a - 3;
        const jdn = gD + Math.floor((153 * mo + 2) / 5) + 365 * yr + Math.floor(yr / 4) - Math.floor(yr / 100) + Math.floor(yr / 400) - 32045;
        let y = Math.floor((jdn - 347997) * 98496 / 35975351) + 1;
        if (yearStart(y + 1) <= jdn) y++;
        if (yearStart(y) > jdn) y--;
        let rest = jdn - yearStart(y) + 1;
        for (const m of monthOrder(y)) {
            const md = monthDays(y, m);
            if (rest <= md) return { y, m, d: rest, len: md, leap: isLeap(y) };
            rest -= md;
        }
    }
    function monthName(y, m) {
        const names = {1:'ניסן',2:'אייר',3:'סיון',4:'תמוז',5:'מנחם אב',6:'אלול',7:'תשרי',8:'חשון',9:'כסלו',10:'טבת',11:'שבט',12:'אדר',13:'אדר ב׳'};
        if (m === 12 && isLeap(y)) return 'אדר א׳';
        return names[m];
    }
    return { isLeap, monthOrder, fromDate, monthName };
})();

function addDays(date, n) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + n);
    return d;
}

// מחזור חת"ת מתחיל ב-יט כסלו. מיט כסלו ועד סוף השנה — לפי סוג השנה הנוכחית;
// מתשרי עד יח כסלו — לפי סוג השנה הקודמת (שבה התחיל המחזור).
function cycleType(h) {
    const idx = HEB.monthOrder(h.y).indexOf(h.m); // תשרי=0, חשון=1, כסלו=2
    const afterStart = idx > 2 || (idx === 2 && h.d >= 19);
    return HEB.isLeap(afterStart ? h.y : h.y - 1) ? 'm' : 'p';
}

const todayDate = new Date();
const todayHeb = HEB.fromDate(todayDate);

// שנת חת"ת הנוכחית: מיט כסלו עד יח כסלו בשנה שאחריה
// CYCLE: [{date, h}] לכל יום בשנה; CYCLE_MONTHS: [{y, m, idx:[...]}] לתצוגה לפי חודשים
const CYCLE = (() => {
    let start = todayDate;
    for (let i = 0; i < 400; i++) {
        const h = HEB.fromDate(start);
        if (h.m === 9 && h.d === 19) break;
        start = addDays(start, -1);
    }
    const days = [];
    for (let date = start, i = 0; i < 400; i++, date = addDays(date, 1)) {
        const h = HEB.fromDate(date);
        if (i > 0 && h.m === 9 && h.d === 19) break;
        days.push({ date, h });
    }
    return days;
})();
const cycleYear = CYCLE[0].h.y;
const todayIdx = CYCLE.findIndex(x => x.h.y === todayHeb.y && x.h.m === todayHeb.m && x.h.d === todayHeb.d);
const CYCLE_MONTHS = [];
CYCLE.forEach((x, i) => {
    const last = CYCLE_MONTHS[CYCLE_MONTHS.length - 1];
    if (last && last.y === x.h.y && last.m === x.h.m) last.idx.push(i);
    else CYCLE_MONTHS.push({ y: x.h.y, m: x.h.m, idx: [i] });
});
const monthOfIdx = i => CYCLE_MONTHS.findIndex(mo => mo.idx.includes(i));
viewMonth = monthOfIdx(todayIdx);

// שנה בגימטריה, למשל 5787 → תשפ"ז
function yearGematria(y) {
    let n = y % 1000, s = '';
    while (n >= 400) { s += 'ת'; n -= 400; }
    if (n >= 300) { s += 'ש'; n -= 300; }
    if (n >= 200) { s += 'ר'; n -= 200; }
    if (n >= 100) { s += 'ק'; n -= 100; }
    if (n) s += toGematria(n);
    return s.length > 1 ? s.slice(0, -1) + '"' + s.slice(-1) : s + "'";
}

// השיעור ליום בשנת חת"ת: {start:[u,p], end:[u,p] | null, h}
function shiurForIdx(i) {
    const { date, h } = CYCLE[i];
    const hn = HEB.fromDate(addDays(date, 1));
    const type = cycleType(h);
    const start = TANYA.sched[type][`${h.m}-${h.d}`];
    let end = TANYA.sched[type][`${hn.m}-${hn.d}`] || null;
    // השיעור האחרון במחזור (יח כסלו) — עד סוף הספר
    if (end && (end[0] < start[0] || (end[0] === start[0] && end[1] <= start[1]))) end = null;
    return { start, end, h };
}

function shiurParagraphs(s) {
    const out = []; // [{u, p, html}]
    let [u, p] = s.start;
    while (u < TANYA.units.length) {
        if (s.end && u === s.end[0] && p >= s.end[1]) break;
        if (p >= TANYA.units[u].p.length) { u++; p = 0; continue; }
        out.push({ u, p, html: TANYA.units[u].p[p] });
        p++;
    }
    return out;
}

function unitLabel(u) {
    const unit = TANYA.units[u];
    return `${TANYA.parts[unit.part].name} · ${unit.t}`;
}

// =====================
// שמירת התקדמות
// =====================
const generalKey = 'tanya_general_read';
const dailyKey = `tanya_daily_read_cycle_${cycleYear}`;
const dayKey = i => `${CYCLE[i].h.m}-${CYCLE[i].h.d}`; // ייחודי בתוך שנת חת"ת
function getSet(key) {
    try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); }
    catch { return new Set(); }
}
function saveSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify([...set])); } catch (e) {}
}

// =====================
// טאבים
// =====================
function switchTab(tab, fromTabButton) {
    document.getElementById('tabGeneral').classList.toggle('active', tab === 'general');
    document.getElementById('tabDaily').classList.toggle('active', tab === 'daily');
    document.getElementById('sectionGeneral').classList.toggle('active', tab === 'general');
    document.getElementById('sectionDaily').classList.toggle('active', tab === 'daily');
    // בלשונית השיעור היומי אין בחירת פרק
    const hide = tab === 'daily' ? 'none' : '';
    document.querySelector('.selector-section').style.display = hide;
    document.querySelectorAll('.ornament-divider')[1].style.display = hide;
    // לחיצה על לשונית השיעור היומי מציגה מיד את השיעור של היום (בלי לגלול למטה)
    if (fromTabButton && tab === 'daily' && TANYA && mode !== 'daily') openDay(todayIdx, true);
}

// =====================
// קריאה כללית — רשת כל הפרקים לפי חלקים
// =====================
const SHORT = { la_title: 'שער', la_approb: 'הסכמות', la_hakdama: 'הקדמה', sh_chinuch: 'חינוך קטן' };

function buildGeneralGrid() {
    const wrap = document.getElementById('generalParts');
    const set = getSet(generalKey);
    wrap.innerHTML = '';
    TANYA.parts.forEach((part, pi) => {
        const head = document.createElement('div');
        head.className = 'part-heading';
        head.innerHTML = `<span class="part-num">${part.num}</span>${part.name}`;
        wrap.appendChild(head);
        const grid = document.createElement('div');
        grid.className = 'general-grid';
        TANYA.units.forEach((unit, u) => {
            if (unit.part !== pi) return;
            const btn = document.createElement('button');
            const short = SHORT[unit.k];
            btn.className = 'general-chapter-btn' + (short ? ' wide' : '') + (set.has(unit.k) ? ' done' : '') + (u === currentUnit && mode === 'general' ? ' reading' : '');
            btn.dataset.unit = u;
            btn.textContent = short || unit.t.split(' ')[1];
            btn.title = unitLabel(u);
            btn.onclick = () => openUnit(u);
            grid.appendChild(btn);
        });
        wrap.appendChild(grid);
    });
    updateGeneralProgress();
}

function updateGeneralProgress() {
    const total = TANYA.units.length;
    const keys = new Set(TANYA.units.map(x => x.k));
    const n = [...getSet(generalKey)].filter(k => keys.has(k)).length;
    document.getElementById('generalProgress').innerHTML = n > 0
        ? `נלמדו <strong>${n}</strong> מתוך ${total} פרקים`
        : 'בחר פרק כדי להתחיל';
    document.getElementById('generalProgressFill').style.width = (n / total * 100) + '%';
}

// =====================
// שיעור יומי — לוח חודשי של שנת חת"ת, עם מעבר בין חודשים
// =====================
function buildMonthlyGrid() {
    const grid = document.getElementById('monthlyGrid');
    const set = getSet(dailyKey);
    const mo = CYCLE_MONTHS[viewMonth];
    document.getElementById('dailyLabel').textContent = `✦ שיעור תניא יומי · לשנת ${yearGematria(cycleYear)} ✦`;
    document.getElementById('monthTitle').textContent = `${HEB.monthName(mo.y, mo.m)} ${yearGematria(mo.y)}`;
    document.getElementById('btnMonthPrev').disabled = viewMonth === 0;
    document.getElementById('btnMonthNext').disabled = viewMonth === CYCLE_MONTHS.length - 1;
    grid.innerHTML = '';
    mo.idx.forEach(i => {
        const s = shiurForIdx(i);
        const isToday = i === todayIdx;
        const unit = TANYA.units[s.start[0]];
        const card = document.createElement('div');
        card.className = 'month-day-card' + (isToday ? ' today-month' : '') + (mode === 'daily' && i === currentIdx ? ' selected' : '');
        card.dataset.idx = i;
        card.innerHTML = `
            ${isToday ? '<div class="today-month-badge">היום</div>' : ''}
            <div class="month-day-num" style="${isToday ? 'margin-top:14px' : ''}">${toGematria(s.h.d)}</div>
            <div class="month-day-range">${unit.t}</div>
            <div class="month-day-count">${TANYA.parts[unit.part].name}</div>
            <div class="month-done-progress ${set.has(dayKey(i)) ? 'has-progress' : ''}">✓ נלמד</div>
        `;
        card.onclick = () => openDay(i);
        grid.appendChild(card);
    });
}

function changeMonth(dir) {
    const next = viewMonth + dir;
    if (next < 0 || next >= CYCLE_MONTHS.length) return;
    viewMonth = next;
    buildMonthlyGrid();
}

// =====================
// תצוגת טקסט
// =====================
function showContent(title, subtitle, html, counter, canPrev, canNext, noScroll) {
    perekTitle.textContent = title;
    chapterSubtitle.textContent = subtitle;
    perekBody.innerHTML = html;
    chapterCounter.textContent = counter;
    document.getElementById('btnPrev').disabled = !canPrev;
    document.getElementById('btnNext').disabled = !canNext;
    // בשיעור היומי אין מעבר לשיעור אחר — רק השיעור שנבחר
    document.querySelector('.chapter-nav').style.display = mode === 'daily' ? 'none' : '';

    loader.style.display = 'none';
    emptyState.style.display = 'none';
    chapterContent.style.display = 'block';
    chapterContent.classList.remove('animate-in');
    void chapterContent.offsetWidth;
    chapterContent.classList.add('animate-in');
    updateMarkReadBtn();
    if (!noScroll) document.getElementById('chapterCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const para = html => `<p>${html}</p>`;

function openUnit(u) {
    if (!TANYA || !(u >= 0 && u < TANYA.units.length)) return;
    mode = 'general';
    currentUnit = u;
    const unit = TANYA.units[u];
    perekSelect.value = u;
    const part = TANYA.parts[unit.part];
    showContent(unit.t, `${part.name} · ${part.num}`, unit.p.map(para).join(''),
        `${u + 1} / ${TANYA.units.length}`, u > 0, u < TANYA.units.length - 1);
    refreshHighlights();
}

function openDay(i, noScroll) {
    if (!TANYA || !CYCLE[i]) return;
    mode = 'daily';
    switchTab('daily');
    currentIdx = i;
    if (monthOfIdx(i) !== viewMonth) { viewMonth = monthOfIdx(i); buildMonthlyGrid(); }
    const s = shiurForIdx(i);
    const paras = shiurParagraphs(s);
    let html = '', lastU = -1;
    paras.forEach(({ u, p, html: h }) => {
        if (u !== lastU) {
            const cont = p > 0 ? ' <span class="unit-cont">(המשך)</span>' : '';
            html += `<div class="unit-heading">${unitLabel(u)}${cont}</div>`;
            lastU = u;
        }
        html += para(h);
    });
    const dateText = `${toGematria(s.h.d)} ${HEB.monthName(s.h.y, s.h.m)}`;
    showContent('שיעור יומי', `${dateText}${i === todayIdx ? ' · היום' : ''}`, html, dateText, false, false, noScroll);
    refreshHighlights();
}

function openToday() { openDay(todayIdx); }

function refreshHighlights() {
    document.querySelectorAll('.general-chapter-btn').forEach(b =>
        b.classList.toggle('reading', mode === 'general' && +b.dataset.unit === currentUnit));
    document.querySelectorAll('.month-day-card').forEach(c =>
        c.classList.toggle('selected', mode === 'daily' && +c.dataset.idx === currentIdx));
    document.getElementById('btnToday').hidden = mode === 'daily' && currentIdx === todayIdx;
}

function navigate(dir) {
    if (mode !== 'daily') openUnit(currentUnit + dir);
}

// =====================
// סימון "למדתי"
// =====================
function isCurrentRead() {
    return mode === 'daily'
        ? getSet(dailyKey).has(dayKey(currentIdx))
        : currentUnit >= 0 && getSet(generalKey).has(TANYA.units[currentUnit].k);
}

function updateMarkReadBtn() {
    const read = isCurrentRead();
    document.getElementById('btnMarkRead').className = 'btn-mark-read' + (read ? ' done' : '');
    document.getElementById('markReadIcon').textContent = read ? '✓' : '☐';
    document.getElementById('markReadText').textContent = read ? 'נלמד · לחץ לביטול' : 'למדתי';
}

function toggleRead() {
    if (mode === 'daily') {
        const s = getSet(dailyKey);
        const k = dayKey(currentIdx);
        s.has(k) ? s.delete(k) : s.add(k);
        saveSet(dailyKey, s);
        buildMonthlyGrid();
    } else {
        if (currentUnit < 0) return;
        const k = TANYA.units[currentUnit].k;
        const s = getSet(generalKey);
        s.has(k) ? s.delete(k) : s.add(k);
        saveSet(generalKey, s);
        buildGeneralGrid();
    }
    updateMarkReadBtn();
}

function clearGeneralReads() {
    if (!confirm('למחוק את כל הסימונים של הקריאה הכללית?')) return;
    localStorage.removeItem(generalKey);
    buildGeneralGrid();
    if (chapterContent.style.display !== 'none') updateMarkReadBtn();
}

function clearDailyReads() {
    if (!confirm('למחוק את כל סימוני השיעור היומי בשנה זו?')) return;
    localStorage.removeItem(dailyKey);
    buildMonthlyGrid();
    if (chapterContent.style.display !== 'none') updateMarkReadBtn();
}

// =====================
// מצב בהיר / כהה
// =====================
function applyTheme(theme) {
    const light = theme === 'light';
    if (light) document.documentElement.dataset.theme = 'light';
    else delete document.documentElement.dataset.theme;
    document.querySelector('meta[name="theme-color"]').content = light ? '#f9fafb' : '#0a1628';
    const btn = document.getElementById('btnTheme');
    btn.textContent = light ? '🌙' : '☀️';
    btn.title = light ? 'מעבר למצב כהה' : 'מעבר למצב בהיר';
}
function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
    try { localStorage.setItem('tanya_theme', next); } catch (e) {}
}
applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

// =====================
// גודל טקסט
// =====================
const TEXT_SCALES = [0.85, 1, 1.15, 1.3, 1.5, 1.75];
let textScaleIndex = 1;
try {
    const stored = parseInt(localStorage.getItem('tanya_text_scale'), 10);
    if (TEXT_SCALES[stored]) textScaleIndex = stored;
} catch (e) {}

function applyTextScale() {
    document.documentElement.style.setProperty('--text-scale', TEXT_SCALES[textScaleIndex]);
    document.getElementById('btnTextSmaller').disabled = textScaleIndex === 0;
    document.getElementById('btnTextBigger').disabled = textScaleIndex === TEXT_SCALES.length - 1;
}
function changeTextScale(dir) {
    const next = textScaleIndex + dir;
    if (!TEXT_SCALES[next]) return;
    textScaleIndex = next;
    try { localStorage.setItem('tanya_text_scale', String(textScaleIndex)); } catch (e) {}
    applyTextScale();
}
applyTextScale();

// =====================
// ניווט ושיתוף
// =====================
function goHome() {
    window.scrollTo(0, 0);
    window.location.href = window.location.pathname;
}
document.querySelector('.logo').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome(); }
});

function shareUrl() {
    const base = window.location.origin + window.location.pathname;
    // משיעור יומי — הקישור פותח את שיעור היום; מקריאה כללית — את העמוד הראשי
    const inDaily = document.getElementById('sectionDaily').classList.contains('active');
    return inDaily ? `${base}?today=1` : base;
}

function shareToWhatsapp() {
    // נשלח רק הקישור, בלי טקסט נלווה
    const text = shareUrl();
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}

// =====================
// טעינה
// =====================
function populateSelect() {
    TANYA.parts.forEach((part, pi) => {
        const group = document.createElement('optgroup');
        group.label = `${part.name} · ${part.num}`;
        TANYA.units.forEach((unit, u) => {
            if (unit.part !== pi) return;
            const opt = document.createElement('option');
            opt.value = u;
            opt.textContent = `${part.name} · ${unit.t}`;
            group.appendChild(opt);
        });
        perekSelect.appendChild(group);
    });
    perekSelect.selectedIndex = -1;
}

fetch('tanya.json?v=1')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(data => {
        TANYA = data;
        populateSelect();
        buildGeneralGrid();
        buildMonthlyGrid();
        loader.style.display = 'none';

        // פתיחה מקישור משותף: ?perek=la_5 או ?today=1
        const params = new URLSearchParams(window.location.search);
        const key = params.get('perek');
        const u = TANYA.units.findIndex(x => x.k === key);
        if (u >= 0) openUnit(u);
        else if (params.get('today')) openToday();
    })
    .catch(() => {
        loader.style.display = 'none';
        emptyState.querySelector('.empty-text').textContent = 'שגיאה בטעינת הספר. נסה שנית.';
    });
