'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const normKey = (s) => String(s || '').replace(/[\s,.!?;:'"、，。！？；：「」『』（）()~～…\-—]/g, '');

const SILENCE_MS = 1500;
const BOUNDARY = '。！？!?…～~\n';
const HISTORY_KEY = 'aicoach.history.v1';

const state = {
  scenarios: [],
  scenario: null,
  messages: [],
  mode: 'practice',
  checklist: {},
  trust: 45,
  alerts: [],
  startedAt: 0,
  endedAt: 0,
  timerId: 0,
  chatCtrl: null,
  partial: null,
  ended: true,
  providerReady: false,
  providerLabel: '',
  statusSig: '',
  report: null,
  // 教練：雲端模型可以同時跑好幾輪，每輪對應業務的第幾句話
  coachParallel: false,
  repTurn: 0,
  coachBusy: 0,
  coachCtrls: new Set(), // 還在跑的教練，每個記著看的是第 from～turn 句
  coach: newCoach(),
  evalPending: false, // 即時對話已掛斷、評分還沒成功：再按「結束並評分」只重新評分
  evalBusy: false,
  hitWords: new Set(), // 講話中已經跳過提醒的禁語，定案時不再重複跳
  rep: null, // 業務自己的背景（稱呼、職稱），由伺服器算好
  // 伺服器狀態：舊版伺服器沒有的欄位都當作本機
  status: null,
  hosted: !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname),
  provider: '',
  active: '',
  canAdmin: true,
  fallbackNoted: false, // 這通電話已經提醒過「改用備援」
};

// ------------------------------------------------------------------ 圖示（線條風格）

const PHONE = '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>';
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  phone: PHONE,
  phoneIn: `${PHONE}<path d="M16 2v6h6"/><path d="m22 2-6 6"/>`,
  phoneOut: `${PHONE}<path d="M22 8V2h-6"/><path d="m16 8 6-6"/>`,
  phoneOff: '<path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><path d="M22 2 2 22"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
  micOff: '<path d="M2 2l20 20"/><path d="M18.89 13.23A7 7 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M12 19v3"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  list: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  retry: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  play: '<path d="M6 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L7.5 3.64A1 1 0 0 0 6 4.5z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  volume: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  volumeX: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
  edit: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  arrowUp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
};

function icon(name) {
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

function hydrateIcons(root = document) {
  $$('[data-icon]', root).forEach((el) => { el.outerHTML = icon(el.dataset.icon); });
}

// ------------------------------------------------------------------ 共用

const offline = () => (state.hosted
  ? '連不到雲端網站，請檢查網路後重新整理'
  : '連不到對練程式，請確認黑色視窗還開著，或重新執行 start.bat');
const httpError = (status) => `伺服器回應錯誤（代碼 ${status}）`;
// 不用登入的網站（雲端 AUTH_MODE=open）對一般訪客不提通行碼和登入
const noLogin = () => state.status?.auth?.required === false;
const adminOnly = () => (noLogin() ? '只有管理者能改設定' : '需要管理者通行碼：請登出後用管理者通行碼登入');

// 雲端登入過期或還沒設定好：回登入頁（登入頁會列出缺什麼）
let leaving = false;
function toLogin() {
  if (leaving) return;
  leaving = true;
  location.href = '/login';
}

// 連不到伺服器時，瀏覽器只會給英文的 Failed to fetch：換成看得懂的中文；自己取消的照原樣丟出
async function request(path, opts) {
  let res;
  try {
    res = await fetch(path, opts);
  } catch (e) {
    if (e.name === 'AbortError' || e.name === 'TimeoutError') throw e;
    throw new Error(offline());
  }
  if (res.status === 401 || res.status === 503) {
    const d = await res.clone().json().catch(() => ({}));
    if (d.login || d.setup) {
      toLogin();
      throw new Error('請先登入');
    }
  }
  return res;
}

async function api(path, body, signal) {
  const opts = body === undefined
    ? { signal }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal };
  const res = await request(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // 保留伺服器回的欄位（例如 field），編輯器才知道要標紅哪一格；需要管理者的由呼叫端照常跳通知
    const e = new Error(res.status === 403 && data.admin ? adminOnly() : data.error || httpError(res.status));
    e.data = data;
    throw e;
  }
  return data;
}

// 只接受 ChatGPT 自己的網址，伺服器給的值怪怪的就用預設
function usageUrl() {
  const u = state.status?.chatgpt?.manage_usage_url;
  return typeof u === 'string' && /^https:\/\/chatgpt\.com\//.test(u) ? u : 'https://chatgpt.com/settings/usage';
}

// text 可含 HTML：呼叫端要自行跳脫使用者或 AI 產生的內容
function toast(text, kind = 'info', ms = 3600, title = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'danger' || kind === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(kind === 'info' ? 'info' : 'alert')}<div>${title ? `<b>${esc(title)}</b>` : ''}${text}</div>`;
  $('#toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 250);
}

function animateNumber(el, from, to, ms) {
  if (!ms) { el.textContent = to; return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function fmtDuration(secs) {
  return `${Math.floor(secs / 60)} 分 ${secs % 60} 秒`;
}

function fmtDate(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ------------------------------------------------------------------ 頁面切換

function show(name) {
  // 離開編輯器就清掉表單：AI 草稿裡的隱藏設定不會留到通話或報告畫面
  if (name !== 'editor') ScenarioAdmin.close();
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  $('#app').classList.toggle('in-call', name === 'call');
  $('.main').scrollTop = 0;
}

// ⓘ 收著的說明（id 是 ⓘ 按鈕 aria-controls 指的那一塊）：平常照使用者點開或收起；
// must = 有狀況要處理（例如開關不能開的原因）：不用點就顯示，並用警示色
function infoMust(id, must) {
  const el = document.getElementById(id);
  const btn = $(`.info-btn[aria-controls="${id}"]`);
  el.dataset.must = must ? '1' : '';
  el.classList.toggle('info-warn', must);
  el.hidden = !(must || btn?.getAttribute('aria-expanded') === 'true');
}

// 管理選單（情境設定、系統設定）：業務每天只用得到對練、紀錄、我的背景，出題和系統設定收在這一組，
// 平常收著；開或關記在這個瀏覽器。
const ADMIN_VIEWS = ['scenarios', 'settings'];
const AdminNav = {
  KEY: 'aicoach.adminNav',
  get open() { return $('#btnAdmin').getAttribute('aria-expanded') === 'true'; },
  set(open, { remember = false, reveal = false } = {}) {
    $('#btnAdmin').setAttribute('aria-expanded', String(open));
    $('#adminNav').hidden = !open;
    if (remember) {
      try { localStorage.setItem(this.KEY, open ? '1' : '0'); } catch { /* 存不了就只管這一次 */ }
    }
    // 手機上選單是一列左右滑的：展開後把新出現的項目捲進畫面
    if (open && reveal) $('#adminNav').lastElementChild.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  },
  init() {
    let saved = '';
    try { saved = localStorage.getItem(this.KEY) || ''; } catch { /* 讀不到就收著 */ }
    this.set(saved === '1');
    $('#btnAdmin').addEventListener('click', () => this.set(!this.open, { remember: true, reveal: true }));
  },
};

function setNav(name) {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.nav === name));
  // 進到管理裡的頁面（例如從情境編輯回到清單）：選單要打開，才看得到現在在哪一頁
  const inAdmin = ADMIN_VIEWS.includes(name);
  $('#btnAdmin').classList.toggle('has-active', inAdmin);
  if (inAdmin) AdminNav.set(true);
  // 手機上選單是一列左右滑的：現在這一頁的項目要看得到（只動左右，不動整頁的上下捲動）
  const nav = $('.sb-nav');
  const act = $('.nav-item.active', nav);
  if (act && nav.scrollWidth > nav.clientWidth) {
    const n = nav.getBoundingClientRect();
    const r = act.getBoundingClientRect();
    if (r.right > n.right) nav.scrollLeft += r.right - n.right + 8;
    else if (r.left < n.left) nav.scrollLeft -= n.left - r.left + 8;
  }
}

// 正在看的表單有沒有改到一半
function formDirty() {
  if ($('#view-rep').classList.contains('active') && Rep.dirty) return true;
  if ($('#view-wizard').classList.contains('active') && Arena.dirty) return true; // 新增情境的三步驟
  return $('#view-editor').classList.contains('active') && ScenarioAdmin.dirty;
}

function leaveFormIfNeeded() {
  return !formDirty() || window.confirm('還沒儲存，要放棄這次的修改嗎？');
}

function leaveCallIfNeeded() {
  if (!leaveFormIfNeeded()) return false;
  if (state.ended || !$('#view-call').classList.contains('active')) return true;
  if (state.messages.some((m) => m.role === 'rep') && !window.confirm('要放棄這次對練嗎？')) return false;
  stopSession();
  return true;
}

function go(name) {
  if (!leaveCallIfNeeded()) return;
  Arena.discard(); // 已經確認要離開：三步驟裡沒存的內容不用再問第二次
  if (name === 'history') renderHistory();
  if (name === 'rep') Rep.render();
  if (name === 'scenarios') ScenarioAdmin.renderList();
  // 系統設定：以前的「聲音設定」和「AI 大腦」合成一頁，兩邊都要畫
  if (name === 'settings') { renderVoices(); Brain.render(true); } else stopPreview();
  show(name);
  setNav(name);
}

window.addEventListener('beforeunload', (e) => {
  if (!formDirty()) return;
  e.preventDefault();
  e.returnValue = '';
});

// ------------------------------------------------------------------ AI 大腦狀態

const shortLabel = (label) => String(label || '').replace(/（.*$/, '').trim();
// 名字代進句子後，中文和中文之間不留空白（「改用 本機模型」→「改用本機模型」）；英文前後的空白保留
const tidy = (s) => String(s).replace(CJK_GAP, '$1'); // CJK_GAP 在下面「即時對話」那段

// ChatGPT 不能用時接手的大腦：照設定好的備援順序，沒有就籠統說
function backupName() {
  const ok = (id) => (state.status?.providers || []).some((p) => p.id === id && p.configured);
  if (ok('gemini')) return 'Gemini';
  return ok('ollama') ? '本機模型' : '其他大腦';
}

function brainName(id) {
  if (id === 'chatgpt') return 'ChatGPT';
  const p = (state.status?.providers || []).find((x) => x.id === id);
  return shortLabel(p?.label) || id;
}

// 還沒設定金鑰的大腦不列出來（列了也不能選，只會讓選單變長）；現在選的那個和 ChatGPT 一定列。
// ChatGPT 要先登入（雲端版是從本機同步上去），還不能選時在後面寫原因
function providerOptions(s) {
  const why = (p) => (p.id !== 'chatgpt' ? '（未設定）' : s.chatgpt?.mode === 'synced' ? '（未同步）' : '（未登入）');
  return (s.providers || []).filter((p) => p.configured || p.id === s.provider || p.id === 'chatgpt').map((p) =>
    `<option value="${esc(p.id)}"${p.id === s.provider ? ' selected' : ''}${p.configured ? '' : ' disabled'}>${esc(p.label)}${p.configured ? '' : why(p)}</option>`).join('');
}

// 雲端版：資料存在雲端資料庫，不是這台電腦的檔案
function hostedCopy() {
  const kind = state.status?.storage?.kind;
  const cloud = state.hosted || (!!kind && kind !== 'file');
  $('#historyNote').textContent = cloud ? '紀錄只存在這個瀏覽器裡。' : '紀錄只存在這台電腦的瀏覽器裡。';
  $('#repNote').textContent = !cloud ? '只存在這台電腦的 profile.json，下一通電話開始生效。'
    : kind === 'memory' ? '雲端資料庫還沒接上，重新部署後會不見；下一通電話開始生效。'
      : '存在雲端資料庫（Upstash），下一通電話開始生效。';
}

// 通話畫面：正在用 ChatGPT 方案時照 OpenAI 的規定標示，並附上 Manage usage
function updatePlanTag() {
  const tag = $('#planTag');
  tag.classList.toggle('hidden', state.active !== 'chatgpt');
  tag.querySelector('a').href = usageUrl();
}

// ChatGPT 用量到上限或登入過期：狀態一變就說一次（用量上限要附 Manage usage）
function chatgptAlerts(prev, s) {
  const c = s.chatgpt;
  if (!prev || !c || s.provider !== 'chatgpt') return;
  const backup = s.active && s.active !== 'chatgpt' ? brainName(s.active) : 'Gemini';
  if (c.cooldown_until > Date.now() / 1000 && c.cooldown_until !== prev.cooldown_until) {
    toast(`${esc(tidy(`用量已達上限，先改用 ${backup}。`))} <a href="${esc(usageUrl())}" target="_blank" rel="noopener">Manage usage</a>`, 'warn', 10000, 'ChatGPT 方案');
  } else if (c.needs_login && !prev.needs_login) {
    const how = s.hosted ? '請在本機版按「登入並同步到雲端」' : '請到「管理 → 系統設定」重新登入';
    toast(esc(tidy(`登入過期：${how}。先改用 ${backup}。`)), 'warn', 10000, 'ChatGPT');
  }
}

function applyStatus(s) {
  const prev = state.status;
  state.status = s;
  if (typeof s.hosted === 'boolean') state.hosted = s.hosted;
  state.provider = s.provider || '';
  state.active = s.active || s.provider || '';
  state.canAdmin = s.can_admin !== false;
  // 「AI 大腦」頁的選單靠這個判斷要不要重畫（側邊欄以前也有一個切換大腦的選單，現在只留在那一頁）
  state.statusSig = JSON.stringify(s.providers) + s.provider + (s.chatgpt?.mode || '') + state.canAdmin;
  // 側邊欄：大腦連不上（down）才會出現一行說明
  $('#provider').classList.toggle('ready', s.ready);
  $('#provider').classList.toggle('down', !s.ready);
  $('#providerMsg').textContent = s.message;
  state.providerReady = s.ready;
  state.providerLabel = s.label;
  state.live = !!s.live;
  state.face = state.live && !!s.avatar?.on; // 真人模式：只用在即時通話
  state.coachParallel = !!s.coach_parallel;
  updatePlanTag();
  hostedCopy();
  chatgptAlerts(prev?.chatgpt, s);
  if ($('#view-settings').classList.contains('active')) Brain.render();
}

let statusAt = 0;
async function refreshStatus() {
  let s;
  try {
    s = await api('/api/status');
  } catch {
    $('#provider').classList.remove('ready');
    $('#provider').classList.add('down');
    $('#providerMsg').textContent = state.hosted ? '連不到雲端網站，請重新整理' : '伺服器沒有回應，請重新執行 start.bat';
    state.providerReady = false;
    return;
  }
  statusAt = Date.now();
  applyStatus(s);
}

// 本機 6 秒問一次；雲端每問一次都算一次函式呼叫，改成 30 秒；分頁沒在看就不問
let pollTimer = 0;
function pollStatus() {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    if (!document.hidden) await refreshStatus();
    pollStatus();
  }, state.hosted ? 30000 : 6000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && statusAt && Date.now() - statusAt > 5000) refreshStatus();
});

async function setProvider(id) {
  try {
    await api('/api/provider', { provider: id });
    toast('已切換 AI 大腦', 'info', 2000);
  } catch (err) {
    toast(esc(err.message), 'error', 7000);
  }
  state.statusSig = '';
  refreshStatus();
}

// 主要大腦臨時不能用、這句改由備援回答：每通電話只提醒一次
function noteFallback(label, brain) {
  if (state.fallbackNoted) return;
  state.fallbackNoted = true;
  toast(esc(tidy(`${brainName(state.provider)} 暫時不能用，改用 ${shortLabel(label) || brainName(brain)}`)), 'warn', 5000);
  setTimeout(refreshStatus, 800);
}

// ------------------------------------------------------------------ 系統設定頁最上面：現在的設定加起來，一通電話會是什麼樣子
// 以前要看「AI 大腦」和「聲音設定」兩頁、四個開關才拼得出來。狀態或語音設定一變就重畫。

let setupNowSig = '';
function renderSetupNow() {
  const s = state.status;
  if (!s) return;
  const t = state.tts;
  const a = t?.avatar || s.avatar;
  const custs = t?.customers || [];
  const live = !!s.live; // 開著而且能用
  const rows = [];
  rows.push(['通話方式', live ? '即時通話' : '一般模式',
    live ? '客戶即時回話，可以隨時插話'
      : s.live_enabled ? '即時通話開著，但還不能用；講完停 1.5 秒才送出，客戶再回話'
        : '講完停 1.5 秒才送出，客戶再回話']);
  let face = ['只有聲音', '畫面上是畫的頭像'];
  if (a?.on && live) {
    if (a.provider === 'selfhost') {
      const have = new Set(a.selfhost_faces || []);
      const names = custs.filter((c) => have.has(c.avatar)).map((c) => c.name);
      face = ['真人臉（自架）', names.length ? `有臉的客戶：${names.join('、')}；其他客戶只有聲音` : '引擎還沒準備好臉孔，這段時間只有聲音'];
    } else if (a.sandbox) {
      face = ['真人臉（HeyGen 測試模式）', '一律用 Wayne，影像大約 1～2 分鐘後結束'];
    } else {
      const none = custs.filter((c) => !c.face);
      // 一組可能有好幾位客戶：只寫第一位的名字，整串名字下面的清單看得到
      const who = (c) => (String(c.name).includes('、') ? `${String(c.name).split('、')[0]}那一組` : c.name);
      face = ['真人臉（HeyGen）', !none.length ? '每一組客戶都挑好臉孔了'
        : none.length === custs.length ? '還沒幫客戶挑臉孔，通話時只有聲音'
          : `還沒挑臉孔、只有聲音的：${none.map(who).join('、')}`];
    }
  } else if (a?.enabled) {
    face = ['只有聲音', live ? '真人模式開著，但還不能用' : '真人模式開著，但要開即時通話才會出現'];
  }
  rows.push(['客戶的臉', ...face]);
  const tts = t?.providers?.find((p) => p.id === t.provider);
  rows.push(['客戶的聲音', live ? 'Gemini Live 內建聲音' : tts?.label || '—',
    live ? '照每位客戶的性別和年齡自動挑，也可以在下面指定'
      : tts?.id === 'browser' ? '免費，但聽起來像在念稿' : '可以在下面幫每一組客戶挑']);
  const rest = (Array.isArray(s.chain) ? s.chain : []).filter((id) => id !== state.active);
  rows.push(['教練和評分', shortLabel(s.label) || '—', [
    s.ready ? '' : s.message || '還沒就緒',
    rest.length ? `不能用時改用 ${rest.map(brainName).join('、')}` : '',
  ].filter(Boolean).join('；')]);
  const html = `<h2>現在一通電話是這樣</h2><dl>${rows.map(([k, v, note]) =>
    `<dt>${esc(k)}</dt><dd><b>${esc(v)}</b>${note ? `<span>${esc(tidy(note))}</span>` : ''}</dd>`).join('')}</dl>`;
  if (html === setupNowSig) return; // 沒變就不重畫（這一塊會念給螢幕閱讀器聽）
  setupNowSig = html;
  $('#setupNow').innerHTML = html;
}

// ------------------------------------------------------------------ 系統設定頁：教練和評分用的 AI（文字大腦）、ChatGPT 方案、即時通話

const Brain = (() => {
  let cardSig = '';
  let noticeSig = '';
  let modelsKey = ''; // 已經載入哪個帳號的模型清單
  let modelSig = '';
  let models = [];
  let urlEdited = false;
  let opened = false;
  let cloudBusy = false;
  let liveBusy = false;

  const nowSec = () => Date.now() / 1000;
  const toMs = (t) => (typeof t === 'number' ? (t < 1e12 ? t * 1000 : t) : Date.parse(t) || 0);
  const hhmm = (sec) => {
    const d = new Date(sec * 1000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const tag = (text, kind = '') => `<span class="tag ${kind}">${esc(text)}</span>`;
  const usageLink = (primary) => `<a class="pill${primary ? ' primary' : ''}" href="${esc(usageUrl())}" target="_blank" rel="noopener" title="到 ChatGPT 查看和調整用量">Manage usage${icon('external')}</a>`;
  // 按鈕文字照 OpenAI 規定用 Continue with ChatGPT；官方圖示還沒確認，先只用文字
  const signInBtn = () => '<button class="pill primary" type="button" data-act="signin">Continue with ChatGPT</button>';

  // local：這台電腦自己登入；synced：本機登入後同步到雲端；hosted：OpenAI 核准的雲端登入
  function phaseOf(c) {
    const synced = c.mode === 'synced';
    if (c.mode === 'off') return 'off';
    if (!synced && c.available === false && c.blocked_reason) return 'blocked';
    if (c.needs_login) return 'expired';
    if (!c.signed_in) return synced ? 'unsynced' : 'signin';
    if (c.cooldown_until > nowSec()) return 'cooldown';
    if (c.plan_usage === false) return 'noplan';
    return 'on';
  }

  function cardHTML(s, c, phase) {
    const fb = esc(backupName());
    const synced = c.mode === 'synced';
    const inUse = state.active === 'chatgpt';
    const email = c.email ? `<p class="cg-who">${esc(c.email)}</p>` : '';
    const logout = synced
      ? (state.canAdmin ? '<button class="pill ghost" type="button" data-act="clear">清除雲端的 ChatGPT 憑證</button>' : '')
      : '<button class="pill ghost" type="button" data-act="logout">登出</button>';
    let head = '';
    let body = '';
    let acts = '';
    switch (phase) {
      case 'off':
        head = tag('沒有開啟');
        body = `<p>${esc(c.blocked_reason || (s.hosted
          ? '雲端版還沒開 ChatGPT：到 Vercel 新增 CHATGPT_SYNC_KEY 後 Redeploy，再從本機版同步。'
          : '這裡不能用 ChatGPT 登入。'))}</p>`;
        break;
      case 'blocked':
        head = tag('不能使用');
        body = `<p>${esc(c.blocked_reason)}</p>`;
        break;
      case 'unsynced':
        head = tag('還沒同步');
        body = `<p>還沒同步：請在本機版按「登入並同步到雲端」。</p><p class="muted">同步之前由 ${fb} 回答。</p>`;
        break;
      case 'expired':
        head = tag('登入過期', 'amber');
        body = synced
          ? `<p>ChatGPT 登入過期：請在本機版按「登入並同步到雲端」。</p><p class="muted">這段時間由 ${fb} 回答。</p>`
          : `${email}<p>登入過期，請重新登入。這段時間由 ${fb} 回答。</p>`;
        acts = (synced ? '' : signInBtn()) + logout;
        break;
      case 'signin':
        body = '<p>用你自己的 ChatGPT Plus 或 Pro 方案當文字大腦，不用另外付 API 費用。只限你本人的帳號。</p>'
          + `<p class="muted">${c.mode === 'hosted' ? '' : '這是這台電腦的登入；雲端版在下面另外同步。'}ChatGPT 不能用時自動改用 ${fb}。</p>`;
        acts = signInBtn();
        break;
      case 'cooldown':
        head = tag('用量已達上限', 'amber');
        body = `${email}<p>用量已達上限，暫用 ${fb}${Number.isFinite(c.cooldown_until) ? `，約 ${hhmm(c.cooldown_until)} 後再試` : ''}。</p>`;
        acts = usageLink(true) + logout;
        break;
      case 'noplan':
        head = tag('不能用方案', 'amber');
        body = `${email}<p>這個帳號不能用 ChatGPT 方案（要 Plus 或 Pro），先用 ${fb}。</p>`;
        acts = (synced ? '' : signInBtn()) + logout;
        break;
      default:
        head = inUse ? tag('使用 ChatGPT 方案', 'green') : tag('已登入');
        body = email + (inUse
          ? `<p class="muted">一般通話的客戶、教練和評分都用你的 ChatGPT 方案；不能用時自動改用 ${fb}。</p>`
          : '<p class="muted">已登入，但上面「教練和評分用的 AI」沒有選 ChatGPT。</p>')
          + (synced ? '<p class="muted">憑證加密存在雲端資料庫，由雲端自己續期。</p>' : '');
        acts = usageLink(false)
          + (!inUse && state.canAdmin ? '<button class="pill" type="button" data-act="use">改用 ChatGPT</button>' : '')
          + logout;
    }
    return tidy(`<div class="cg-head"><b>ChatGPT</b>${head}</div>${body}${acts ? `<div class="cg-actions">${acts}</div>` : ''}`);
  }

  function fillModels(c) {
    const sig = JSON.stringify([models, c.model, c.coach_model, state.canAdmin]);
    if (sig === modelSig) return; // 沒變就不重畫，下拉選單開著也不會被關掉
    modelSig = sig;
    const first = models[0]?.display_name || models[0]?.slug || '';
    const opts = (cur) => [`<option value="">自動${first ? `（${esc(first)}）` : ''}</option>`]
      .concat(models.map((m) => `<option value="${esc(m.slug)}"${m.slug === cur ? ' selected' : ''}>${esc(m.display_name || m.slug)}</option>`))
      .concat(cur && !models.some((m) => m.slug === cur) ? [`<option value="${esc(cur)}" selected>${esc(cur)}（不在清單裡）</option>`] : [])
      .join('');
    const pick = (v) => (v === 'auto' ? '' : v || ''); // 「自動」有的版本存成 auto
    $('#cgModel').innerHTML = opts(pick(c.model));
    $('#cgCoachModel').innerHTML = opts(pick(c.coach_model));
    $('#cgModel').disabled = !state.canAdmin;
    $('#cgCoachModel').disabled = !state.canAdmin;
  }

  async function loadModels(c, force) {
    const key = `${c.mode}|${c.email}`;
    if (!force && key === modelsKey) { fillModels(c); return; }
    modelsKey = key;
    $('#cgModelNote').textContent = '載入模型清單中…';
    try {
      const d = await api('/api/chatgpt/models');
      models = Array.isArray(d.models) ? d.models.filter((m) => m && m.slug) : [];
      $('#cgModelNote').textContent = models.length ? '「自動」用清單的第一個。' : '這個帳號目前拿不到模型清單，只能用「自動」。';
    } catch (err) {
      models = []; // 定時更新狀態時不重抓，下次進這一頁再試
      $('#cgModelNote').textContent = `讀不到模型清單：${err.message}`;
    }
    // 沒有清單時兩個選單都只剩「自動」：收起來，只留一行說明
    $('#cgModels').classList.toggle('no-list', !models.length);
    fillModels(state.status?.chatgpt || c);
  }

  function cloud(s, c) {
    const box = $('#cgCloud');
    const show = !s.hosted && (c.mode || 'local') === 'local';
    box.classList.toggle('hidden', !show);
    if (!show) return;
    const cl = c.cloud || {};
    const url = $('#cgCloudUrl');
    if (cl.url && !urlEdited && document.activeElement !== url) url.value = cl.url;
    if (!opened) {
      opened = true;
      if (cl.configured || cl.last_error) box.open = true;
    }
    // 同步密碼不會從伺服器拿回來，只顯示有沒有存
    $('#cgSyncKey').placeholder = cl.configured ? '已儲存；要換才重新填' : '和 Vercel 的 CHATGPT_SYNC_KEY 一樣';
    const at = cl.last_sync_at ? toMs(cl.last_sync_at) : 0;
    const t = $('#cgCloudTag');
    if (cl.last_error) { t.textContent = '同步失敗'; t.className = 'tag red'; }
    else if (at) { t.textContent = '已同步'; t.className = 'tag green'; }
    else if (cl.configured) { t.textContent = '已連上'; t.className = 'tag'; }
    else { t.textContent = ''; t.className = 'tag'; }
    let info = '先填雲端網址和同步密碼，按「儲存並測試」。';
    if (at) info = `上次同步：${fmtDate(at)}${cl.last_sync_email ? ` · ${cl.last_sync_email}` : ''}`;
    else if (cl.configured) info = '已連上雲端，按「登入並同步到雲端」用你的帳號登入。';
    $('#cgCloudInfo').innerHTML = esc(info) + (cl.last_error ? `<span class="err-text">${esc(cl.last_error)}</span>` : '');
    $('#btnCloudSave').disabled = cloudBusy || !state.canAdmin;
    $('#btnCloudSync').disabled = !cl.configured || !state.canAdmin;
    url.disabled = !state.canAdmin;
    $('#cgSyncKey').disabled = !state.canAdmin;
  }

  function chatgpt(s, enter) {
    const c = s.chatgpt;
    $('#cgSection').classList.toggle('hidden', !c);
    if (!c) return; // 舊版伺服器沒有 ChatGPT
    const phase = phaseOf(c);
    const sig = JSON.stringify([phase, c.email, c.mode, c.blocked_reason, c.cooldown_until, state.active, state.canAdmin, s.hosted, usageUrl(), backupName()]);
    if (sig !== cardSig) {
      cardSig = sig;
      $('#cgCard').innerHTML = cardHTML(s, c, phase);
    }
    const showModels = phase === 'on' || phase === 'cooldown';
    $('#cgModels').classList.toggle('hidden', !showModels);
    if (showModels) loadModels(c, enter);
    cloud(s, c);
  }

  function live(s) {
    const has = typeof s.live_enabled === 'boolean';
    $('#liveSection').classList.toggle('hidden', !has);
    if (!has) return; // 舊版伺服器：即時通話跟著「Gemini」大腦
    const sw = $('#liveSwitch');
    const avail = s.live_available !== false;
    if (!liveBusy) sw.checked = s.live_enabled;
    // 不能用但還開著（例如金鑰被拿掉）：還是讓人關掉
    sw.disabled = liveBusy || !state.canAdmin || (!avail && !s.live_enabled);
    let desc = '關閉時是一般模式：客戶用下面「教練和評分用的 AI」回話再念出來；講完停一下才會送出。';
    if (!avail) desc = s.live_reason || '要先設定 Gemini 金鑰才能開。';
    else if (s.live_enabled) desc = '客戶由 Gemini Live 即時回話：可以直接插話，客戶會停下來聽。連不上時自動退回一般模式。';
    $('#liveDesc').textContent = desc;
    infoMust('liveDesc', !avail); // 說明收在 ⓘ 裡；不能開的原因不用點就看得到
  }

  function notices(s) {
    const out = [];
    const probs = Array.isArray(s.setup_problems) ? s.setup_problems.filter(Boolean) : [];
    if (probs.length) out.push(`<div class="notice"><b>雲端還沒設定好</b><ul>${probs.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>`);
    if (s.storage?.warning) out.push(`<div class="notice">${esc(s.storage.warning)}</div>`);
    const html = out.join('');
    if (html !== noticeSig) { noticeSig = html; $('#brainNotices').innerHTML = html; }
  }

  function auth(s) {
    const a = s.auth;
    // 要登入的網站才顯示；不用登入的網站只有用管理者通行碼登入的人看得到（才能登出）
    const show = !!a?.required || a?.role === 'admin';
    $('#authSection').classList.toggle('hidden', !show);
    if (!show) return;
    $('#authName').textContent = a.name ? `已登入：${a.name}` : '已登入';
    $('#authRole').textContent = state.canAdmin ? '可以改設定。' : '只能練習，不能改設定；要改請用管理者通行碼登入。';
  }

  function render(enter = false) {
    const s = state.status;
    if (!s) { $('#brainMsg').textContent = '連線中…'; return; }
    $('#brainBadge').textContent = s.label ? `目前：${shortLabel(s.label)}` : '';
    const sel = $('#brainSelect');
    // 切換失敗時要畫回原本的選擇
    if (sel.dataset.sig !== state.statusSig || sel.value !== s.provider) {
      sel.dataset.sig = state.statusSig;
      sel.innerHTML = providerOptions(s);
    }
    sel.disabled = !state.canAdmin;
    $('#brainMsg').textContent = s.message || '';
    // 這個選單管什麼：即時通話開著時客戶是 Gemini Live 在演，這裡只管教練和評分（以前標題寫「選誰來扮演客戶」，其實不是）
    $('#brainRole').textContent = s.live
      ? '即時通話時，客戶由 Gemini Live 扮演；這裡選的 AI 負責即時教練、最後評分和「用 AI 幫我寫」。即時通話連不上、退回一般模式時，客戶也由它扮演。'
      : '現在是一般模式：扮演客戶、即時教練、最後評分和「用 AI 幫我寫」都用這裡選的 AI。';
    // 備援：主要大腦不能用時依序改用
    const rest = (Array.isArray(s.chain) ? s.chain : []).filter((id) => id !== state.active);
    $('#brainChain').textContent = [
      rest.length ? `不能用時依序改用：${rest.map(brainName).join('、')}。` : '',
      state.canAdmin ? '' : noLogin() ? '只能看，設定由管理者調整。' : '只能看；要改設定請用管理者通行碼登入。',
    ].join('');
    notices(s);
    chatgpt(s, enter);
    live(s);
    auth(s);
    renderSetupNow();
  }

  async function saveModel(field, value) {
    try {
      const s = await api('/api/chatgpt/config', { [field]: value });
      toast('已更換模型', 'info', 2000);
      if (Array.isArray(s?.providers)) applyStatus(s);
      else refreshStatus();
    } catch (err) {
      toast(esc(err.message), 'error', 6000, '換模型失敗');
      modelSig = ''; // 畫回原本的選擇
      refreshStatus();
    }
  }

  async function saveCloud() {
    const btn = $('#btnCloudSave');
    const cloudUrl = $('#cgCloudUrl').value.trim().replace(/\/+$/, '');
    const syncKey = $('#cgSyncKey').value.trim();
    const saved = !!state.status?.chatgpt?.cloud?.configured;
    // 兩格都清空：取消雲端同步的設定
    const clearing = !cloudUrl && !syncKey;
    if (clearing && (!saved || !window.confirm('要清除雲端網址和同步密碼嗎？'))) {
      if (!saved) $('#cgCloudUrl').focus();
      return;
    }
    if (!clearing && !/^https?:\/\/[^\s/]+/i.test(cloudUrl)) {
      toast('請填完整的雲端網址，例如 https://你的專案.vercel.app', 'warn', 4000);
      $('#cgCloudUrl').focus();
      return;
    }
    // 已經存過的同步密碼可以留空沿用
    if (!clearing && !syncKey && !saved) {
      toast('請填同步密碼（和 Vercel 的 CHATGPT_SYNC_KEY 一樣）', 'warn', 4000);
      $('#cgSyncKey').focus();
      return;
    }
    cloudBusy = true;
    btn.disabled = true;
    btn.textContent = '測試中…';
    try {
      await api('/api/chatgpt/cloud', { cloud_url: cloudUrl, sync_key: syncKey });
      $('#cgSyncKey').value = ''; // 存好就清掉，不留在畫面上
      urlEdited = false;
      toast(clearing ? '已清除雲端設定' : '連上雲端了，接著按「登入並同步到雲端」', 'info', 4000);
    } catch (err) {
      toast(esc(err.message), 'error', 8000, '雲端測試沒過');
    } finally {
      cloudBusy = false;
      btn.disabled = !state.canAdmin;
      btn.textContent = '儲存並測試';
      refreshStatus();
    }
  }

  $('#brainSelect').addEventListener('change', (e) => setProvider(e.target.value));
  $('#cgModel').addEventListener('change', (e) => saveModel('model', e.target.value));
  $('#cgCoachModel').addEventListener('change', (e) => saveModel('coach_model', e.target.value));
  $('#cgCloudUrl').addEventListener('input', () => { urlEdited = true; });
  $('#btnCloudSave').addEventListener('click', saveCloud);
  // 登入一律整頁跳轉：憑證只在伺服器之間傳，不經過這個網頁
  $('#btnCloudSync').addEventListener('click', () => { location.href = '/auth/chatgpt/start?target=cloud'; });

  $('#cgCard').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'signin') { location.href = '/auth/chatgpt/start'; return; }
    if (act === 'use') { setProvider('chatgpt'); return; }
    const ask = act === 'clear'
      ? `要清除雲端的 ChatGPT 憑證嗎？之後改用 ${backupName()}；要再用就到本機版重新同步。`
      : `要登出 ChatGPT 嗎？之後改用 ${backupName()}。`;
    if (!window.confirm(tidy(ask))) return;
    b.disabled = true;
    try {
      const d = await api('/api/chatgpt/logout', {});
      let msg = '已登出 ChatGPT';
      if (act === 'clear') msg = '已清除雲端的 ChatGPT 憑證';
      else if (d.remote_revoked === false) msg = '已登出。ChatGPT 那邊的授權可以到 ChatGPT 設定 → Security 移除';
      toast(msg, 'info', 5000);
      if (Array.isArray(d.status?.providers)) applyStatus(d.status);
      else refreshStatus();
    } catch (err) {
      b.disabled = false;
      toast(esc(err.message), 'error', 6000, act === 'clear' ? '清除失敗' : '登出失敗');
    }
  });

  $('#liveSwitch').addEventListener('change', async (e) => {
    const sw = e.target;
    const on = sw.checked;
    liveBusy = true;
    sw.disabled = true;
    try {
      const s = await api('/api/live/config', { enabled: on });
      toast(on ? '已開啟即時通話，下一通電話開始' : '已關閉即時通話', 'info', 2500);
      liveBusy = false;
      if (Array.isArray(s?.providers)) applyStatus(s);
      else await refreshStatus();
      renderVoices(); // 同一頁下面的真人模式、聲音的說明，都看即時通話開或關
    } catch (err) {
      liveBusy = false;
      sw.checked = !on;
      toast(esc(err.message), 'error', 6000, '切換失敗');
      refreshStatus();
    }
  });

  $('#btnLogout').addEventListener('click', async () => {
    try { await api('/api/logout', {}); } catch { /* 照樣回登入頁 */ }
    location.href = noLogin() ? '/' : '/login'; // 不用登入的網站：登出管理者後直接回練習
  });

  return { render };
})();

// ------------------------------------------------------------------ ChatGPT 登入回來

// OpenAI 的規定：第一次用 ChatGPT 方案登入時說明一次，之後不再出現
const WELCOME_KEY = 'aicoach.cgWelcomed';

function showCgWelcome() {
  try { if (localStorage.getItem(WELCOME_KEY)) return false; } catch { /* 讀不到就照樣說明 */ }
  $('#cgWelcomeUsage').href = usageUrl();
  $('#cgWelcome').classList.remove('hidden');
  $('#app').inert = true;
  $('#btnCgWelcomeOk').focus();
  return true;
}

function closeCgWelcome() {
  $('#cgWelcome').classList.add('hidden');
  $('#app').inert = false;
  try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* 存不了就下次再說一次 */ }
}

$('#btnCgWelcomeOk').addEventListener('click', closeCgWelcome);
$('#cgWelcome').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  closeCgWelcome();
});

// 伺服器回的代碼換成看得懂的話；沒列到的直接顯示代碼
const CG_REASON = {
  denied: '你在 ChatGPT 的頁面按了取消',
  no_plan: '這個帳號不能用 ChatGPT 方案（要 Plus 或 Pro）',
  no_plan_scope: '這個帳號不能用 ChatGPT 方案（要 Plus 或 Pro）',
  bad_state: '登入逾時或已經用過，請重新按一次',
  state: '登入逾時或已經用過，請重新按一次',
  expired: '登入逾時，請重新按一次',
  no_code: 'ChatGPT 沒有回傳登入資料，請再試一次',
  no_client_id: 'ChatGPT 沒有回傳登入資料，請再試一次',
  client_mismatch: '登入資料對不上，請再試一次',
  account_mismatch: '登入的帳號和原本的不同，請先登出再登入',
  exchange_failed: '換取憑證失敗，請再試一次',
  no_id_token: '身分驗證失敗，請再試一次',
  bad_id_token: '身分驗證失敗，請再試一次',
  network: '連不到 OpenAI，請檢查網路',
  timeout: '連線逾時，請再試一次',
  store: '憑證存不進去，請再試一次',
  blocked: '這裡不能用 ChatGPT 登入',
  synced: '雲端版不能直接登入：請在本機版按「登入並同步到雲端」',
  local_only: '要在本機版（start.bat）按「登入並同步到雲端」',
  no_server: '請用 start.bat 開啟再登入',
  host: '請用 http://127.0.0.1 開啟再登入',
  unsupported: '這個版本還不能同步到雲端',
  cloud_not_set: '還沒填雲端網址和同步密碼',
  bad_cloud_url: '雲端網址不對',
  sync_off: '雲端還沒設定 CHATGPT_SYNC_KEY，或網址不對（記得 Redeploy）',
  sync_key: '同步密碼不對：要和 Vercel 上的 CHATGPT_SYNC_KEY 一樣',
  rate_limited: '試太多次了，請 10 分鐘後再試',
  redirect: '雲端網址被轉址了：請貼瀏覽器網址列最後顯示的網址',
  cloud: '雲端沒有收下憑證，請看「管理 → 系統設定」裡的說明',
  cloud_not_app: '這個網址不是 AI 業務擂台的雲端版',
  cloud_unreachable: '連不到雲端網站',
  cloud_blocked: '雲端擋住了：請用正式網址（https://專案名.vercel.app），或關掉 Deployment Protection',
  sync_failed: '雲端沒有收下憑證，請再試一次',
  admin: '需要管理者通行碼才能同步到雲端',
  host_mismatch: '這份登入不是給這個雲端網站的，請重新按「登入並同步到雲端」',
  bad_client: '登入資料格式不對，請再試一次',
  missing_fields: '登入資料不完整，請再試一次',
  bad_request: '資料格式錯誤，請再試一次',
  no_port: '請用 start.bat 開啟再登入',
  bad_redirect: '請用 http://127.0.0.1 開啟再登入',
  no_host_id: '拿不到雲端的主機代號，請先按「儲存並測試」',
  bad_host_id: '雲端的主機代號不對，請先按「儲存並測試」',
};

// 從 ChatGPT 登入回來：網址帶 ?chatgpt=結果&reason=代碼，說明結果後把網址清乾淨
function signInReturn() {
  const q = new URLSearchParams(location.search);
  const result = q.get('chatgpt');
  if (!result) return;
  const code = (q.get('reason') || '').replace(/[^\w.-]/g, '').slice(0, 40);
  q.delete('chatgpt');
  q.delete('reason');
  const rest = q.toString();
  history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
  const why = code ? CG_REASON[code] || `代碼：${code}` : '請再試一次';
  go('settings');
  if (result === 'ok') {
    if (!showCgWelcome()) toast('之後由你的 ChatGPT 方案回答。', 'info', 4000, '已登入 ChatGPT');
  } else if (result === 'no_plan') {
    toast(esc(tidy(`這個帳號沒有開放 ChatGPT 方案（要 Plus 或 Pro），先用 ${backupName()}。`)), 'warn', 8000, 'ChatGPT 方案不能用');
  } else if (result === 'denied') {
    toast('你取消了 ChatGPT 登入。', 'info', 4000);
  } else if (result === 'synced') {
    toast('雲端版現在用你的 ChatGPT 方案，之後由雲端自己續期。', 'info', 6000, '已同步到雲端');
  } else if (result === 'sync_failed') {
    toast(esc(why), 'error', 9000, '同步到雲端失敗');
  } else {
    toast(esc(why), 'error', 8000, 'ChatGPT 登入失敗');
  }
}

// ------------------------------------------------------------------ 對練情境

function diffDots(level) {
  return `<span class="diff-dots">${[1, 2, 3].map((i) => `<i class="${i <= level ? 'on' : ''}"></i>`).join('')}</span>`;
}

function renderHome() {
  if (!state.scenarios.length) { // 還沒有人建情境（內建的已經拿掉）：告訴使用者去哪裡建
    $('#scenarioGrid').innerHTML = `<div class="empty scn-empty"><b>還沒有對練情境</b>先建一份商品範本（上傳商品 DM，AI 會幫你填），再建對練情境，就可以在這裡開始練習。<br>
      <button class="pill primary" type="button" id="btnHomeSetup">到情境設定</button></div>`;
    $('#btnHomeSetup').addEventListener('click', () => go('scenarios'));
    return;
  }
  $('#scenarioGrid').innerHTML = state.scenarios.map((s) => {
    const outgoing = s.call_direction === 'outgoing';
    return `<article class="scn-card" data-id="${esc(s.id)}" tabindex="0">
      <div class="scn-top">
        <div class="scn-avatar">${avatarSVG(s.customer.avatar)}</div>
        <div class="scn-who"><b>${esc(s.customer.name)}</b><span>${esc(s.customer.age)} 歲 · ${esc(s.customer.job)}</span></div>
      </div>
      <div class="scn-title">${esc(s.title)}</div>
      <div class="scn-prod"><span>商品</span>${esc(s.product)}</div>
      <p class="scn-desc">${esc(s.customer.summary)}</p>
      <div class="scn-meta">
        <span>${icon(outgoing ? 'phoneOut' : 'phoneIn')}${outgoing ? '由你撥出' : '客戶來電'}</span>
        <span>${icon('clock')}${esc(s.duration_min)} 分鐘</span>
        <span>${diffDots(s.difficulty_level || 2)}${esc(s.difficulty)}</span>
        ${s.template?.status === 'draft' ? '<span class="tag amber" title="這個情境用的商品範本，公司還沒審核">範本未審核</span>' : ''}
      </div>
    </article>`;
  }).join('');
  $$('.scn-card').forEach((card) => {
    card.addEventListener('click', () => startCall(card.dataset.id));
    card.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault(); // 焦點會移到「接聽」，不讓同一個 Enter 直接按下去
      startCall(card.dataset.id);
    });
  });
}

function envHint() {
  const hints = [];
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) hints.push('這個瀏覽器不支援語音辨識，只能打字對練');
  if (!/Edg\//.test(navigator.userAgent)) hints.push('建議用 Microsoft Edge 開啟，客戶的聲音最自然');
  $('#envHint').textContent = hints.join('；');
}

// 情境改過（新增、修改、刪除、換名字）之後，首頁和最近練習跟著更新
async function reloadScenarios() {
  const data = await api('/api/scenarios');
  state.scenarios = data.scenarios || [];
  renderHome();
  renderRecent();
}

// ------------------------------------------------------------------ 練習紀錄（存在瀏覽器）

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; }
}

function saveHistory(list) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 50))); } catch { /* 瀏覽器不允許儲存就不留紀錄 */ }
  updateHistoryCount();
  renderRecent();
}

const GRADE_TAG = { 優秀: 'green', 良好: '', 及格: 'amber', 需加強: 'red', 不通過: 'red' }; // 不通過：FCN 評分表的重大紅線

function openHistoryEntry(h) {
  renderReport(h.report, { scenario: scenarioFor(h), messages: h.messages, trust: h.trust, secs: h.secs, at: h.at, from: 'history' });
}

function renderRecent() {
  const list = loadHistory().slice(0, 8);
  if (!list.length) {
    $('#recentList').innerHTML = '<div class="recent-empty">還沒有紀錄</div>';
    return;
  }
  $('#recentList').innerHTML = list.map((h, i) => {
    const s = scenarioFor(h);
    return `<button class="recent-item" type="button" data-i="${i}" title="${esc(`${s.customer.name} · ${s.title}`)}"><span>${esc(s.customer.name)} · ${esc(s.title)}</span><b>${h.report.total}</b></button>`;
  }).join('');
  $$('#recentList .recent-item').forEach((b) => b.addEventListener('click', () => {
    if (leaveCallIfNeeded()) openHistoryEntry(list[Number(b.dataset.i)]);
  }));
}

function updateHistoryCount() {
  const n = loadHistory().length;
  $('#historyCount').textContent = n ? String(n) : '';
}

function scenarioFor(entry) {
  return state.scenarios.find((s) => s.id === entry.scenario_id) || entry.scenario;
}

function renderHistory() {
  const list = loadHistory();
  $('#btnClearHistory').style.display = list.length ? '' : 'none';
  if (!list.length) {
    $('#historyBox').innerHTML = `<div class="empty"><b>還沒有練習紀錄</b>完成一次對練並評分後，就會出現在這裡。<br><button class="pill primary" type="button" id="btnFirst">開始第一次對練</button></div>`;
    $('#btnFirst').addEventListener('click', () => go('home'));
    return;
  }
  $('#historyBox').innerHTML = list.map((h, i) => {
    const s = scenarioFor(h);
    const alerts = h.report.violations?.length ? ` · 合規警示 ${h.report.violations.length} 則` : '';
    const secs = sectionLine(h.report);
    return `<button class="list-row" type="button" data-i="${i}">
      <div class="av">${avatarSVG(s.customer.avatar)}</div>
      <div class="list-main"><b>${esc(s.customer.name)} · ${esc(s.title)}</b><span>${esc(fmtDate(h.at))} · ${h.mode === 'exam' ? '考核' : '練習'} · ${esc(fmtDuration(h.secs))}${secs ? ` · ${esc(secs)}` : ''}${alerts}</span></div>
      <div class="list-score"><span class="tag ${GRADE_TAG[h.report.grade] ?? ''}">${esc(h.report.grade)}</span><b>${h.report.total}</b></div>
    </button>`;
  }).join('');
  $$('#historyBox .list-row').forEach((row) => row.addEventListener('click', () => openHistoryEntry(list[Number(row.dataset.i)])));
}

$('#btnClearHistory').addEventListener('click', () => {
  if (!window.confirm('要刪除所有練習紀錄嗎？')) return;
  saveHistory([]);
  renderHistory();
});

// ------------------------------------------------------------------ 聲音設定

const TTS_INFO = {
  elevenlabs: {
    desc: '最自然。聲音庫有台灣口音的男女老少，也可以克隆真人聲音。',
    meta: '每月 US$6 起 · 資料在國外',
    steps: [
      '到 <a href="https://elevenlabs.io" target="_blank" rel="noopener">elevenlabs.io</a> 註冊，方案選 Starter（每月 US$6）以上',
      '點左下角的帳號 → API Keys → Create API Key',
      '把金鑰貼到下面，按「儲存金鑰」',
    ],
  },
  gemini: {
    desc: 'Google 最新的 3.8 語音。可以用文字描述，幫每位客戶設計台灣腔的聲音。',
    meta: '用多少付多少，很便宜 · 可先免費試 · 資料在國外',
    steps: [
      '到 <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> 用 Google 帳號登入',
      '按「Create API key」建立金鑰',
      '把金鑰貼到下面，按「儲存」。免費版送出的內容 Google 會拿去改進產品，公司正式使用請先開啟付費',
    ],
    note: '免費版送出的內容 Google 會拿去改進產品，公司正式使用請先開啟付費。',
  },
  yating: {
    desc: '台灣廠商（台灣人工智慧實驗室），道地台灣口音，另有台語聲音。',
    meta: '用多少付多少 · 新會員送 NT$1,000',
    steps: [
      '到 <a href="https://developer.yating.tw" target="_blank" rel="noopener">developer.yating.tw</a> 註冊',
      '在控制台建立 API Key',
      '把金鑰貼到下面，按「儲存金鑰」',
    ],
  },
  browser: { desc: '免費、不用設定，但聽起來像在念稿。', meta: '免費', steps: [] },
};
const AGE_LABEL = { young: '年輕', middle_aged: '中年', old: '年長' };
const KEY_ENV = { elevenlabs: 'ELEVENLABS_API_KEY', gemini: 'GEMINI_API_KEY', yating: 'YATING_API_KEY' };

// 雲端版的金鑰放在 Vercel 環境變數：網頁上不能貼，改成告訴他去哪裡設定
function keyFromEnv(t, pid) {
  const src = t.key_source;
  return src === 'env' || (!!src && typeof src === 'object' && src[pid] === 'env');
}

function keySteps(t, pid) {
  const info = TTS_INFO[pid];
  if (!keyFromEnv(t, pid)) return info.steps;
  const name = t.env_names?.[pid] || KEY_ENV[pid] || 'API 金鑰';
  return [
    ...info.steps.slice(0, -1),
    `到 Vercel 專案 → Settings → Environment Variables，新增 <code>${esc(name)}</code>，值貼上金鑰`,
    '到 Deployments → 最新一筆右邊的「⋯」→ Redeploy，完成後重新整理這一頁',
  ];
}

let preview = null;
let ttsBoxLive = null; // 上一次畫的時候即時通話開著嗎（還沒畫過是 null）

// 聲音和臉孔跟著頭像走：同一個頭像的客戶共用一組設定（名字一起列出來），所以不寫其中一個人的年齡
function groupMeta(c, what) {
  const n = String(c.name || '').split('、').filter(Boolean).length;
  const gender = c.gender === 'male' ? '男' : '女';
  return n > 1 ? `${gender} · ${n} 位客戶共用${what}` : `${gender} · ${esc(c.age)} 歲`;
}

function stopPreview() {
  if (preview) { preview.pause(); preview = null; }
  $$('.voice-row .play.playing').forEach((b) => { b.classList.remove('playing'); b.innerHTML = icon('play'); });
  if (window.speechSynthesis) speechSynthesis.cancel();
}

async function playPreview(button, source) {
  const wasPlaying = button?.classList.contains('playing');
  stopPreview();
  if (wasPlaying) return;
  if (button) { button.classList.add('playing'); button.innerHTML = icon('stop'); }
  const reset = () => { if (button) { button.classList.remove('playing'); button.innerHTML = icon('play'); } };
  try {
    let url = source.url;
    if (!url) {
      const res = await request('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatar: source.avatar, text: source.text, voice_id: source.voiceId || undefined }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || httpError(res.status));
      }
      url = URL.createObjectURL(await res.blob());
    }
    preview = new Audio(url);
    preview.onended = reset;
    preview.onerror = reset;
    await preview.play();
  } catch (err) {
    reset();
    toast(esc(err.message), 'error', 7000, '試聽失敗');
  }
}

async function loadTts() {
  try { state.tts = await api('/api/tts/status'); } catch { /* 保留上一次的設定 */ }
  return state.tts;
}

async function renderVoices() {
  const t = await loadTts();
  if (!t) {
    $('#voiceCustomers').innerHTML = `<p class="notice">${state.hosted ? '讀不到語音設定，請重新整理這一頁' : '讀不到語音設定，請重新執行 start.bat'}</p>`;
    return;
  }
  const current = t.providers.find((p) => p.id === t.provider);
  $('#ttsBadge').textContent = current.label;
  $('#ttsBadge').className = `tag ${t.provider === 'browser' ? '' : 'green'}`;
  // 語音服務只有一般模式用得到，即時通話的聲音是 Gemini Live 自己的：寫清楚，不然換了聲音、打電話卻沒變
  $('#ttsHint').textContent = state.live ? '即時通話用不到，退回一般模式時才會用' : '一般模式的客戶聲音由它合成';
  $('#voiceNote').textContent = !state.live ? '一般模式：客戶的聲音由下面的語音服務合成，可以幫每一組客戶挑。'
    : t.provider === 'gemini'
      ? '即時通話時，客戶用 Gemini Live 的內建聲音：照性別和年齡自動挑；在「更換 → Google 內建」選一個，那一組就固定用它。自己設計的聲音只有一般模式用得到，「試聽」聽到的也是一般模式的聲音。'
      : `即時通話時，客戶用 Gemini Live 的內建聲音（照性別和年齡自動挑）。下面是${current.label}的聲音，只有退回一般模式時用得到。`;
  $('#ttsProviders').innerHTML = t.providers.map((p) => {
    const info = TTS_INFO[p.id];
    let status = '<span class="tag">未設定</span>';
    if (p.id === 'browser') status = '<span class="tag">免費</span>';
    else if (p.configured) status = `<span class="tag green">${icon('check')}已設定</span>`;
    return `<button class="svc${p.id === t.selected ? ' on' : ''}" type="button" data-pid="${esc(p.id)}">
      <div class="svc-top"><b>${esc(p.label)}</b>${status}</div>
      <p>${esc(info.desc)}</p>
      <div class="svc-meta">${esc(info.meta)}</div>
    </button>`;
  }).join('');

  const selected = t.providers.find((p) => p.id === t.selected) || current;
  const needKey = selected.id !== 'browser' && !selected.configured;
  $('#keyBox').classList.toggle('hidden', !needKey);
  // 語音服務那一塊平常收著。第一次畫時是一般模式、即時通話剛被關掉（接下來的聲音都由它合成）、
  // 或選的服務還缺金鑰，就打開；其他時候照使用者自己開或關
  if (ttsBoxLive === null || (ttsBoxLive && !state.live)) $('#ttsBox').open = !state.live;
  ttsBoxLive = state.live;
  if (needKey) $('#ttsBox').open = true;
  if (needKey) {
    const env = keyFromEnv(t, selected.id);
    $('#keySteps').innerHTML = keySteps(t, selected.id).map((s) => `<li>${s}</li>`).join('');
    $('#keyRow').classList.toggle('hidden', env);
    $('#keyNote').textContent = env
      ? `雲端版的金鑰只放在 Vercel 的環境變數，網頁上不能貼。${TTS_INFO[selected.id].note || ''}`
      : '金鑰只會存在這台電腦的 .env 檔案裡，不會上傳到別的地方。';
  }

  $('#modelRow').classList.toggle('hidden', !t.models.length);
  $('#ttsModel').innerHTML = t.models.map((m) => `<option value="${esc(m.id)}"${m.id === t.model ? ' selected' : ''}>${esc(m.label)}</option>`).join('');
  $('#modelNote').textContent = t.model_note || '';

  const serverMode = t.provider !== 'browser';
  const autoVoice = t.provider === 'gemini' ? '第一次通話時自動設計台灣腔' : '第一次通話時自動挑台灣口音';
  $('#voiceCustomers').innerHTML = t.customers.map((c) => `
    <div class="voice-card" data-avatar="${esc(c.avatar)}">
      <div class="vc-head">
        <div class="vc-avatar">${avatarSVG(c.avatar)}</div>
        <div class="vc-who"><b>${esc(c.name)}</b><span>${groupMeta(c, '同一個聲音')}</span></div>
        <div class="vc-current"><span>目前聲音</span><b>${esc(serverMode ? (c.voice?.name || autoVoice) : '瀏覽器內建')}</b></div>
        <button class="pill" type="button" data-act="test">${icon('play')}試聽</button>
        ${serverMode ? `<button class="pill ghost" type="button" data-act="pick">更換${icon('chevronDown')}</button>` : ''}
      </div>
      <div class="vc-picker hidden"></div>
    </div>`).join('');

  $$('.voice-card', $('#voiceCustomers')).forEach((card) => { // 只找聲音的卡片：下面真人模式的卡片長得一樣
    const c = t.customers.find((x) => x.avatar === card.dataset.avatar);
    card.querySelector('[data-act="test"]').addEventListener('click', () => {
      if (serverMode) {
        if (t.provider === 'gemini' && !c.voice) toast(`第一次要先幫${esc(c.name)}設計聲音，請稍等幾秒…`, 'info', 5000);
        playPreview(null, { avatar: c.avatar, text: c.opening });
      } else {
        stopPreview();
        BrowserVoice.configure({ avatar: c.avatar, voice: { gender: c.gender } });
        BrowserVoice.speakOnce(c.opening);
      }
    });
    card.querySelector('[data-act="pick"]')?.addEventListener('click', () => togglePicker(card, c));
  });
  Faces.render(t);
  renderSetupNow();
}

function voiceRow(v, c) {
  const inUse = c.voice && c.voice.voice_id === v.voice_id;
  const meta = [v.accent, AGE_LABEL[v.age] || '', v.gender ? (v.gender === 'male' ? '男' : '女') : '', v.description].filter(Boolean).join(' · ');
  return `<div class="voice-row${inUse ? ' current' : ''}" data-id="${esc(v.voice_id)}">
    <button class="play" type="button" title="試聽">${icon('play')}</button>
    <div class="vr-main"><b>${esc(v.name)}</b><span>${esc(meta || '—')}</span></div>
    ${inUse ? '<span class="tag green">使用中</span>' : '<button class="pill sm" type="button" data-use>使用</button>'}
  </div>`;
}

async function togglePicker(card, c) {
  const box = card.querySelector('.vc-picker');
  if (!box.classList.contains('hidden')) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  box.innerHTML = '<div class="vc-loading">載入聲音清單中…</div>';
  try {
    const data = await api(`/api/tts/voices?avatar=${encodeURIComponent(c.avatar)}`);
    const gem = data.provider === 'gemini';
    const lists = [];
    if (gem) {
      lists.push(['mine', '我設計的聲音', data.mine]);
      lists.push(['library', 'Google 內建', data.library]);
    } else {
      if (data.library.length) lists.push(['library', '推薦：台灣口音', data.library]);
      lists.push(['mine', data.provider === 'yating' ? '雅婷的聲音' : '我帳號裡的聲音', data.mine]);
    }
    const empty = gem ? '還沒有設計過聲音，用上面的描述設計一個。' : '這裡還沒有聲音。可以到 ElevenLabs 網站的 Voice Library 加入聲音。';
    const design = gem ? `<div class="vc-design">
        <textarea rows="2" maxlength="300" spellcheck="false" aria-label="聲音描述">${esc(c.brief || '')}</textarea>
        <button class="pill sm primary" type="button" data-design>設計新聲音</button>
      </div>
      <p class="vc-hint">寫一兩句年齡、個性和口音，設計好會自動換上並試聽。內建聲音講中文不一定是台灣腔。</p>` : '';
    const byId = new Map([...data.library, ...data.mine].map((v) => [v.voice_id, v]));
    box.innerHTML = design + `<div class="vc-tabs">${lists.map(([k, label, arr], i) =>
      `<button type="button" class="${i === 0 ? 'on' : ''}" data-tab="${k}">${esc(label)} <span>${arr.length}</span></button>`).join('')}</div>`
      + lists.map(([k, , arr], i) => `<div class="vc-list${i === 0 ? '' : ' hidden'}" data-list="${k}">${arr.length
        ? arr.map((v) => voiceRow(v, c)).join('')
        : `<div class="vc-empty">${empty}</div>`}</div>`).join('');
    box.querySelector('[data-design]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '設計中…';
      try {
        await api('/api/tts/design', { avatar: c.avatar, brief: $('.vc-design textarea', box).value.trim() });
        toast(`已幫${esc(c.name)}換上新設計的聲音`, 'info', 2500);
        await renderVoices();
        playPreview(null, { avatar: c.avatar, text: c.opening });
      } catch (err) {
        btn.disabled = false;
        btn.textContent = '設計新聲音';
        toast(esc(err.message), 'error', 8000, '設計聲音失敗');
      }
    });
    $$('.vc-tabs button', box).forEach((b) => b.addEventListener('click', () => {
      $$('.vc-tabs button', box).forEach((x) => x.classList.toggle('on', x === b));
      $$('.vc-list', box).forEach((l) => l.classList.toggle('hidden', l.dataset.list !== b.dataset.tab));
    }));
    $$('.voice-row', box).forEach((row) => {
      const v = byId.get(row.dataset.id);
      row.querySelector('.play').addEventListener('click', (e) => playPreview(e.currentTarget, {
        url: v.preview_url, avatar: c.avatar, text: c.opening, voiceId: v.voice_id,
      }));
      row.querySelector('[data-use]')?.addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        try {
          await api('/api/tts/assign', {
            avatar: c.avatar, voice_id: v.voice_id, public_owner_id: v.public_owner_id, name: v.name,
            brief: gem && v.source === 'mine' ? v.description : undefined,
          });
          toast(`已幫${esc(c.name)}換成「${esc(v.name)}」`, 'info', 2500);
          renderVoices();
        } catch (err) {
          e.currentTarget.disabled = false;
          toast(esc(err.message), 'error', 7000, '換聲音失敗');
        }
      });
    });
  } catch (err) {
    box.innerHTML = `<div class="vc-error">${esc(err.message)}</div>`;
  }
}

$('#ttsProviders').addEventListener('click', async (e) => {
  const b = e.target.closest('.svc');
  if (!b) return;
  try { await api('/api/tts/config', { provider: b.dataset.pid }); } catch (err) { toast(esc(err.message), 'error'); }
  renderVoices();
});

$('#btnSaveKey').addEventListener('click', async () => {
  const key = $('#keyInput').value.trim();
  if (!key) { $('#keyInput').focus(); return; }
  try {
    await api('/api/tts/key', { provider: state.tts.selected, key });
    $('#keyInput').value = '';
    toast('金鑰已儲存', 'info', 2500);
    renderVoices();
  } catch (err) {
    toast(esc(err.message), 'error', 8000, '儲存失敗');
    if (err.data?.env_name) renderVoices(); // 雲端版：改顯示 Vercel 的設定步驟
  }
});

$('#ttsModel').addEventListener('change', async (e) => {
  try { await api('/api/tts/config', { model: e.target.value }); } catch (err) { toast(esc(err.message), 'error'); }
  renderVoices();
});

// ------------------------------------------------------------------ 真人模式設定（HeyGen LiveAvatar 或自架）：開關、金鑰、每位客戶的臉孔

const Faces = (() => {
  let list = null; // 臉孔清單（伺服器也有快取）；換金鑰後重抓
  let keyOpen = false; // 已經有金鑰，但想換一把
  const STEPS = [
    '到 <a href="https://app.liveavatar.com/developers" target="_blank" rel="noopener">app.liveavatar.com/developers</a> 註冊並登入',
    '複製頁面上的 API Key',
    '把金鑰貼到下面，按「儲存」',
  ];

  // 預覽圖載入失敗（網址過期之類）：換成灰色方塊，不顯示破圖
  const hideBroken = (root) => $$('img', root).forEach((img) => img.addEventListener('error', () => {
    if (img.closest('.face-tile')) img.replaceWith(document.createElement('i'));
    else img.remove();
  }, { once: true }));

  function render(t) {
    const a = t.avatar;
    $('#faceSection').classList.toggle('hidden', !a);
    if (!a) return; // 舊版伺服器沒有真人模式
    const self = a.provider === 'selfhost';
    renderProvider(a);
    $('#faceTitle').textContent = a.providers ? '真人模式' : '真人模式（HeyGen LiveAvatar）';
    const sw = $('#faceSwitch');
    sw.checked = a.enabled;
    // 不能用但還開著（例如即時通話關了）：還是讓人關掉
    sw.disabled = !state.canAdmin || (!a.available && !a.enabled);
    $('#faceDesc').textContent = !a.available ? a.reason
      : a.enabled ? `即時通話時，客戶用真人影像出現，嘴型跟著聲音動${self ? '、表情跟著信任度變' : ''}；連不上就自動改回語音。`
        : `打開後，即時通話的客戶會用${self ? '自架' : ' HeyGen '}的真人影像出現。一般通話不會用到。`;
    infoMust('faceInfo', !a.available); // 說明和注意事項收在 ⓘ 裡；不能開的原因不用點就看得到
    if (self) {
      renderSelfhost(t, a);
      return;
    }

    const server = a.key_source === 'server'; // 自己的伺服器（RunPod）：金鑰放在伺服器的環境變數
    const env = a.key_source === 'env' || server;
    const showKey = !a.key_set || (keyOpen && !env);
    $('#faceKeyBox').classList.toggle('hidden', !showKey);
    if (showKey) {
      $('#faceKeySteps').innerHTML = (server ? [
        ...STEPS.slice(0, -1),
        `在伺服器（RunPod 的 Pod 設定）的環境變數加上 <code>${esc(a.env_name)}</code>，值貼上金鑰`,
        '存好、伺服器重新啟動後，重新整理這一頁',
      ] : env ? [
        ...STEPS.slice(0, -1),
        `到 Vercel 專案 → Settings → Environment Variables，新增 <code>${esc(a.env_name)}</code>，值貼上金鑰`,
        '到 Deployments → 最新一筆右邊的「⋯」→ Redeploy，完成後重新整理這一頁',
      ] : STEPS).map((s) => `<li>${s}</li>`).join('');
      $('#faceKeyRow').classList.toggle('hidden', env);
      $('#faceKeyNote').textContent = server ? '伺服器版的金鑰只放在環境變數，網頁上不能貼。'
        : env ? '雲端版的金鑰只放在 Vercel 的環境變數，網頁上不能貼。'
          : '金鑰只會存在這台電腦的 .env 檔案裡，不會上傳到別的地方。';
    }
    $('#faceSandbox').classList.toggle('hidden', !a.sandbox);
    const change = a.key_set && !env && state.canAdmin ? ' <button class="link" type="button" data-act="key">換金鑰</button>' : '';
    $('#faceNote').innerHTML = (a.key_set
      ? '免費版每月 10 分鐘，可以用公開臉孔；自己的照片做的臉孔要付費方案。一定要戴耳機。' : '') + change;

    const box = $('#faceCustomers');
    box.classList.toggle('hidden', !a.key_set);
    if (!a.key_set) return;
    box.innerHTML = t.customers.map((c) => {
      const f = c.face;
      const label = a.sandbox ? 'Wayne（測試模式）' : f?.name || '還沒挑';
      const thumb = !a.sandbox && f?.preview_url ? `<img src="${esc(f.preview_url)}" alt="" loading="lazy">` : '';
      return `<div class="voice-card" data-avatar="${esc(c.avatar)}">
        <div class="vc-head">
          <div class="vc-avatar">${avatarSVG(c.avatar)}</div>
          <div class="vc-who"><b>${esc(c.name)}</b><span>${groupMeta(c, '同一張臉')}</span></div>
          <div class="vc-current face-current">${thumb}<div><span>真人臉孔</span><b class="${f || a.sandbox ? '' : 'warn-text'}">${esc(label)}</b></div></div>
          <button class="pill ghost" type="button" data-act="pick">更換${icon('chevronDown')}</button>
        </div>
        <div class="vc-picker hidden"></div>
      </div>`;
    }).join('');
    hideBroken(box);
    $$('.voice-card', box).forEach((card) => {
      const c = t.customers.find((x) => x.avatar === card.dataset.avatar);
      card.querySelector('[data-act="pick"]').addEventListener('click', () => picker(card, c, a));
    });
  }

  // 這台伺服器有自架真人時才出現：自架／HeyGen 二選一
  function renderProvider(a) {
    $('#faceProviderRow').classList.toggle('hidden', !a.providers);
    if (!a.providers) return;
    $('#faceProvider').innerHTML = a.providers.map((p) => {
      const on = p.id === a.provider;
      return `<button type="button" data-p="${esc(p.id)}" class="${on ? 'on' : ''}" aria-pressed="${on}"${state.canAdmin ? '' : ' disabled'}>${esc(p.label)}</button>`;
    }).join('');
  }

  // 自架：不用金鑰、不用挑臉孔；臉孔是引擎裡做好的，沒有的客戶這通用語音
  function renderSelfhost(t, a) {
    $('#faceKeyBox').classList.add('hidden');
    $('#faceSandbox').classList.add('hidden');
    $('#faceNote').textContent = '同一時間只能有一通真人通話。一定要戴耳機。';
    const have = new Set(a.selfhost_faces || []);
    const box = $('#faceCustomers');
    box.classList.remove('hidden');
    box.innerHTML = t.customers.map((c) => {
      const ok = have.has(c.avatar);
      return `<div class="voice-card" data-avatar="${esc(c.avatar)}">
        <div class="vc-head">
          <div class="vc-avatar">${avatarSVG(c.avatar)}</div>
          <div class="vc-who"><b>${esc(c.name)}</b><span>${groupMeta(c, '同一張臉')}</span></div>
          <div class="vc-current face-current"><div><span>真人臉孔</span><b class="${ok ? '' : 'muted'}">${ok ? '自架臉孔' : '還沒有，用語音'}</b></div></div>
        </div>
      </div>`;
    }).join('');
  }

  function tile(v, c) {
    const on = c.face?.id === v.id;
    const img = v.preview_url ? `<img src="${esc(v.preview_url)}" alt="" loading="lazy">` : '<i></i>';
    return `<button class="face-tile${on ? ' current' : ''}" type="button" data-id="${esc(v.id)}" title="${esc(v.name)}" aria-pressed="${on}">${img}<span>${esc(v.name)}</span></button>`;
  }

  async function picker(card, c, a) {
    const box = card.querySelector('.vc-picker');
    if (!box.classList.contains('hidden')) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.innerHTML = '<div class="vc-loading">載入臉孔清單中…</div>';
    try {
      if (!list) list = (await api('/api/avatar/list')).avatars || [];
    } catch (err) {
      box.innerHTML = `<div class="vc-error">${esc(err.message)}</div>`;
      return;
    }
    const mine = list.filter((v) => v.custom);
    const pub = list.filter((v) => !v.custom);
    const tabs = [['mine', '我的臉孔', mine], ['public', '公開臉孔', pub]];
    const first = mine.length ? 'mine' : 'public';
    const hint = a.sandbox ? '<p class="vc-hint">現在是測試模式，通話一律用 Wayne；這裡挑的臉孔關掉測試模式後才會用。</p>' : '';
    box.innerHTML = hint + `<div class="vc-tabs">${tabs.map(([k, label, arr]) =>
      `<button type="button" class="${k === first ? 'on' : ''}" data-tab="${k}">${esc(label)} <span>${arr.length}</span></button>`).join('')}</div>`
      + tabs.map(([k, , arr]) => `<div class="face-grid${k === first ? '' : ' hidden'}" data-list="${k}">${arr.length
        ? arr.map((v) => tile(v, c)).join('')
        : `<div class="vc-empty">${k === 'mine' ? '還沒有自己的臉孔：要在 LiveAvatar 網站用照片建立（付費方案）。' : '沒有公開臉孔。'}</div>`}</div>`).join('');
    hideBroken(box);
    $$('.vc-tabs button', box).forEach((b) => b.addEventListener('click', () => {
      $$('.vc-tabs button', box).forEach((x) => x.classList.toggle('on', x === b));
      $$('.face-grid', box).forEach((l) => l.classList.toggle('hidden', l.dataset.list !== b.dataset.tab));
    }));
    $$('.face-tile', box).forEach((b) => b.addEventListener('click', async () => {
      const v = list.find((x) => x.id === b.dataset.id);
      if (!v || c.face?.id === v.id) return;
      b.disabled = true;
      try {
        state.tts = await api('/api/avatar/assign', { avatar: c.avatar, avatar_id: v.id, name: v.name, preview_url: v.preview_url });
        toast(`已幫${esc(c.name)}換成「${esc(v.name)}」`, 'info', 2500);
        renderVoices();
      } catch (err) {
        b.disabled = false;
        toast(esc(err.message), 'error', 7000, '換臉孔失敗');
      }
    }));
  }

  $('#faceSwitch').addEventListener('change', async (e) => {
    const sw = e.target;
    const on = sw.checked;
    sw.disabled = true;
    try {
      await api('/api/avatar/config', { enabled: on });
      toast(on ? '已開啟真人模式，下一通即時通話開始' : '已關閉真人模式', 'info', 2500);
    } catch (err) {
      sw.checked = !on;
      toast(esc(err.message), 'error', 6000, '切換失敗');
    }
    renderVoices();
    refreshStatus(); // 下一通電話要不要用真人模式，看的是狀態
  });

  $('#faceProvider').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-p]');
    if (!b || b.disabled || b.classList.contains('on')) return;
    $$('#faceProvider button').forEach((x) => { x.disabled = true; });
    try {
      state.tts = await api('/api/avatar/config', { provider: b.dataset.p });
      toast(`真人改用${esc(b.textContent)}，下一通即時通話開始`, 'info', 2500);
    } catch (err) {
      toast(esc(err.message), 'error', 6000, '切換失敗');
    }
    renderVoices();
    refreshStatus(); // 下一通電話要不要用真人模式，看的是狀態
  });

  $('#faceNote').addEventListener('click', (e) => {
    if (!e.target.closest('[data-act="key"]')) return;
    keyOpen = !keyOpen;
    renderVoices();
  });

  $('#btnFaceKey').addEventListener('click', async () => {
    const key = $('#faceKeyInput').value.trim();
    if (!key) { $('#faceKeyInput').focus(); return; }
    try {
      await api('/api/avatar/key', { key });
      $('#faceKeyInput').value = '';
      list = null;
      keyOpen = false;
      toast('金鑰已儲存', 'info', 2500);
    } catch (err) {
      toast(esc(err.message), 'error', 8000, '儲存失敗');
    }
    renderVoices();
    refreshStatus();
  });

  return { render };
})();

// ------------------------------------------------------------------ 我的背景（業務自己的姓名、職稱、公司規定）

const Rep = (() => {
  let data = null;
  let role = 'wealth';
  let dirty = false;
  const f = (id) => $(`#${id}`);

  function setRole(r) {
    role = r;
    $$('#repRole button').forEach((b) => b.classList.toggle('on', b.dataset.role === r));
    f('repCustomTitle').classList.toggle('hidden', r !== 'custom');
  }

  function setDirty(v) {
    dirty = v;
    f('btnRepSave').disabled = !v;
  }

  function count() {
    f('repKnowledgeCount').textContent = `${f('repKnowledge').value.length} / ${data?.limits?.knowledge ?? 2000}`;
  }

  // 客戶常用的叫法，點一下就填進去
  function renderSuggest() {
    const s = f('repSurname').value.trim() || data?.profile?.surname || '';
    const g = f('repGiven').value.trim();
    const opts = s ? [`小${s}`, `${s}先生`, `${s}小姐`, `${s}經理`, g] : [g];
    $('#repSuggest').innerHTML = [...new Set(opts.filter(Boolean))]
      .map((o) => `<button class="pill sm ghost" type="button">${esc(o)}</button>`).join('');
    // 沒填就用「小＋姓」，換姓時預設叫法跟著變
    f('repAddress').placeholder = s ? `小${s}（沒填就這樣叫你）` : '';
  }

  function fill(d) {
    data = d;
    const p = d.profile || {};
    const eff = d.effective || {};
    f('repSurname').value = p.surname || '';
    f('repGiven').value = p.given_name || '';
    // 「小＋姓」就是預設叫法：欄位留空，之後換姓才會跟著變
    f('repAddress').value = p.address && p.address !== `小${p.surname}` ? p.address : '';
    f('repCustomTitle').value = p.custom_title || '';
    f('repCompany').value = p.company || '';
    f('repCompany').placeholder = '證券公司';
    f('repBranch').value = p.branch || '';
    f('repYears').value = p.years ?? '';
    f('repProducts').value = (p.products || []).join('\n');
    f('repKnowledge').value = p.knowledge || '';
    setRole(p.role || 'wealth');
    $('#repBadge').textContent = d.saved ? `${eff.title} · ${eff.address}` : '尚未設定，使用預設';
    $('#repPreview').innerHTML = (d.scenarios || []).map((s) =>
      `<div class="rep-line"><b>${esc(s.customer.name)}</b><span>${esc(s.opening_line)}</span></div>`).join('');
    renderSuggest();
    count();
    setDirty(false);
  }

  // 存好後首頁卡片、開場白預覽馬上換成新名字
  function applied(d) {
    state.scenarios = d.scenarios || state.scenarios;
    state.rep = d.effective || null;
    renderHome();
    renderRecent();
    fill(d);
  }

  function collect() {
    const y = f('repYears').value.trim();
    return {
      surname: f('repSurname').value.trim(),
      given_name: f('repGiven').value.trim(),
      address: f('repAddress').value.trim(),
      role,
      custom_title: f('repCustomTitle').value.trim(),
      company: f('repCompany').value.trim(),
      branch: f('repBranch').value.trim(),
      years: y === '' ? null : /^\d+$/.test(y) ? Number(y) : y, // 不是整數就原樣送，讓伺服器回清楚的錯誤
      products: f('repProducts').value.split('\n').map((x) => x.trim()).filter(Boolean),
      knowledge: f('repKnowledge').value,
    };
  }

  async function render() {
    try {
      fill(await api('/api/profile'));
    } catch (err) {
      toast(esc(err.message), 'error', 6000, '讀不到背景設定');
    }
  }

  async function save() {
    f('btnRepSave').disabled = true;
    try {
      applied(await api('/api/profile', { profile: collect() }));
      toast('已儲存，下一通電話開始生效', 'info', 2500);
    } catch (err) {
      setDirty(true);
      toast(esc(err.message), 'error', 6000, '儲存失敗');
    }
  }

  async function reset() {
    if (!window.confirm('要恢復成預設的業務設定嗎？')) return;
    try {
      applied(await api('/api/profile', { reset: true }));
      toast('已恢復預設', 'info', 2500);
    } catch (err) {
      toast(esc(err.message), 'error', 6000, '儲存失敗');
    }
  }

  $('#view-rep').addEventListener('input', (e) => {
    if (e.target.id === 'repKnowledge') count();
    if (e.target.id === 'repSurname' || e.target.id === 'repGiven') renderSuggest();
    setDirty(true);
  });
  $('#repSuggest').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    f('repAddress').value = b.textContent;
    setDirty(true);
  });
  $('#repRole').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    setRole(b.dataset.role);
    setDirty(true);
    if (role === 'custom') f('repCustomTitle').focus();
  });
  f('btnRepSave').addEventListener('click', save);
  f('btnRepReset').addEventListener('click', reset);

  return { render, get dirty() { return dirty; } };
})();

// ------------------------------------------------------------------ 情境設定（新增、修改、複製、刪除、AI 草稿）

const ScenarioAdmin = (() => {
  let meta = { scenarios: [], avatars: [], placeholders: [] };
  // 編輯中的情境只放在這裡，不放進 state：練習流程拿不到隱藏設定
  let draft = null;
  let editingId = '';
  let copyFrom = '';
  let dirty = false;
  let hiddenLen = {}; // 已存的隱藏設定有幾個字；內容本身不會傳到瀏覽器
  let rowMap = { checklist: [], demo_lines: [] }; // 送出時略過空白列，錯誤的第幾項要對回畫面上的第幾列
  let lastDemo = null; // 最後點過的示範句，代稱按鈕插到這一句
  let gen = 0;
  let saving = false;

  const SOURCE_TAG = { builtin: '內建', modified: '內建·已修改', custom: '自訂' };
  const AVATARS = [{ id: 'chen', gender: 'male' }, { id: 'lin', gender: 'female' }, { id: 'wang', gender: 'female' }];
  const AV_DESC = { chen: '戴眼鏡的中年男性', lin: '年長女性', wang: '年輕女性' };
  const DIFF = [[1, '簡單'], [2, '中等'], [3, '困難']];
  const DIRECTION = [['incoming', '客戶來電'], ['outgoing', '由你撥出']];
  const RUBRIC_OPTS = [['general', '通用'], ['fund', '基金'], ['bond', '海外債'], ['fcn', 'FCN']]; // 「通用」原本叫「一般」，和「一般模式」撞名
  const RUBRIC_LOCK = '跟著商品範本的商品類型，這裡不用選';
  const RUBRIC_INFO = '評分表有四個版本：基金版看配息、費用和同類基金的比較；海外債版看票息、到期日、信用評等和贖回條款；FCN 版是 FCN 自己的一整套（KO／KI、最差標的、到期接股票、投資人資格），踩到重大紅線直接不通過；通用版不預設商品類型，給其他商品用。'
    + '有選商品範本時跟著範本的商品類型，這裡不能改。沒選範本時會照「商品」那一格的字自動選，用 AI 寫情境也會自動選；選得不對可以自己改。';
  let rubricTouched = false; // 這次編輯有沒有人自己按過評分標準：按過就不再自動換
  const HIDDEN = [
    ['persona', '客戶人設', 1500, 5, '用「你是……」開頭：身分、家庭、投資經歷、個性和說話方式'],
    ['hidden_info', '隱藏資訊', 1000, 4, '沒被問到就不會說的關鍵事實，例如資金用途、投資期限、預備金'],
    ['reveal_rules', '問到才說（業務問…→ 回答…）', 1500, 4, '一行一條，例如：業務問這筆錢什麼時候要用 → 回答：兩年後孩子出國念書'],
    ['behavior', '反應方式', 1500, 4, '業務做錯時怎麼反應，做對時怎麼慢慢放心'],
    ['coach_notes', '教練重點', 1000, 4, '好的應對步驟和常見錯誤，給 AI 教練評分用'],
    ['product_facts', '商品資料（可不填）', 3000, 4, '教練和評分當正確答案用，例如票面利率、到期日、費用、交易規則'],
  ];
  const TOKENS = ['業務稱呼', '職稱簡稱', '公司'];
  const BRACE = /\{([^{}\n]{1,20})\}/g;
  const MAKER_KEY = 'aicoach.maker'; // 這台電腦上次填的製作人，下次新增情境先帶入

  const phKey = (k) => String(k || '').replace(/[{}]/g, '');
  const phValue = (k) => meta.placeholders?.find((p) => phKey(p.key) === k)?.value ?? '';
  const avatars = () => (meta.avatars?.length ? meta.avatars : AVATARS);
  const genderOf = (id) => avatars().find((a) => a.id === id)?.gender || 'male';
  const form = () => $('#editorForm');

  async function loadMeta() {
    meta = { scenarios: [], avatars: [], placeholders: [], ...(await api('/api/editor/list', {})) };
  }

  // ---- 兩個分頁：商品範本（這檔商品該怎麼講，公司會審核）／對練情境（這次面對的客戶）。記住上次停在哪一頁，從編輯頁回來才不會跳掉

  const TAB_KEY = 'aicoach.scnTab';
  let tab = 'templates';
  try { if (localStorage.getItem(TAB_KEY) === 'scenarios') tab = 'scenarios'; } catch { /* 讀不到就用預設 */ }

  function setTab(name, focus = false) {
    tab = name === 'scenarios' ? 'scenarios' : 'templates';
    try { localStorage.setItem(TAB_KEY, tab); } catch { /* 存不了就算了 */ }
    $$('#scnTabs [data-tab]').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    $$('#view-scenarios [data-pane]').forEach((el) => { el.hidden = el.dataset.pane !== tab; });
  }

  // ---- 商品範本清單

  let templates = [];
  const TYPE_TAG = { fcn: 'FCN', bond: '海外債', fund: '共同基金', custom: '其他商品' };
  const dayOf = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('zh-TW'); };

  async function renderTemplates() {
    const box = $('#tplAdminList');
    try {
      templates = (await api('/api/template/list', {})).templates || [];
    } catch (err) {
      box.innerHTML = `<p class="notice">讀不到商品範本：${esc(err.message)}</p>`;
      return;
    }
    $('#tplCount').textContent = templates.length || '';
    if (!templates.length) {
      box.innerHTML = '<div class="empty"><b>還沒有商品範本</b>按右上角「新增範本」，上傳商品 DM 或說明書，AI 會先幫你填好。</div>';
      return;
    }
    // 序號：伺服器照建立的先後給（先做的在上面），由上到下 1、2、3…；修改不會換位置，新增的接在最後
    box.innerHTML = templates.map((t, i) => {
      const ok = t.review?.status === 'approved';
      const sub = [t.issuer, t.code, t.risk].filter(Boolean).join(' · ');
      return `<div class="list-row" role="button" tabindex="0" data-id="${esc(t.id)}">
        <span class="list-no" aria-label="序號 ${i + 1}">${i + 1}</span>
        <div class="list-main"><b>${esc(t.name)}</b><span>${esc(sub)}</span></div>
        <span class="tag">${esc(TYPE_TAG[t.type] || '')}</span>
        <span class="tag ${ok ? 'green' : 'amber'}"${ok ? ` title="${esc(`${t.review.by}　${dayOf(t.review.at)}`)}"` : ''}>${ok ? '已審核' : '未審核'}</span>
        <div class="row-acts"><button class="pill sm ghost" type="button" data-act="delete">刪除</button></div>
      </div>`;
    }).join('');
    $$('.list-row', box).forEach((row) => {
      const t = templates.find((x) => x.id === row.dataset.id);
      const openRow = () => Arena.openTemplate(t.id);
      row.addEventListener('click', openRow);
      row.addEventListener('keydown', (e) => {
        if (e.target !== row || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        openRow();
      });
      $('[data-act="delete"]', row).addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!window.confirm(`要刪除商品範本「${t.name}」嗎？`)) return;
        try {
          await api('/api/template/delete', { id: t.id });
          toast('已刪除', 'info', 2500);
          renderTemplates();
        } catch (err) {
          toast(esc(err.message), 'error', 6000, '刪除失敗');
        }
      });
    });
  }

  // ---- 情境清單

  async function renderList() {
    setTab(tab);
    await renderTemplates(); // 先有範本清單，情境那一頁才標得出每個情境用的是哪一份
    await renderScenarios();
  }

  async function renderScenarios() {
    const box = $('#scnAdminList');
    try {
      await loadMeta();
    } catch (err) {
      box.innerHTML = `<p class="notice">讀不到情境：${esc(err.message)}</p>`;
      return;
    }
    $('#scnCount').textContent = meta.scenarios.length || '';
    if (!meta.scenarios.length) {
      box.innerHTML = templates.length
        ? '<div class="empty"><b>還沒有對練情境</b>按右上角「新增情境」：選一份商品範本、描述客戶，AI 會把情境填好。</div>'
        : '<div class="empty"><b>還沒有對練情境</b>先到「商品範本」那一頁新增一份範本，再回來新增情境，AI 才知道要賣什麼。</div>';
      return;
    }
    box.innerHTML = meta.scenarios.map((s, i) => {
      // playbook：用三步驟做的情境（有劇本）。點開看劇本、可以匯出成情境檔；想直接改每個欄位就按「進階編輯」
      const acts = ['<button class="pill sm ghost" type="button" data-act="word">下載 Word</button>'];
      if (s.playbook) acts.push('<button class="pill sm ghost" type="button" data-act="export">匯出</button>', '<button class="pill sm ghost" type="button" data-act="advanced">進階編輯</button>');
      acts.push('<button class="pill sm ghost" type="button" data-act="copy">複製</button>');
      if (s.source === 'custom') acts.push('<button class="pill sm ghost" type="button" data-act="delete">刪除</button>');
      if (s.source === 'modified') acts.push('<button class="pill sm ghost" type="button" data-act="restore">還原預設</button>');
      // 這個情境要賣的東西選的是哪一份商品範本（沒選就不標）
      const tpl = s.template_id ? templates.find((t) => t.id === s.template_id) : null;
      const tplTag = !s.template_id ? '' : !tpl ? '<span class="tag red">範本已刪除</span>' : tpl.review?.status === 'approved' ? '' : '<span class="tag amber">範本未審核</span>';
      // 誰做的、最後哪一天存的，自己一行（範本名稱很長時才不會擠在一起）。
      // 這個功能上線前就有的情境沒有製作人，標「未填」：有人打開來存的時候會被要求補上
      const by = [`製作人：${s.maker || '未填'}`, s.updated && dayOf(s.updated) ? `${dayOf(s.updated)} 修改` : ''].filter(Boolean).join(' · ');
      return `<div class="list-row" role="button" tabindex="0" data-id="${esc(s.id)}">
        <span class="list-no" aria-label="序號 ${i + 1}">${i + 1}</span>
        <div class="av">${avatarSVG(s.avatar)}</div>
        <div class="list-main"><b>${esc(s.name)} · ${esc(s.title)}</b><span class="list-by">${esc(by)}</span>${tpl ? `<span>商品範本：${esc(tpl.name)}</span>` : ''}</div>
        ${tplTag}${s.playbook || s.script ? '<span class="tag green">有劇本</span>' : ''}<span class="tag">${esc(SOURCE_TAG[s.source] || '')}</span>
        <div class="row-acts">${acts.join('')}</div>
      </div>`;
    }).join('');
    $$('.list-row', box).forEach((row) => {
      const s = meta.scenarios.find((x) => x.id === row.dataset.id);
      const openRow = () => (s.playbook ? Arena.open(s.id) : open(s.id));
      row.addEventListener('click', openRow);
      row.addEventListener('keydown', (e) => {
        if (e.target !== row || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        openRow();
      });
      $$('[data-act]', row).forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = b.dataset.act;
        if (act === 'word') Arena.downloadDoc(s.id);
        else if (act === 'export') Arena.exportFile(s.id);
        else if (act === 'advanced') open(s.id);
        else if (act === 'copy') open(s.id, { copy: true });
        else remove(s, act === 'restore');
      }));
    });
  }

  async function remove(s, restore) {
    const ask = restore ? '要還原成原本的內容嗎？' : `要刪除「${s.name} · ${s.title}」嗎？`;
    if (!window.confirm(ask)) return;
    try {
      const d = await api('/api/editor/delete', { id: s.id });
      toast(d.restored ? '已還原成原本的內容' : '已刪除', 'info', 2500);
      await reloadScenarios().catch(() => {});
      renderList();
    } catch (err) {
      toast(esc(err.message), 'error', 6000, restore ? '還原失敗' : '刪除失敗');
    }
  }

  // ---- 編輯表單

  function blankScenario() {
    return {
      title: '', product: '', difficulty_level: 2, duration_min: 8, call_direction: 'incoming', initial_trust: 45,
      customer: { name: '', age: 45, job: '', avatar: 'chen', summary: '' },
      learner_task: '', opening_line: '', first_tip: '',
      checklist: [{ id: '', label: '先同理客戶情緒', hint: '' }, { id: '', label: '約定具體下一步', hint: '例如約時間、寄資料' }],
      demo_lines: [],
    };
  }

  async function open(id, { copy = false } = {}) {
    const myGen = ++gen;
    let sc;
    let lens = {};
    try {
      if (!meta.avatars?.length || !meta.placeholders?.length) await loadMeta();
      if (id) {
        sc = (await api('/api/editor/get', { id })).scenario;
        lens = sc.hidden || {};
      } else {
        sc = blankScenario();
      }
    } catch (err) {
      toast(esc(err.message), 'error', 6000, '打不開這個情境');
      return;
    }
    try { templates = (await api('/api/template/list', {})).templates || []; } catch { /* 讀不到範本：照舊可以不選範本自己寫 */ }
    if (myGen !== gen) return;
    delete sc.hidden;
    delete sc.source;
    delete sc.template; // 首頁用的標籤，不是情境的內容
    if (copy) sc.title = `${String(sc.title || '').slice(0, 26)}（複本）`;
    // 製作人：新增和複製先帶入這台電腦上次填的名字（複本是複製的人做的，不是原本那位）；修改就顯示原本存的
    if (!id || copy) {
      sc.maker = '';
      try { sc.maker = localStorage.getItem(MAKER_KEY) || ''; } catch { /* 讀不到就空白 */ }
      delete sc.updated;
    }
    draft = sc;
    hiddenLen = lens;
    editingId = id && !copy ? id : '';
    copyFrom = id && copy ? id : '';
    dirty = false;
    rubricTouched = false;
    $('#aiDesc').value = '';
    fillTemplateSelect(sc.template_id || '');
    setLevel(sc.difficulty_level || 2);
    hideIdeas();
    // 三種常見的客戶類型（原本三步驟的人設卡）：點一下把描述帶進去，可以再改
    $('#aiQuick').innerHTML = `<span class="muted">常見類型：</span>${Arena.PERSONAS.map((p, i) => `<button class="pill sm ghost" type="button" data-i="${i}">${esc(p.title)}</button>`).join('')}`;
    $('#editorTitle').textContent = editingId ? '修改情境' : copyFrom ? '複製情境' : '新增情境';
    renderForm(sc, { openHidden: !id });
    show('editor');
    setNav('scenarios');
  }

  const attrs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`)).join('');

  function text(k, label, v, max, { wide = false, ph = '', lock = '' } = {}) { // lock：這一格不能改的原因（滑鼠移上去會看到）
    return `<label class="field${wide ? ' wide' : ''}"><span>${esc(label)}</span><input${attrs({ type: 'text', 'data-k': k, maxlength: max, value: v ?? '', placeholder: ph, autocomplete: 'off', readonly: !!lock, title: lock || undefined })}></label>`;
  }

  function area(k, label, v, max, rows, { ph = '', chips = false } = {}) {
    return `<label class="field wide"><span>${esc(label)}</span><textarea${attrs({ 'data-k': k, maxlength: max, rows, placeholder: ph })}>${esc(v ?? '')}</textarea></label>${chips ? chipRow(k) : ''}`;
  }

  function num(k, label, v, min, max) {
    return `<label class="field"><span>${esc(label)}</span><input${attrs({ type: 'number', 'data-k': k, 'data-num': true, min, max, step: 1, inputmode: 'numeric', value: v ?? '' })}></label>`;
  }

  function seg(k, label, v, opts, isNum) {
    return `<div class="field"><span>${esc(label)}</span><div class="seg" role="group"${attrs({ 'aria-label': label, 'data-k': k, 'data-num': !!isNum })}>${opts.map(([val, name]) =>
      `<button type="button" data-v="${esc(val)}" class="${String(val) === String(v) ? 'on' : ''}">${esc(name)}</button>`).join('')}</div></div>`;
  }

  // 用哪一版評分表：不用人選。有選商品範本就跟著範本（鎖住）；沒選就照「商品」那一格的字自動選，選得不對可以自己改
  function rubricField(v, lock) {
    return `<div class="field"><span>評分標準<button class="info-btn" type="button" aria-expanded="false" aria-controls="rubricInfo" aria-label="說明：評分標準">${icon('info')}</button></span>
      <div class="seg" role="group" aria-label="評分標準" data-k="rubric_type"${lock ? ` title="${esc(RUBRIC_LOCK)}"` : ''}>${RUBRIC_OPTS.map(([val, name]) =>
    `<button type="button" data-v="${val}" class="${val === v ? 'on' : ''}"${lock ? ' disabled' : ''}>${name}</button>`).join('')}</div>
      <p class="info-pop" id="rubricInfo" hidden>${esc(RUBRIC_INFO)}</p></div>`;
  }

  function setRubric(v, lock) {
    const seg = form().querySelector('[data-k="rubric_type"]');
    if (!seg) return;
    seg.title = lock ? RUBRIC_LOCK : '';
    $$('button', seg).forEach((x) => {
      x.classList.toggle('on', x.dataset.v === v);
      x.disabled = !!lock;
    });
  }

  // 代稱小按鈕：插到游標位置，通話時伺服器會換成真的名字
  function chipRow(target) {
    const hint = TOKENS.map((t) => `「${phValue(t)}」`).filter((x) => x !== '「」').join('');
    return `<div class="ph-chips wide" data-for="${esc(target)}">${TOKENS.map((t) =>
      `<button class="pill sm ghost" type="button" data-tok="{${esc(t)}}" title="${esc(`通話時會換成「${phValue(t)}」`)}">{${esc(t)}}</button>`).join('')}${hint ? `<span>通話時會換成${esc(hint)}</span>` : ''}</div>`;
  }

  function avatarPick(v) {
    return `<div class="field wide"><span>頭像</span><div class="av-pick" data-k="customer.avatar">${avatars().map((a) =>
      `<button type="button" data-v="${esc(a.id)}" class="${a.id === v ? 'on' : ''}" title="${esc(AV_DESC[a.id] || (a.gender === 'female' ? '女性' : '男性'))}" aria-label="${esc(`頭像：${AV_DESC[a.id] || (a.gender === 'female' ? '女性' : '男性')}`)}">${avatarSVG(a.id)}</button>`).join('')}
      <span class="muted" id="avGender">${genderOf(v) === 'female' ? '女' : '男'}</span></div>
      <span class="muted">頭像決定性別和聲音；同一個頭像的客戶共用同一個聲音。</span></div>`;
  }

  // ---- 要賣什麼：選一份商品範本。選了之後，對練時的商品資料和教練的標準都用範本的內容
  const RUBRIC_OF = { fcn: 'fcn', bond: 'bond', fund: 'fund', custom: 'general' };
  const PRODUCT_LOCK = '商品名稱跟著商品範本，要改請到商品範本那一頁改';
  const pickedTemplate = () => templates.find((t) => t.id === $('#edTemplate').value) || null;

  function fillTemplateSelect(current) {
    const opts = [['', '不選（商品資料自己寫）']].concat(templates.map((t) => [t.id, t.name + (t.review?.status === 'approved' ? '' : '（未審核）')]));
    if (current && !templates.some((t) => t.id === current)) opts.push([current, '（原本選的範本已經被刪除）']);
    $('#edTemplate').innerHTML = opts.map(([v, label]) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(label)}</option>`).join('');
    templateNote();
  }

  function templateNote() {
    const id = $('#edTemplate').value;
    const t = pickedTemplate();
    $('#edTemplateNote').textContent = !id ? (templates.length ? '' : '還沒有商品範本。先到「商品範本」那一頁新增一份，AI 才知道要賣什麼。')
      : !t ? '原本選的範本已經被刪除，對練時會用這個情境自己存的商品資料。'
        : t.review?.status === 'approved' ? '對練時，商品資料和教練的標準會用這份範本的內容。'
          : '對練時，商品資料和教練的標準會用這份範本的內容。這份範本還沒審核，首頁會標「範本未審核」。';
    $('#btnAiIdeas').disabled = !t;
  }

  const setLevel = (n) => $$('#aiLevel button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === Number(n)));
  const pickedLevel = () => Number($('#aiLevel button.on')?.dataset.v) || 2;

  let ideas = [];
  function hideIdeas() {
    ideas = [];
    $('#aiIdeas').hidden = true;
    $('#aiIdeas').innerHTML = '';
  }

  // ---- 超業範本對話：給人看的示範（下載 Word 會放進去）。AI 依商品範本和這位客戶寫，一句一句可以改
  const STAGES = ['同理破冰', '需求探詢', '白話說明', '痛點迎擊', '促成下一步'];
  const SCRIPT_MAX = 40;

  function scriptRow(r) {
    return `<div class="edit-item script-item">
      <select class="sc-who" aria-label="這一句是誰說的"><option value="A"${r.w === 'A' ? ' selected' : ''}>業務</option><option value="C"${r.w === 'A' ? '' : ' selected'}>客戶</option></select>
      <select class="sc-stage" aria-label="階段"><option value="">階段</option>${STAGES.map((s) => `<option${r.s === s ? ' selected' : ''}>${s}</option>`).join('')}</select>
      <textarea class="sc-text" rows="2" maxlength="400" placeholder="這一句說什麼" aria-label="對話內容">${esc(r.t || '')}</textarea>
      <div class="sc-move">
        <button class="icon-btn" type="button" data-move="up" title="往上移一句" aria-label="往上移一句">${icon('arrowUp')}</button>
        <button class="icon-btn" type="button" data-move="down" title="往下移一句" aria-label="往下移一句">${icon('arrowDown')}</button>
      </div>
      <button class="icon-btn" type="button" data-del title="刪除這一句" aria-label="刪除這一句">${icon('x')}</button>
    </div>`;
  }

  // 範本對話往上、往下移一句。搬的是隔壁那一句，正在操作的這一列不動：按鈕的焦點、打到一半的字都還在。
  // 搬完把畫面捲回來，讓這一列留在滑鼠底下，連按幾下就能一路移上去（不然第二下會按到換下來的那一句）
  function moveRow(row, dir) {
    const other = dir < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (!other) return;
    const top = row.getBoundingClientRect().top;
    if (dir < 0) row.after(other);
    else row.before(other);
    const shift = row.getBoundingClientRect().top - top;
    let box = row.parentElement;
    while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
    (box || window).scrollBy(0, shift);
    row.classList.remove('moved');
    void row.offsetWidth; // 連按時讓提示的底色重新閃一次
    row.classList.add('moved');
    dirty = true;
  }

  const collectScript = () => $$('[data-list="script"] .script-item', form())
    .map((row) => ({ s: $('.sc-stage', row).value, w: $('.sc-who', row).value, t: $('.sc-text', row).value.trim() })).filter((r) => r.t);

  function checkRow(c, i) {
    return `<div class="edit-item" data-id="${esc(c.id || '')}">
      <input class="ed-label"${attrs({ type: 'text', 'data-k': `checklist.${i}.label`, maxlength: 20, value: c.label || '', placeholder: '要問到或做到的事', 'aria-label': '檢核項目' })}>
      <input class="ed-hint"${attrs({ type: 'text', 'data-k': `checklist.${i}.hint`, maxlength: 60, value: c.hint || '', placeholder: '提示（可不填）', 'aria-label': '提示' })}>
      <button class="icon-btn" type="button" data-del aria-label="刪除這項">${icon('x')}</button>
    </div>`;
  }

  function demoRow(line, i) {
    return `<div class="edit-item demo">
      <span class="d${checkCompliance(line || '').length ? ' bad' : ''}"></span>
      <input${attrs({ type: 'text', 'data-k': `demo_lines.${i}`, maxlength: 80, value: line || '', placeholder: '業務可以直接說的一句話', 'aria-label': '示範句' })}>
      <button class="icon-btn" type="button" data-del aria-label="刪除這句">${icon('x')}</button>
    </div>`;
  }

  function renderForm(sc, { openHidden = false } = {}) {
    const c = sc.customer || {};
    const so = sc.server_only || {};
    const hidden = HIDDEN.map(([k, label, max, rows, example]) => {
      const n = hiddenLen[k] || 0;
      const ph = k === 'product_facts' && sc.template_id ? '有選商品範本：對練時用範本的商品資料，這裡不用填。'
        : n && !so[k] ? `已設定 ${n} 字（學員看不到，這裡也不顯示）。要修改請整段重寫；留空就保留原本內容。` : example;
      return area(`server_only.${k}`, label, so[k] || '', max, rows, { ph, chips: k === 'persona' });
    }).join('');
    const trust = Number.isFinite(Number(sc.initial_trust)) ? Number(sc.initial_trust) : 45;
    const linked = pickedTemplate(); // 有選商品範本：商品名稱用範本的，這裡不能改
    form().innerHTML = `
      <h2 class="sec-title">客戶資料</h2>
      <div class="form-grid">
        ${text('customer.name', '稱呼', c.name, 12, { ph: '例如：陳先生' })}
        ${num('customer.age', '年齡', c.age, 18, 95)}
        ${text('customer.job', '職業', c.job, 30, { wide: true, ph: '例如：科技業工程師' })}
        ${avatarPick(c.avatar || 'chen')}
        ${area('customer.summary', '背景（學員看得到）', c.summary, 200, 2, { ph: '只寫表面狀況，不要寫隱藏資訊' })}
      </div>

      <h2 class="sec-title">情境</h2>
      <div class="form-grid">
        ${text('title', '標題', sc.title, 30, { wide: true, ph: '例如：市場大跌，客戶想停扣贖回' })}
        ${text('product', '商品', linked ? linked.name : sc.product, 60, { wide: true, ph: '例如：股票型基金定期定額', lock: linked ? PRODUCT_LOCK : '' })}
        ${rubricField(linked ? RUBRIC_OF[linked.type] || 'general' : sc.rubric_type || 'general', !!linked)}
        ${num('duration_min', '建議時間（分鐘）', sc.duration_min, 3, 30)}
        ${seg('difficulty_level', '難度', sc.difficulty_level || 2, DIFF, true)}
        ${seg('call_direction', '通話方向', sc.call_direction || 'incoming', DIRECTION, false)}
        <div class="field wide"><span>一開始的信任度</span><div class="range-row">
          <input type="range" min="0" max="100" step="1" value="${trust}" data-sync="initial_trust" aria-label="一開始的信任度">
          <input${attrs({ type: 'number', 'data-k': 'initial_trust', 'data-num': true, min: 0, max: 100, step: 1, value: trust, 'aria-label': '一開始的信任度數字' })}>
        </div></div>
        ${area('opening_line', '客戶第一句話', sc.opening_line, 150, 2, { ph: '電話接通後客戶說的第一句，例如：喂，{業務稱呼}嗎？', chips: true })}
        ${area('learner_task', '本次任務', sc.learner_task, 120, 2, { ph: '學員這通電話要做到的事' })}
        ${text('first_tip', '第一個提示', sc.first_tip, 40, { wide: true, ph: '例如：先同理客戶的情緒' })}
      </div>

      <details class="transcript-details hidden-box"${openHidden ? ' open' : ''}>
        <summary>隱藏設定（學員看不到）</summary>
        <p class="muted">只有 AI 客戶和 AI 教練看得到。存好之後這裡不會再顯示內容。</p>
        <div class="form-grid">${hidden}</div>
      </details>

      <h2 class="sec-title">檢核項目</h2>
      <p class="muted form-note">業務這通電話要問到或做到的事，AI 教練會即時打勾。</p>
      <div class="edit-list" data-list="checklist">${(sc.checklist || []).map(checkRow).join('')}</div>
      <button class="pill sm ghost edit-add" type="button" data-add="checklist">${icon('plus')}新增檢核項目</button>

      <h2 class="sec-title">示範句</h2>
      <p class="muted form-note">通話時點一下就能送出；紅點是違規示範。</p>
      <div class="edit-list" data-list="demo_lines">${(sc.demo_lines || []).map(demoRow).join('')}</div>
      <div class="ph-chips" data-for="demo_lines">
        <button class="pill sm ghost edit-add" type="button" data-add="demo_lines">${icon('plus')}新增示範句</button>
        ${TOKENS.map((t) => `<button class="pill sm ghost" type="button" data-tok="{${esc(t)}}" title="${esc(`通話時會換成「${phValue(t)}」`)}">{${esc(t)}}</button>`).join('')}
      </div>

      <h2 class="sec-title">超業範本對話</h2>
      <p class="muted form-note">給人看的示範，下載 Word 會放進去。AI 依商品範本和這位客戶來寫，寫好可以一句一句改。</p>
      <div class="script-ai"><span class="muted" id="scriptNote">${(sc.script || []).length ? `現在有 ${sc.script.length} 句。` : '還沒有範本對話。'}</span>
        <button class="pill sm" type="button" id="btnAiScript">${(sc.script || []).length ? '請 AI 重寫對話' : 'AI 寫範本對話'}</button></div>
      <div class="edit-list" data-list="script">${(sc.script || []).map(scriptRow).join('')}</div>
      <button class="pill sm ghost edit-add" type="button" data-add="script">${icon('plus')}新增一句</button>

      <h2 class="sec-title">製作人${sc.updated && dayOf(sc.updated) ? `<span class="tag">${esc(dayOf(sc.updated))} 修改</span>` : ''}</h2>
      <div class="form-grid">
        ${text('maker', '這個情境是誰做的', sc.maker, 20, { ph: '請填你的名字' })}
      </div>`;
    lastDemo = null;
    form().querySelectorAll('[data-k]').forEach(checkTokens);
  }

  // 列表增減後重新編號，錯誤訊息的 checklist.2.label 才對得到
  function reindex(list) {
    $$('.edit-item', list).forEach((row, i) => {
      $$('[data-k]', row).forEach((el) => { el.dataset.k = el.dataset.k.replace(/^(\w+)\.\d+/, `$1.${i}`); });
    });
  }

  // 有打錯的代稱（例如 {業務名}）就先標紅；存檔時伺服器也會再擋一次
  function checkTokens(el) {
    if (!('value' in el) || !meta.placeholders?.length) return;
    const ok = new Set(meta.placeholders.map((p) => phKey(p.key)));
    const bad = [...String(el.value).matchAll(BRACE)].some((m) => !ok.has(m[1]));
    el.classList.toggle('bad', bad);
    el.closest('.field')?.classList.toggle('bad', bad);
  }

  function insertToken(tok, target) {
    let el;
    if (target === 'demo_lines') {
      el = lastDemo && lastDemo.isConnected ? lastDemo : $$('[data-list="demo_lines"] input', form()).pop();
      if (!el) {
        addRow('demo_lines');
        el = $$('[data-list="demo_lines"] input', form()).pop();
      }
    } else {
      el = form().querySelector(`[data-k="${target}"]`);
    }
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    el.setRangeText(tok, start, end, 'end');
    el.focus();
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function addRow(kind) {
    const list = form().querySelector(`[data-list="${kind}"]`);
    const n = $$('.edit-item', list).length;
    const max = kind === 'script' ? SCRIPT_MAX : 10;
    if (n >= max) { toast(`最多 ${max} ${kind === 'script' ? '句' : '項'}`, 'warn', 2500); return; }
    // 範本對話新增一句：業務和客戶輪流，階段沿用上一句的
    const last = kind === 'script' ? list.lastElementChild : null;
    const next = { w: last && $('.sc-who', last).value === 'A' ? 'C' : 'A', s: last ? $('.sc-stage', last).value : '', t: '' };
    list.insertAdjacentHTML('beforeend', kind === 'checklist' ? checkRow({}, n) : kind === 'script' ? scriptRow(next) : demoRow('', n));
    list.lastElementChild.querySelector('input, textarea').focus();
    dirty = true;
  }

  function setPath(obj, path, v) {
    const keys = path.split('.');
    let o = obj;
    keys.slice(0, -1).forEach((k) => { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    o[keys[keys.length - 1]] = v;
  }

  // 從畫面上的欄位組回整個情境；空白列不送
  function collect() {
    const sc = structuredClone(draft || blankScenario());
    const f = form();
    sc.server_only = {};
    $$('[data-k]', f).forEach((el) => {
      const k = el.dataset.k;
      if (/^(checklist|demo_lines)\./.test(k)) return;
      let v = el.matches('.seg, .av-pick') ? $('button.on', el)?.dataset.v ?? '' : el.value;
      if (el.dataset.num !== undefined) v = Number(v);
      else if (typeof v === 'string' && el.tagName === 'INPUT') v = v.trim();
      setPath(sc, k, v);
    });
    rowMap = { checklist: [], demo_lines: [] };
    sc.checklist = [];
    $$('[data-list="checklist"] .edit-item', f).forEach((row, i) => {
      const label = $('.ed-label', row).value.trim();
      const hint = $('.ed-hint', row).value.trim();
      if (!label && !hint) return;
      rowMap.checklist.push(i);
      sc.checklist.push({ id: row.dataset.id || '', label, hint });
    });
    sc.demo_lines = [];
    $$('[data-list="demo_lines"] input', f).forEach((el, i) => {
      const line = el.value.trim();
      if (!line) return;
      rowMap.demo_lines.push(i);
      sc.demo_lines.push(line);
    });
    sc.template_id = $('#edTemplate').value; // 空字串就是不連範本
    sc.script = collectScript();
    delete sc.template;
    return sc;
  }

  // 伺服器回的欄位（例如 checklist.1.label）找回畫面上那一格
  function findField(field) {
    const f = String(field || '');
    const m = f.match(/^(checklist|demo_lines)\.(\d+)(.*)$/);
    const k = m ? `${m[1]}.${rowMap[m[1]]?.[Number(m[2])] ?? m[2]}${m[3]}` : f;
    const root = form();
    const q = (sel) => { try { return root.querySelector(sel); } catch { return null; } };
    return q(`[data-k="${CSS.escape(k)}"]`) || q(`[data-k^="${CSS.escape(k)}."]`)
      || q(`[data-list="${CSS.escape(f.split('.')[0])}"]`) || q(`[data-add="${CSS.escape(f.split('.')[0])}"]`);
  }

  function markBad(el) {
    el.classList.add('bad');
    el.closest('.field')?.classList.add('bad');
    const det = el.closest('details');
    if (det) det.open = true;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (typeof el.focus === 'function' && el.matches('input, textarea')) el.focus({ preventScroll: true });
  }

  function clearBad() {
    $$('.bad', form()).forEach((el) => { if (!el.classList.contains('d')) el.classList.remove('bad'); });
  }

  async function save() {
    if (saving || !draft) return;
    clearBad();
    const body = { id: editingId, copy_from: copyFrom, scenario: collect() };
    // 製作人一定要填：清單上才看得出每個情境是誰做的
    if (!body.scenario.maker) {
      const el = findField('maker');
      if (el) markBad(el);
      toast('請在最下面填「製作人」，清單上才看得出這個情境是誰做的', 'warn', 5000, '還不能儲存');
      return;
    }
    const btn = $('#btnEditorSave');
    saving = true;
    btn.disabled = true;
    try {
      const d = await api('/api/editor/save', body);
      try { localStorage.setItem(MAKER_KEY, body.scenario.maker); } catch { /* 存不了就下次再填 */ }
      dirty = false;
      await reloadScenarios().catch(() => {});
      const warn = (d.warnings || []).filter(Boolean);
      toast(warn.length ? warn.map(esc).join('<br>') : '首頁已經可以練習這個情境', warn.length ? 'warn' : 'info', warn.length ? 7000 : 3000, '已儲存');
      go('scenarios');
    } catch (err) {
      const el = err.data?.field ? findField(err.data.field) : null;
      if (el) markBad(el);
      toast(esc(err.message), 'error', 7000, '還不能儲存');
    } finally {
      saving = false;
      btn.disabled = false;
    }
  }

  async function aiDraft() {
    const desc = $('#aiDesc').value.trim();
    const tpl = pickedTemplate();
    // 有選商品範本：描述可以整個不寫，AI 自己想一位適合這檔商品的客戶
    if (desc.length < 10 && !(tpl && !desc)) {
      toast(tpl ? '描述請寫完整一點（至少 10 個字），或整個留空讓 AI 自己想一位客戶' : '請用一段話描述客戶和狀況（至少 10 個字）', 'warn', 4000);
      $('#aiDesc').focus();
      return;
    }
    if (dirty && !window.confirm('AI 寫好會取代目前表單的內容，要繼續嗎？')) return;
    const myGen = gen;
    const btn = $('#btnAiDraft');
    const note = $('#aiNote');
    btn.disabled = true;
    btn.textContent = 'AI 撰寫中…';
    note.textContent = state.providerLabel.startsWith('本機') ? '本機模型大約要 30～90 秒' : '大約要 5～20 秒';
    let ok = false;
    try {
      const d = await api('/api/editor/draft', tpl ? { description: desc, template_id: tpl.id, difficulty_level: pickedLevel() } : { description: desc });
      if (myGen !== gen || !$('#view-editor').classList.contains('active')) return; // 已經離開編輯器
      // AI 重寫的是情境內容；製作人和上次修改的日期是這份情境原本的，要留著
      const kept = { maker: findField('maker')?.value.trim() || '', updated: draft?.updated };
      draft = d.scenario || blankScenario();
      draft.maker = kept.maker;
      if (kept.updated) draft.updated = kept.updated;
      rubricTouched = false; // 評分標準 AI 已經選好了，之後改商品名稱還是會跟著換
      delete draft.hidden;
      delete draft.source;
      renderForm(draft, { openHidden: true });
      dirty = true;
      ok = true;
      const warn = (d.warnings || []).filter(Boolean);
      toast(`由 ${esc(d.model || 'AI')} 撰寫，請檢查後再儲存${warn.length ? `<br>${warn.map(esc).join('<br>')}` : ''}`, 'info', 6000, 'AI 已填好');
    } catch (err) {
      if (myGen === gen) toast(esc(err.message), 'error', 7000, 'AI 沒有寫好');
    } finally {
      btn.disabled = false;
      btn.textContent = '用 AI 幫我寫';
      note.textContent = 'AI 會把整個情境填好，你再修改。';
    }
    if (ok && tpl && myGen === gen) aiScript(true); // 情境寫好了，接著寫超業範本對話（要有範本才知道商品的標準答案）
  }

  // 請 AI 依商品範本和這位客戶寫超業範本對話。auto：剛寫完情境自動接著寫，不用問
  let scriptBusy = false;
  async function aiScript(auto = false) {
    if (scriptBusy || !draft) return;
    if (!pickedTemplate()) {
      toast('要先在最上面選一份商品範本，AI 才知道這檔商品該怎麼講', 'warn', 4500);
      $('#edTemplate').focus();
      return;
    }
    if (!auto && collectScript().length && !window.confirm('AI 會重寫整份範本對話，現在的內容會被換掉。要繼續嗎？')) return;
    const myGen = gen;
    const here = () => myGen === gen && $('#view-editor').classList.contains('active');
    const setNote = (t) => { const n = $('#scriptNote'); if (n) n.textContent = t; };
    scriptBusy = true;
    $('#btnAiScript').disabled = true;
    $('#btnAiScript').textContent = 'AI 撰寫中…';
    setNote('AI 正在依商品範本和這位客戶寫示範對話（大約 10～30 秒）…');
    try {
      const d = await api('/api/editor/script', { id: editingId || copyFrom, scenario: collect() });
      if (!here()) return;
      draft.script = d.script || [];
      const list = form().querySelector('[data-list="script"]');
      if (list) list.innerHTML = draft.script.map(scriptRow).join('');
      dirty = true;
      setNote(`AI 寫好了 ${draft.script.length} 句，請核對後修改。`);
    } catch (err) {
      if (!here()) return;
      setNote(`AI 這次沒寫出來：${err.message}`);
      if (!auto) toast(esc(err.message), 'error', 7000, 'AI 沒有寫好');
    } finally {
      scriptBusy = false;
      const b = $('#btnAiScript');
      if (b) { b.disabled = false; b.textContent = collectScript().length ? '請 AI 重寫對話' : 'AI 寫範本對話'; }
    }
  }

  // 「幫我想 3 位客戶」：AI 依這檔商品提幾位不同類型的客戶；點一位，就用那一位請 AI 寫出整個情境
  async function aiIdeas() {
    const tpl = pickedTemplate();
    if (!tpl) { toast('請先選一份商品範本', 'warn', 3500); return; }
    const myGen = gen;
    const btn = $('#btnAiIdeas');
    btn.disabled = true;
    btn.textContent = 'AI 思考中…';
    try {
      const d = await api('/api/editor/ideas', { template_id: tpl.id });
      if (myGen !== gen) return;
      ideas = d.ideas || [];
      $('#aiIdeas').innerHTML = ideas.map((x, i) => `<button type="button" class="idea" data-i="${i}">
        <b>${esc(x.label)}</b><span class="tag">${esc((DIFF.find(([n]) => n === x.difficulty_level) || DIFF[1])[1])}</span><span>${esc(x.desc)}</span></button>`).join('');
      $('#aiIdeas').hidden = !ideas.length;
    } catch (err) {
      if (myGen === gen) toast(esc(err.message), 'error', 6000, 'AI 沒有想出來');
    } finally {
      btn.textContent = '幫我想 3 位客戶';
      btn.disabled = !pickedTemplate();
    }
  }

  function close() {
    gen += 1;
    draft = null;
    dirty = false;
    editingId = '';
    copyFrom = '';
    hiddenLen = {};
    lastDemo = null;
    form().innerHTML = '';
    $('#aiDesc').value = '';
    hideIdeas();
  }

  // ---- 事件（表單內容每次重畫，所以綁在外層）

  form().addEventListener('input', (e) => {
    const el = e.target;
    dirty = true;
    if (el.dataset.sync) {
      const n = form().querySelector(`[data-k="${el.dataset.sync}"]`);
      if (n) n.value = el.value;
      return;
    }
    if (el.dataset.k === 'initial_trust') {
      const r = form().querySelector('[data-sync="initial_trust"]');
      if (r) r.value = el.value;
    }
    el.classList.remove('bad');
    el.closest('.field')?.classList.remove('bad');
    // 沒選範本：商品那一格打了什麼，評分標準就跟著選（自己按過就不動它）
    if (el.dataset.k === 'product' && !pickedTemplate() && !rubricTouched) setRubric(Arena.guessRubric(el.value), false);
    checkTokens(el);
    if (el.closest('[data-list="demo_lines"]')) {
      el.closest('.edit-item').querySelector('.d').classList.toggle('bad', checkCompliance(el.value).length > 0);
    }
  });

  form().addEventListener('focusin', (e) => {
    if (e.target.closest('[data-list="demo_lines"]') && e.target.matches('input')) lastDemo = e.target;
  });

  form().addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !form().contains(b)) return;
    if (b.dataset.tok) {
      insertToken(b.dataset.tok, b.closest('[data-for]')?.dataset.for || '');
      return;
    }
    if (b.dataset.add) { addRow(b.dataset.add); return; }
    if (b.id === 'btnAiScript') { aiScript(); return; }
    if (b.dataset.move) { moveRow(b.closest('.edit-item'), b.dataset.move === 'up' ? -1 : 1); return; }
    if (b.hasAttribute('data-del')) {
      const list = b.closest('.edit-list');
      b.closest('.edit-item').remove();
      reindex(list);
      dirty = true;
      return;
    }
    const group = b.closest('.seg, .av-pick');
    if (group && b.dataset.v !== undefined) {
      $$('button', group).forEach((x) => x.classList.toggle('on', x === b));
      group.classList.remove('bad');
      group.closest('.field')?.classList.remove('bad');
      if (group.matches('.av-pick')) $('#avGender').textContent = genderOf(b.dataset.v) === 'female' ? '女' : '男';
      if (group.dataset.k === 'rubric_type') rubricTouched = true;
      dirty = true;
    }
  });

  $('#btnNewTemplate').addEventListener('click', () => Arena.openTemplate());
  $('#scnTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  $('#scnTabs').addEventListener('keydown', (e) => { // 分頁用左右鍵換
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setTab(tab === 'templates' ? 'scenarios' : 'templates', true);
  });
  $('#btnNewScenario').addEventListener('click', () => open('')); // 選商品範本、描述客戶，AI 填好再改
  $('#edTemplate').addEventListener('change', () => {
    if (!draft) return;
    const t = pickedTemplate();
    draft.template_id = t ? t.id : '';
    const p = form().querySelector('[data-k="product"]');
    if (p) { // 有選範本：商品名稱就是範本的名稱，不能在這裡改；不選範本才自己打
      p.readOnly = !!t;
      p.title = t ? PRODUCT_LOCK : '';
      if (t) p.value = t.name;
    }
    // 產品面的評分標準：有選範本就跟著範本並鎖住；改成不選，就照商品那一格的字選，可以自己改
    rubricTouched = false;
    setRubric(t ? RUBRIC_OF[t.type] || 'general' : Arena.guessRubric(p?.value), !!t);
    const facts = form().querySelector('[data-k="server_only.product_facts"]');
    if (facts && t) facts.placeholder = '有選商品範本：對練時用範本的商品資料，這裡不用填。';
    dirty = true;
    templateNote();
    hideIdeas();
  });
  $('#aiLevel').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setLevel(b.dataset.v); });
  $('#aiQuick').addEventListener('click', (e) => {
    const p = Arena.PERSONAS[Number(e.target.closest('button')?.dataset.i)];
    if (!p) return;
    $('#aiDesc').value = `${p.title}：${p.name}，${p.age} 歲，${p.job}，${p.asset}。${p.pain}。`;
    $('#aiDesc').focus();
  });
  $('#btnAiIdeas').addEventListener('click', aiIdeas);
  $('#aiIdeas').addEventListener('click', (e) => {
    const x = ideas[Number(e.target.closest('.idea')?.dataset.i)];
    if (!x) return;
    $('#aiDesc').value = `${x.label}：${x.desc}`;
    setLevel(x.difficulty_level);
    aiDraft();
  });
  $('#btnImportScenario').addEventListener('click', () => $('#importScenarioFile').click());
  $('#importScenarioFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (await Arena.importFile(file)) renderList();
  });
  $('#btnEditorSave').addEventListener('click', save);
  $('#btnEditorCancel').addEventListener('click', () => go('scenarios'));
  $('#btnEditorBack').addEventListener('click', () => go('scenarios'));
  $('#btnAiDraft').addEventListener('click', aiDraft);

  return { renderList, open, close, get dirty() { return dirty; } };
})();

// ------------------------------------------------------------------ 電話鈴聲（Web Audio 合成）

const Ring = (() => {
  let ctx = null;
  let timer = 0;
  let stopAt = 0;
  function beep(freqs, dur, when = 0) {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const t = ctx.currentTime + when;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.03);
    g.gain.setValueAtTime(0.05, t + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(ctx.destination);
    freqs.forEach((f) => {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.02);
    });
  }
  function start(kind) {
    stop();
    const incoming = kind === 'incoming';
    const play = () => {
      try {
        if (incoming) { beep([440, 480], 0.4); beep([440, 480], 0.4, 0.55); } else { beep([440, 480], 1.4); }
      } catch { /* 沒有音效裝置就安靜 */ }
    };
    play();
    timer = setInterval(play, incoming ? 2600 : 3000);
    stopAt = setTimeout(stop, 20000);
  }
  function stop() { clearInterval(timer); clearTimeout(stopAt); }
  return { start, stop };
})();

// ------------------------------------------------------------------ 文字處理

const HAS_WORDS = /[\p{L}\p{N}]/u;

function splitSentences(text) {
  const parts = [];
  let buf = '';
  const chars = [...text];
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    buf += ch;
    const next = chars[i + 1];
    // 「……」「？！」這類連續標點要跟前一句黏在一起，不要自己變成一句
    if (next && (BOUNDARY.includes(next) || '」』）)'.includes(next))) continue;
    if (BOUNDARY.includes(ch) || (buf.length > 38 && ',，、'.includes(ch))) {
      if (HAS_WORDS.test(buf)) parts.push(buf.trim());
      else if (parts.length) parts[parts.length - 1] += buf.trim();
      buf = '';
    }
  }
  if (HAS_WORDS.test(buf)) parts.push(buf.trim());
  return parts;
}

// 串流時把已經完整的句子先交給語音，剩下的留著等下一段
function takeSentences(buf) {
  let last = -1;
  for (let i = 0; i < buf.length; i += 1) if (BOUNDARY.includes(buf[i])) last = i;
  if (last < 0 && buf.length > 40) {
    const c = Math.max(buf.lastIndexOf('，'), buf.lastIndexOf(','));
    if (c > 10) last = c;
  }
  if (last < 0) return [[], buf];
  return [splitSentences(buf.slice(0, last + 1)), buf.slice(last + 1)];
}

function cleanReply(t) {
  const name = state.scenario?.customer?.name || '客戶';
  return String(t)
    .replace(/<\/?think>/g, '')
    .replace(/[*#`_]/g, '')
    .replace(new RegExp(`^\\s*(?:${escapeRe(name)}|客戶)\\s*[:：]\\s*`), '')
    .replace(/^\s+/, '');
}

function speakable(t) {
  return cleanReply(t)
    .replace(/[（(][^）)]{0,14}[）)]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ------------------------------------------------------------------ 客戶語音：瀏覽器內建（免費備援）

const BrowserVoice = (() => {
  const synth = window.speechSynthesis;
  let voice = null;
  let profile = {};
  let pending = 0;
  let streamOpen = false;
  let onDone = null;
  let gen = 0;
  const live = new Set(); // 保留參照，避免 Chrome 回收 utterance 後不觸發 onend

  function pickVoice(gender) {
    if (!synth) return null;
    const all = synth.getVoices();
    const tw = all.filter((v) => /zh[-_]TW/i.test(v.lang) || /Taiwan|臺灣|台灣/i.test(v.name));
    const pool = tw.length ? tw : all.filter((v) => /^zh/i.test(v.lang));
    if (!pool.length) return null;
    const prefs = gender === 'male'
      ? ['YunJhe', 'Zhiwei']
      : (profile.pitch || 1) < 1 ? ['HsiaoChen', 'HsiaoYu', 'Yating', 'Hanhan'] : ['HsiaoYu', 'HsiaoChen', 'Hanhan', 'Yating'];
    const score = (v) => {
      let s = /Natural|Online/i.test(v.name) ? 10 : 0;
      const idx = prefs.findIndex((n) => v.name.includes(n));
      if (idx >= 0) s += 20 - idx;
      if (gender === 'male' && /Hsiao|Yating|Hanhan/.test(v.name)) s -= 15;
      if (gender === 'female' && /YunJhe|Zhiwei/.test(v.name)) s -= 15;
      return s;
    };
    return pool.slice().sort((a, b) => score(b) - score(a))[0];
  }

  function configure(customer) {
    profile = customer.voice || {};
    voice = pickVoice(profile.gender);
    return voice;
  }

  function check() {
    if (pending === 0 && !streamOpen && onDone) {
      const cb = onDone;
      onDone = null;
      cb();
    }
  }

  function enqueue(text) {
    const t = speakable(text);
    if (!t || !synth) return;
    // Edge 的自然語音常在頁面載入後才出現，有更好的聲音就換過去
    if (!voice || !/Natural|Online/i.test(voice.name)) voice = pickVoice(profile.gender) || voice;
    const u = new SpeechSynthesisUtterance(t);
    u.lang = voice ? voice.lang : 'zh-TW';
    if (voice) u.voice = voice;
    // 調音高會讓瀏覽器語音更不自然，只保留些微語速差異
    u.rate = Math.min(1.08, Math.max(0.95, profile.rate || 1));
    u.pitch = 1;
    u.volume = Speaker.off ? 0 : 1; // 已經在念的那句改不了，下一句開始照喇叭的開關
    showVoiceName();
    const myGen = gen;
    let finished = false;
    let guard = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      live.delete(u);
      if (myGen !== gen) return;
      pending = Math.max(0, pending - 1);
      check();
    };
    guard = setTimeout(finish, 3000 + t.length * 400);
    u.onstart = () => {
      if (myGen !== gen) return;
      setCustomerState('speaking');
    };
    u.onend = finish;
    u.onerror = finish;
    pending += 1;
    live.add(u);
    synth.speak(u);
  }

  function begin(cb) { streamOpen = true; onDone = cb; }
  function end() { streamOpen = false; check(); }
  function say(text, cb) { begin(cb); splitSentences(text).forEach(enqueue); end(); }
  function cancel() {
    gen += 1;
    onDone = null;
    streamOpen = false;
    pending = 0;
    live.clear();
    if (synth) synth.cancel();
  }

  // 付費語音某一句失敗時，用瀏覽器聲音補念，念完才繼續
  function speakOnce(text) {
    return new Promise((resolve) => {
      const t = speakable(text);
      if (!t || !synth) { resolve(); return; }
      if (!voice) voice = pickVoice(profile.gender);
      const u = new SpeechSynthesisUtterance(t);
      u.lang = voice ? voice.lang : 'zh-TW';
      if (voice) u.voice = voice;
      u.volume = Speaker.off ? 0 : 1;
      live.add(u);
      const done = () => { clearTimeout(guard); live.delete(u); resolve(); };
      const guard = setTimeout(done, 3000 + t.length * 400);
      u.onend = done;
      u.onerror = done;
      synth.speak(u);
    });
  }

  return {
    configure, enqueue, begin, end, say, cancel, speakOnce,
    hasVoice: () => !!(synth && (voice || pickVoice(profile.gender))),
    get voiceName() { return voice ? voice.name.replace(/^Microsoft\s+/, '').replace(/\s+-\s+.*$/, '') : '瀏覽器預設'; },
  };
})();

// 客戶頭像的嘴巴跟著聲音大小動；回傳停止用的函式
function animateMouth(analyser) {
  const tile = $('#avatarStage');
  const buf = new Uint8Array(analyser.fftSize);
  let smooth = 0;
  let raf = 0;
  const loop = () => {
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i += 1) { const x = (buf[i] - 128) / 128; sum += x * x; }
    const level = Math.min(1, Math.sqrt(sum / buf.length) * 6);
    smooth = smooth * 0.55 + level * 0.45;
    tile.style.setProperty('--mouth', (0.2 + 0.8 * smooth).toFixed(3));
    tile.style.setProperty('--level', smooth.toFixed(3));
    tile.classList.toggle('mouth-on', smooth > 0.07);
    raf = requestAnimationFrame(loop);
  };
  loop();
  return () => {
    cancelAnimationFrame(raf);
    tile.classList.remove('mouth-on');
    tile.style.setProperty('--mouth', '0.2');
    tile.style.setProperty('--level', '0');
  };
}

// 通話畫面右邊的「喇叭」：只關掉客戶的聲音。聲音最後都經過這裡的音量節點，嘴型和光暈照樣跟著聲音動
const Speaker = (() => {
  let off = false;
  const outs = new Set();

  // 接在分析器後面、喇叭前面
  function out(ctx) {
    const g = ctx.createGain();
    g.gain.value = off ? 0 : 1;
    g.connect(ctx.destination);
    outs.add(g);
    return g;
  }

  function set(v) {
    off = !!v;
    outs.forEach((g) => { g.gain.value = off ? 0 : 1; });
    LiveCall.speaker(off);
    const b = $('#btnSpeaker');
    b.classList.toggle('off', off);
    b.setAttribute('aria-pressed', String(off));
    $('.rail-label', b).textContent = off ? '靜音' : '喇叭';
    const ic = $('.ic', b);
    if (ic) ic.outerHTML = icon(off ? 'volumeX' : 'volume');
  }

  $('#btnSpeaker').addEventListener('click', () => set(!off));

  return { out, set, get off() { return off; } };
})();

// ------------------------------------------------------------------ 客戶語音：付費 AI 語音（ElevenLabs／Gemini／雅婷）

const ServerVoice = (() => {
  let ctx = null;
  let audio = null;
  let analyser = null;
  let stopMouthLoop = null;
  let avatar = '';
  let queue = [];
  let playing = false;
  let streamOpen = false;
  let onDone = null;
  let gen = 0;

  // 必須在使用者點擊時呼叫一次，瀏覽器才允許播放聲音
  function unlock() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        audio = new Audio();
        const src = ctx.createMediaElementSource(audio);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        src.connect(analyser);
        analyser.connect(Speaker.out(ctx));
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch {
      if (!audio) audio = new Audio();
    }
  }

  function configure(customer) { avatar = customer.avatar; }

  function onError(err) {
    if (state.ttsBroken) return;
    state.ttsBroken = true;
    toast(`${esc(err.message)}<br>這通電話先改用瀏覽器內建聲音。`, 'warn', 8000, '付費語音暫時不能用');
  }

  // 一收到句子就先去合成，前一句還在播時下一句已經準備好
  function prefetch(text) {
    const myGen = gen;
    const item = { text, ctrl: new AbortController(), error: null };
    item.promise = request('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ avatar, text }),
      signal: item.ctrl.signal,
    }).then(async (r) => {
      if (!r.ok) {
        const e = await r.json().catch(() => ({}));
        throw new Error(e.error || httpError(r.status));
      }
      return r.blob();
    }).catch((err) => {
      if (err.name !== 'AbortError') {
        item.error = err;
        if (myGen === gen) onError(err);
      }
      return null;
    });
    return item;
  }

  // 來電響鈴時先合成開場白，接起來就能馬上講
  const preloaded = new Map();
  function preload(text) {
    const t = speakable(text);
    if (t && HAS_WORDS.test(t)) preloaded.set(t, prefetch(t)); // 每次響鈴都重拿，換過聲音也不會播到舊的
  }

  function check() {
    if (!playing && !queue.length && !streamOpen && onDone) {
      const cb = onDone;
      onDone = null;
      cb();
    }
  }

  async function playNext() {
    const myGen = gen;
    const item = queue.shift();
    if (!item) {
      playing = false;
      stopMouth();
      check();
      return;
    }
    playing = true;
    const blob = await item.promise;
    if (myGen !== gen) return;
    if (!blob) {
      if (item.error) onError(item.error); // 響鈴時先準備的那段失敗，接通後才告訴使用者
      setCustomerState('speaking');
      $('#avatarStage').classList.remove('audio-live');
      await BrowserVoice.speakOnce(item.text);
      if (myGen !== gen) return;
      $('#avatarStage').classList.toggle('audio-live', !!analyser);
      playNext();
      return;
    }
    const url = URL.createObjectURL(blob);
    const next = () => {
      URL.revokeObjectURL(url);
      if (myGen === gen) playNext();
    };
    audio.onended = next;
    audio.onerror = next;
    audio.src = url;
    try {
      await audio.play();
    } catch {
      next();
      return;
    }
    if (myGen !== gen) return;
    setCustomerState('speaking');
    showVoiceName();
    startMouth();
  }

  function enqueue(text) {
    const t = speakable(text);
    if (!t || !HAS_WORDS.test(t)) return;
    if (!audio) unlock();
    const ready = preloaded.get(t);
    preloaded.delete(t);
    queue.push(ready || prefetch(t));
    if (!playing) playNext();
  }

  function startMouth() {
    if (analyser && !stopMouthLoop) stopMouthLoop = animateMouth(analyser);
  }

  function stopMouth() {
    if (stopMouthLoop) stopMouthLoop();
    stopMouthLoop = null;
  }

  function begin(cb) { streamOpen = true; onDone = cb; }
  function end() { streamOpen = false; check(); }
  // 開場白這種整段已知的話，整段只送一次（付費語音常按次數算額度），伺服器也會存起來重複使用
  function say(text, cb) { begin(cb); enqueue(text); end(); }
  function cancel() {
    gen += 1;
    queue.forEach((i) => i.ctrl.abort());
    queue = [];
    playing = false;
    streamOpen = false;
    onDone = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    stopMouth();
  }

  return {
    unlock, configure, preload, enqueue, begin, end, say, cancel,
    canAnalyse: () => !!analyser,
    get voiceName() {
      const t = state.tts;
      const label = t?.providers.find((p) => p.id === t.provider)?.label || 'AI 語音';
      const name = t?.customers.find((c) => c.avatar === avatar)?.voice?.name;
      return `${label} · ${name || '自動挑選'}`;
    },
  };
})();

// 依設定選用付費語音或瀏覽器語音；其他程式只跟這個物件打交道
const Speech = {
  mode: 'browser',
  engine: BrowserVoice,
  use(mode) {
    this.mode = mode;
    this.engine = mode === 'server' ? ServerVoice : BrowserVoice;
    $('#avatarStage').classList.toggle('audio-live', mode === 'server' && ServerVoice.canAnalyse());
  },
  configure(customer) {
    BrowserVoice.configure(customer);
    ServerVoice.configure(customer);
    return this.mode === 'server' || BrowserVoice.hasVoice();
  },
  begin(cb) { this.engine.begin(cb); },
  end() { this.engine.end(); },
  enqueue(text) { this.engine.enqueue(text); },
  say(text, cb) { this.engine.say(text, cb); },
  cancel() { ServerVoice.cancel(); BrowserVoice.cancel(); },
  get voiceName() { return this.engine.voiceName; },
};

function showVoiceName() {
  const el = $('#voiceName');
  if (el) el.textContent = state.liveCall ? LiveCall.voiceName : Speech.voiceName;
  renderModeTag();
}

if (window.speechSynthesis) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => { if (state.scenario) BrowserVoice.configure(state.scenario.customer); });
}

// ------------------------------------------------------------------ 客戶狀態

const STATE_TEXT = {
  idle: '換你說',
  speaking: '客戶說話中',
  thinking: '客戶想一下…',
  listening: '客戶在聽你說',
  connecting: '接通中…',
  reconnecting: '重新連線中…',
  ended: '通話已結束',
};

function setCustomerState(s) {
  const orb = $('#avatarStage');
  orb.classList.toggle('speaking', s === 'speaking');
  orb.classList.toggle('thinking', s === 'thinking' || s === 'connecting' || s === 'reconnecting');
  orb.classList.toggle('listening', s === 'listening');
  $('#custState').dataset.state = s;
  $('#custStateText').textContent = STATE_TEXT[s] || '';
}

// 麥克風按鈕：off 沒開、listening 一般模式收音中、live 即時對話開麥、muted 即時對話靜音
const MIC_LABEL = { off: '開始說話', listening: '收音中，點一下送出', live: '麥克風開著，點一下靜音', muted: '已靜音，點一下開麥' };
const MIC_STATE = { off: '麥克風沒開 · 可以打字', live: '麥克風開著，隨時可以插話', muted: '已靜音 · 客戶聽不到你' };

function setMicUi(mode) {
  const b = $('#btnMic');
  b.classList.toggle('on', mode === 'listening' || mode === 'live');
  b.classList.toggle('muted', mode === 'muted');
  b.setAttribute('aria-pressed', String(mode === 'muted'));
  b.setAttribute('aria-label', MIC_LABEL[mode] || MIC_LABEL.off);
  // 只換圖示，保留外圈的音量動畫 .mic-level
  const want = mode === 'muted' ? 'micOff' : 'mic';
  const ic = $('.ic', b);
  if (ic && b.dataset.ic !== want) {
    ic.outerHTML = icon(want);
    b.dataset.ic = want;
  }
  const st = $('#micState');
  st.textContent = state.liveCall ? MIC_STATE[mode] || '' : '';
  st.classList.toggle('muted', mode === 'muted');
}

// ------------------------------------------------------------------ 等待提示：接通中、重新連線中（舞台中間告訴業務在等什麼、等了多久）

const Wait = (() => {
  let timer = 0;
  let since = 0;
  function tick() {
    const s = Math.floor((performance.now() - since) / 1000);
    $('#stageWaitTime').textContent = s >= 3 ? `已等 ${s} 秒` : '';
  }
  return {
    // 換下一個步驟時沿用同一個計時：顯示的是業務總共等了多久
    show(title, sub) {
      const box = $('#stageWait');
      if (box.classList.contains('hidden')) {
        since = performance.now();
        clearInterval(timer);
        timer = setInterval(tick, 500);
      }
      $('#stageWaitTitle').textContent = title;
      $('#stageWaitSub').textContent = sub;
      tick();
      box.classList.remove('hidden');
    },
    hide() {
      clearInterval(timer);
      timer = 0;
      $('#stageWait').classList.add('hidden');
    },
  };
})();

// ------------------------------------------------------------------ 通話模式：即時通話還是一般模式、客戶有沒有真人臉（換了就寫原因）

const MODE_TEXT = {
  live: ['即時通話', '可以隨時插話'],
  normal: ['一般模式', '講完停 1.5 秒才送出'],
};

// 真人臉在這個分頁連不上過（多半是網路或瀏覽器的擴充功能擋住）：記在這個分頁，接下來的電話直接用語音，不用每通都等
const FaceGate = {
  KEY: 'faceBlocked',
  blocked() {
    try { return sessionStorage.getItem(this.KEY) || ''; } catch { return ''; }
  },
  block(why) {
    try { sessionStorage.setItem(this.KEY, why); } catch { /* 存不了就算了，下一通再試 */ }
  },
  clear() {
    try { sessionStorage.removeItem(this.KEY); } catch { /* 沒關係 */ }
  },
};

const FACE_SKIP_NOTE = { noface: '這位客戶沒有真人臉', blocked: '真人臉剛才連不上，這個分頁先用語音' };

// 這通要不要開真人臉：回傳不開的原因（空字串就是要開）。
// 自架的只有做好臉的客戶才有；HeyGen 要在「聲音設定」幫這位客戶挑過臉孔（沒挑過伺服器會拒絕，每通都跳警告）
function faceSkip(s) {
  if (!state.face) return 'off';
  const a = state.status?.avatar;
  const who = s.customer.avatar;
  if (a?.provider === 'selfhost' && Array.isArray(a.selfhost_faces) && !a.selfhost_faces.includes(who)) return 'noface';
  if (a?.provider === 'heygen') {
    const c = state.tts?.customers?.find((x) => x.avatar === who);
    if (c && !c.face) return 'noface';
  }
  return FaceGate.blocked() ? 'blocked' : '';
}

// 來電畫面：接起來會是什麼模式
function callPlan(s) {
  if (!state.live) return `接通後：${MODE_TEXT.normal[0]}（${MODE_TEXT.normal[1]}）· 語音`;
  const why = faceSkip(s);
  const face = why === 'off' ? '語音' : why ? `語音（${FACE_SKIP_NOTE[why]}）` : '真人臉';
  return `接通後：${MODE_TEXT.live[0]}（${MODE_TEXT.live[1]}）· ${face}`;
}

const FACE_PHASE = { on: '真人臉', waiting: '真人臉準備中…', off: '語音' };

function renderModeTag() {
  const el = $('#modeTag');
  if (!el) return;
  const [name, hint] = MODE_TEXT[state.liveCall ? 'live' : 'normal'];
  let html = `<b>${name}</b><span class="mt-hint">${hint}</span>`;
  if (!state.liveCall && state.callNote) html += `<span class="mt-note">（${esc(state.callNote)}）</span>`;
  const f = state.liveCall ? LiveCall.faceState : { phase: 'off', note: '' };
  html += `<span class="mt-hint">·</span><b>${FACE_PHASE[f.phase] || FACE_PHASE.off}</b>`;
  if (f.note) html += `<span class="mt-note">（${esc(f.note)}）</span>`;
  if (FaceGate.blocked() && state.face) html += '<button class="mt-retry" type="button" data-act="face-retry">再試真人臉</button>';
  el.innerHTML = html;
}

$('#modeTag').addEventListener('click', (e) => {
  if (!e.target.closest('[data-act="face-retry"]')) return;
  FaceGate.clear();
  renderModeTag();
  toast('下一通電話會再試一次真人臉。', 'info', 4000);
});

// ------------------------------------------------------------------ 通話畫面的客戶：真人影像 > 本機的底片或照片（face/）> 畫的頭像

const Stage = (() => {
  const found = new Map(); // 頭像代號 → 這台伺服器的 face/ 有什麼 { clip, photo }（雲端沒有這個資料夾）
  const NONE = { clip: '', photo: '' };
  let media = NONE;
  let faceEl = null;
  let gen = 0;

  // 只看有沒有、是不是影片或圖片（雲端要登入時會被轉到登入頁，那不算）；拿 1 個位元組就好
  async function exists(url, kind) {
    try {
      const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store' });
      return r.ok && (r.headers.get('Content-Type') || '').startsWith(kind);
    } catch {
      return false;
    }
  }

  function probe(avatar) {
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(avatar || '')) return Promise.resolve(NONE);
    if (!found.has(avatar)) {
      const clip = `/face/${avatar}_idle.mp4`;
      const photo = (async () => {
        for (const ext of ['webp', 'jpg', 'png']) {
          const url = `/face/${avatar}.${ext}`;
          if (await exists(url, 'image/')) return url;
        }
        return '';
      })();
      found.set(avatar, Promise.all([exists(clip, 'video/').then((ok) => (ok ? clip : '')), photo])
        .then(([c, p]) => ({ clip: c, photo: p })));
    }
    return found.get(avatar);
  }

  // 接通時換上這位客戶；底片和照片還在確認時先不顯示畫的頭像，免得閃一下又換掉
  function set(avatar) {
    const my = ++gen;
    faceEl = null;
    media = NONE;
    const stage = $('#avatarStage');
    stage.classList.remove('face', 'has-clip', 'has-photo');
    stage.classList.add('probing');
    $('#stageMedia').replaceChildren();
    $('#avatarBox').innerHTML = avatarSVG(avatar);
    const shown = () => { if (my === gen) stage.classList.remove('probing'); };
    const cap = setTimeout(shown, 1500);
    probe(avatar).then((f) => {
      if (my !== gen) return;
      clearTimeout(cap);
      media = f;
      if (!faceEl) local();
      shown();
    });
  }

  function local() {
    const stage = $('#avatarStage');
    const box = $('#stageMedia');
    stage.classList.toggle('has-clip', !!media.clip);
    stage.classList.toggle('has-photo', !media.clip && !!media.photo);
    if (media.clip) {
      const v = Object.assign(document.createElement('video'), { muted: true, loop: true, autoplay: true, playsInline: true });
      v.setAttribute('aria-hidden', 'true');
      if (media.photo) v.poster = media.photo;
      v.addEventListener('error', () => {
        if (!box.contains(v)) return;
        media = { ...media, clip: '' }; // 影片放不了：改用照片，再不行就用畫的
        local();
      }, { once: true });
      v.src = media.clip;
      box.replaceChildren(v);
      v.play().catch(() => {});
      return;
    }
    if (media.photo) {
      const img = Object.assign(document.createElement('img'), { alt: '', src: media.photo });
      img.addEventListener('error', () => {
        if (!box.contains(img)) return;
        media = NONE;
        local();
      }, { once: true });
      box.replaceChildren(img);
      return;
    }
    box.replaceChildren();
  }

  // 真人模式的影像（同一個 <video> 搬進來）；收掉時換回本機的底片、照片或畫的頭像
  function face(el) {
    const stage = $('#avatarStage');
    if (el) {
      faceEl = el;
      stage.classList.remove('has-clip', 'has-photo', 'probing');
      stage.classList.add('face');
      $('#stageMedia').replaceChildren(el);
      return;
    }
    if (!faceEl) return;
    faceEl = null;
    stage.classList.remove('face');
    local();
  }

  // 通話結束：底片停在這一格，不用一直播
  function pause() {
    const v = $('#stageMedia > video');
    if (v && !faceEl) v.pause();
  }

  return { probe, set, face, pause };
})();

// ------------------------------------------------------------------ 業務語音（瀏覽器內建語音辨識）

const Mic = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let active = false;
  let finalText = '';
  let interim = '';
  let timer = 0;
  let media = null;
  let audioCtx = null;
  let raf = 0;
  let levelGen = 0; // 每次開、關音量動畫就 +1：晚到的麥克風知道自己已經過期

  function start() {
    if (state.ended || active) return;
    if (!SR) {
      toast('這個瀏覽器不支援語音辨識，請用 Edge 或 Chrome，或直接打字。', 'warn', 5000);
      $('#textInput').focus();
      return;
    }
    interruptCustomer();
    finalText = '';
    interim = '';
    state.hitWords.clear();
    rec = new SR();
    rec.lang = 'zh-TW';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      if (!active) return;
      let tmp = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript; else tmp += r[0].transcript;
      }
      previewCompliance(finalText); // 只看瀏覽器已確定的字，避免暫定結果亂跳提醒
      interim = tmp;
      showInterim(finalText + interim);
      clearTimeout(timer);
      timer = setTimeout(commit, SILENCE_MS);
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      const msg = {
        'not-allowed': '麥克風權限被擋住了，請點網址列左邊的圖示允許麥克風。',
        'service-not-allowed': '瀏覽器不允許語音辨識，請改用 Chrome，或直接打字。',
        network: '語音辨識連不上網路（瀏覽器的辨識服務需要網路），請先用打字。',
        'audio-capture': '找不到麥克風，請確認有接上。',
        'language-not-supported': '這個瀏覽器不支援台灣華語辨識，請改用 Chrome。',
      }[e.error];
      toast(esc(msg || `語音辨識錯誤：${e.error}`), 'warn', 6000);
      stop();
    };
    // 瀏覽器安靜一段時間會自動停止辨識，通話中就自動重開
    rec.onend = () => { if (active) { try { rec.start(); } catch { stop(); } } };
    try {
      rec.start();
    } catch (err) {
      toast(`無法啟動語音辨識：${esc(err.message)}`, 'warn');
      return;
    }
    active = true;
    setMicUi('listening');
    setCustomerState('listening');
    showInterim('');
    startLevel();
  }

  function commit() {
    const text = (finalText + interim).trim();
    stop();
    if (text) sendRep(text);
  }

  function stop() {
    clearTimeout(timer);
    const wasActive = active;
    active = false;
    if (rec) {
      try { rec.abort(); } catch { /* 已停止 */ }
      rec = null;
    }
    stopLevel();
    showInterim('');
    if (!wasActive) return; // 沒在收音就不動按鈕（即時對話的麥克風狀態由 LiveCall 管）
    setMicUi('off');
    if (!state.ended) setCustomerState('idle');
  }

  function toggle() { if (active) commit(); else start(); }

  async function startLevel() {
    const my = ++levelGen;
    let m = null;
    let ctx = null;
    try {
      m = await navigator.mediaDevices.getUserMedia({ audio: true });
      // 等權限的時候已經停了或又重開：這次拿到的直接關掉，不然瀏覽器的麥克風燈會一直亮
      if (my !== levelGen || !active) throw new Error('stale');
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(m).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const loop = () => {
        if (my !== levelGen) return;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
        $('#btnMic').style.setProperty('--lvl', Math.min(1, Math.sqrt(sum / buf.length) * 5).toFixed(3));
        raf = requestAnimationFrame(loop);
      };
      if (media) media.getTracks().forEach((t) => t.stop());
      if (audioCtx) audioCtx.close().catch(() => {});
      media = m;
      audioCtx = ctx;
      loop();
    } catch {
      // 音量動畫失敗不影響辨識；沒用上的麥克風要還回去
      if (m && media !== m) m.getTracks().forEach((t) => t.stop());
      if (ctx && audioCtx !== ctx) ctx.close().catch(() => {});
    }
  }

  function stopLevel() {
    levelGen += 1;
    cancelAnimationFrame(raf);
    if (media) { media.getTracks().forEach((t) => t.stop()); media = null; }
    if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
    $('#btnMic').style.setProperty('--lvl', 0);
  }

  return { start, stop, toggle, supported: () => !!SR, get active() { return active; } };
})();

// 業務正在講的那句（字幕串最下面）：太長只留最後幾行
function showInterim(text) {
  $('#interim').innerHTML = text ? `<div class="clip"><div><span class="who">你</span>${esc(text)}</div></div>` : '';
}

// ------------------------------------------------------------------ 即時語音通話（Gemini Live）：聽、想、講一次包辦，業務可以隨時插話

// 麥克風的聲音降到 16kHz、轉成 16-bit PCM，每 40ms 交出一段（在音訊執行緒跑，不會卡畫面）
const PCM16_WORKLET = `
class Pcm16 extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / 16000;
    this.pos = 0;
    this.out = new Int16Array(640);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (; this.pos < ch.length; this.pos += this.step) {
      const i = Math.floor(this.pos);
      const s = i + 1 < ch.length ? ch[i] + (ch[i + 1] - ch[i]) * (this.pos - i) : ch[i];
      this.out[this.n++] = Math.max(-1, Math.min(1, s)) * 32767;
      if (this.n === this.out.length) {
        this.port.postMessage(this.out.slice(0));
        this.n = 0;
      }
    }
    this.pos -= ch.length;
    return true;
  }
}
registerProcessor('pcm16', Pcm16);
`;

// Gemini 的逐字稿偶爾會混進別種文字（例如把「已經」寫成希伯來文），只留中英文、數字和標點
const STRAY_SCRIPT = /[Ͱ-ϿЀ-ԯ֐-׿؀-ۿऀ-ॿ฀-๿぀-ヿ가-힯]/g;
const CJK_GAP = /([　-〿㐀-鿿＀-￯])\s+(?=[　-〿㐀-鿿＀-￯])/g;

function liveText(t) {
  return t.replace(STRAY_SCRIPT, '').replace(/([㐀-鿿])\s*,\s*/g, '$1，').replace(CJK_GAP, '$1');
}

const VOICE_RMS = 0.012; // 音量超過這個才算在講話（瀏覽器已經先做過降噪）
// 講完之後再多送 2 秒：Gemini Live 要自己聽到一段安靜才會判定講完、開始回話（只送 audioStreamEnd 它不會接話，實測過）
const VOICE_HANG_MS = 2000;
const VOICE_PREROLL = 8; // 開口前多送幾段（每段 40ms）
const LIVE_CONNECT_MS = 10000; // 要通行證加上 Gemini 說 setupComplete，最多等這麼久就改用一般模式
const HOLD_MAX = 375; // 換連線時業務的聲音最多先存 15 秒（每段 40ms）
const ROTATE_MARGIN_MS = 4000; // Gemini 預告要換連線：一直等不到安靜的空檔，最晚在斷線前 4 秒硬換
const OPENING_WAIT_MS = 12000; // 接通後客戶這麼久還沒開口，就收起「客戶準備開口」

const LiveCall = (() => {
  let scenario = null;
  let ws = null;
  let pending = null; // 響鈴時就先連線，接起來客戶馬上能講
  let gen = 0;
  let handle = ''; // 連線大約 10 分鐘會被重置，拿它接回同一通電話
  let canResume = false; // Gemini 說現在換連線不會掉東西（它正在想、正在講時是 false）
  let retries = 0;
  let switching = false; // 正在換連線：業務的聲音先存在 held，接上新連線再補送
  let held = [];
  let rotating = null; // 收到 goAway 後先開好的新連線（成功時是 true）
  let rotateTimer = 0;
  let switchUiTimer = 0;
  let opened = false; // 已經送出「（電話接通）」：這之前麥克風的聲音不送，客戶的開場白才不會被搶話
  let openTimer = 0;
  let active = false;
  let muted = false;
  let voice = '';
  let mic = null;
  let out = null;
  let sources = [];
  let playhead = 0;
  let stopMouthLoop = null;
  let rep = ''; // 業務正在講的這一句
  let lastRep = null; // 上一句業務的話：逐字稿晚到時補進去 { msg, el, raw, at, coachLen }
  let cust = null; // 客戶正在講的這一句 { text, el, start, end }
  let gate = { open: false, lastLoud: 0, pre: [] }; // 麥克風的「有沒有在講話」判斷
  let repIdle = 0; // 業務停下來一小段就先定案這句
  let reviseTimer = 0; // 逐字稿補了尾巴，稍等一下再請教練重看
  let dropStale = false; // 打字打斷客戶後，舊那段回話還在路上的聲音和字幕要丟掉
  let staleTimer = 0;
  let micGen = 0; // 每次開、關麥克風就 +1：晚到的麥克風知道自己已經過期
  // 真人模式（LiveAvatar）：響鈴時就開始連；接通後客戶的聲音交給真人影像講，這裡不自己播
  let face = null;
  let faceOn = false;
  let faceVideo = null;
  let faceAudio = null; // 真人的聲音（LiveKit 傳回來的），喇叭關掉時一起靜音
  let faceMood = null; // 自架真人的表情跟著信任度換（HeyGen 沒有表情）
  let quietTimer = 0; // 萬一沒收到真人「講完了」，估計的時間到了也換成在聽
  let facePhase = 'off'; // 給模式標籤看：waiting 準備中、on 有真人臉、off 用語音
  let faceNote = ''; // 沒有真人臉的原因

  // 算「業務聽到幾成」用的時鐘：自己播用 AudioContext 的時間，真人模式用真人開口的時間（都是秒）
  const clock = () => (faceOn ? performance.now() / 1000 : outCtx().currentTime);

  // 業務講完、逐字稿也停了，就先把這句放進逐字稿（不用等客戶開口），教練和合規檢查可以早點開始
  function commitSoon(ms = 350) {
    clearTimeout(repIdle);
    repIdle = setTimeout(() => { if (rep && !cust && !gate.open) commitRep(); }, ms);
  }

  function toB64(buffer) {
    const bytes = new Uint8Array(buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  // 換連線的那一兩秒：業務的聲音先存著，接上新連線再照順序補送，講的話不會被丟掉
  function send(obj) {
    if (switching && obj.realtimeInput) {
      if (held.length < HOLD_MAX) held.push(obj);
      return;
    }
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }

  function sendTurn(text) {
    send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } });
  }

  function reason(e) {
    const r = e.reason || '';
    if (/quota|exhaust|rate.?limit|exceeded/i.test(r)) return 'Gemini 的用量到上限了，請稍後再試，或到 AI Studio 開啟付費';
    return r ? `Gemini 中斷連線：${r}` : `Gemini 中斷連線（代碼 ${e.code}）`;
  }

  // 伺服器發一張短效通行證（客戶的隱藏設定鎖在裡面），瀏覽器拿它直接連 Gemini。
  // 網路把連線吞掉時不會有任何回應：最多等 LIVE_CONNECT_MS，不然畫面會一直停在「接通中」
  async function open(resume) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), LIVE_CONNECT_MS);
    const slow = () => new Error(`連不上 Gemini（等了 ${LIVE_CONNECT_MS / 1000} 秒沒有回應）`);
    let t;
    try {
      t = await api('/api/live/token', { scenario_id: scenario.id, handle: resume ? handle : '' }, ctrl.signal);
    } catch (e) {
      clearTimeout(timer);
      throw ctrl.signal.aborted ? slow() : e;
    }
    voice = t.voice || voice;
    return new Promise((resolve, reject) => {
      const sock = new WebSocket(`${t.url}?access_token=${encodeURIComponent(t.token)}`);
      sock.binaryType = 'arraybuffer';
      const dec = new TextDecoder();
      let ready = false;
      ctrl.signal.addEventListener('abort', () => {
        if (ready) return;
        sock.onclose = null;
        try { sock.close(); } catch { /* 已經關了 */ }
        reject(slow());
      });
      sock.onopen = () => sock.send(JSON.stringify({ setup: { model: `models/${t.model}` } }));
      sock.onmessage = (e) => {
        let m;
        try { m = JSON.parse(typeof e.data === 'string' ? e.data : dec.decode(e.data)); } catch { return; }
        if (m.setupComplete && !ready) {
          ready = true;
          clearTimeout(timer);
          resolve(sock);
          return;
        }
        if (sock === ws) onMessage(m);
      };
      sock.onclose = (e) => {
        clearTimeout(timer);
        if (!ready) reject(new Error(reason(e)));
        else if (sock === ws) onClosed(e);
      };
    });
  }

  // 還在響鈴，先開好的連線就收到 goAway：還沒開始講，不用接續，直接換一條新的
  function renewPending() {
    const old = ws;
    ws = null; // 舊連線關掉時不會被當成通話中斷線
    try { old?.close(1000, 'renew'); } catch { /* 已經關了 */ }
    handle = '';
    connect();
  }

  function connect() {
    const myGen = gen;
    pending = open(false).then((sock) => {
      if (myGen !== gen) { sock.close(1000); throw new Error('cancelled'); }
      ws = sock;
      return sock;
    });
    // 接聽時再告訴使用者；響鈴時就失敗的，接聽時重連一次
    pending.catch(() => { if (myGen === gen && !active) pending = null; });
  }

  function prepare(s) {
    stop();
    scenario = s;
    handle = '';
    retries = 0;
    voice = '';
    connect();
    const skip = faceSkip(s);
    facePhase = skip ? 'off' : 'waiting';
    faceNote = FACE_SKIP_NOTE[skip] || '';
    if (!skip) openFace(s); // 和 Gemini 的通行證同時要，接起來就看得到人
  }

  function openFace(s) {
    faceVideo = Object.assign(document.createElement('video'), { autoplay: true, playsInline: true, muted: true });
    faceVideo.className = 'face-video';
    // 真人的聲音只從 LiveKit 來：放進頁面（看不到）比較不會被瀏覽器省略，收掉時一起拿走
    const audio = Object.assign(document.createElement('audio'), { autoplay: true, hidden: true, muted: Speaker.off });
    // LiveKit 接上聲音時可能重設 muted：每次開始播都照喇叭的開關再設一次
    const keepMute = () => { audio.muted = Speaker.off; };
    audio.addEventListener('loadedmetadata', keepMute);
    audio.addEventListener('playing', keepMute);
    document.body.appendChild(audio);
    faceAudio = audio;
    faceMood = FaceMood.tracker(s.customer);
    faceMood.update(s.initial_trust ?? 45);
    face = FaceLink.open({
      avatar: s.customer.avatar, expression: faceMood.expression, api, video: faceVideo, audio,
      onStart: faceStarted, onEnd: faceEnded, onFail: dropFace,
      onAudioBlocked: () => toast('瀏覽器擋住了真人的聲音，點一下畫面就會開始播。', 'warn', 6000),
    });
  }

  // 信任度變了：換到另一格才換表情（只有自架真人會真的送出去）
  function mood(trust) {
    const e = face && faceMood ? faceMood.update(trust) : '';
    if (e) face.setExpression(e);
  }

  // 通話畫面：真人影像佔滿舞台；收掉時換回本機的底片、照片或畫的頭像
  function showFace(on) {
    Stage.face(on ? faceVideo : null);
  }

  // 真人連不上或中途斷了：這通電話照常講，客戶的聲音改回這裡自己播。
  // network：是這台電腦連不過去（已經記在這個分頁，接下來的電話先不試）
  function dropFace(why, network = false) {
    const f = face;
    if (!f) return;
    const c = cust;
    const said = c?.start ? (performance.now() / 1000 - c.start) * FaceAudio.BYTES_PER_SEC : 0;
    const wasOn = faceOn;
    face = null;
    faceOn = false;
    facePhase = 'off';
    faceNote = wasOn ? '真人臉斷線了，改用語音' : '真人臉連不上，改用語音';
    f.close();
    showFace(false);
    const tip = network
      ? '<br>可以改用 Edge 開啟，或先關掉 Proxy／VPN 類的擴充功能。這個分頁接下來的電話會直接用語音；要再試，按畫面上方的「再試真人臉」。'
      : '';
    toast(`${esc(why)}${tip}`, 'warn', network ? 12000 : 8000, wasOn ? '真人畫面斷線了，這通改用語音' : '真人模式連不上，這通改用語音');
    showVoiceName();
    if (!c || !c.pcm) return;
    // 這句還沒講完的部分接著在這裡播（時間改用本機的時鐘重算）
    const rest = FaceAudio.pcmTail(c.pcm, said);
    Object.assign(c, { start: 0, end: 0, sent: 0, utt: '', pcm: null });
    if (rest && active) play(rest);
  }

  // 真人開口：從這時候（加上聲音傳過來的時間）算業務聽到多少；用 LiveAvatar 的時間，不用送出的時間
  function faceStarted(id) {
    if (cust && cust.utt === id && !cust.start) {
      cust.start = performance.now() / 1000 + (face?.heardLag ?? FaceAudio.HEARD_LAG_SEC);
      cust.end = cust.start + cust.sent / FaceAudio.BYTES_PER_SEC;
    }
  }

  // 和自己播的時候一樣：真人講完、客戶也沒有下一句，就換成「在聽你說」
  function faceEnded() {
    if (!cust && active && faceOn && !face.busy) setCustomerState('listening');
  }

  // Gemini 這一輪講完：剩下的聲音送給真人、封口
  function faceTurnDone() {
    face.endTurn();
    const c = cust;
    const left = c ? (c.start ? c.end - clock() : c.sent / FaceAudio.BYTES_PER_SEC) : 0;
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => {
      if (!cust && active && faceOn) setCustomerState('listening');
    }, (Math.max(0, left) + 2) * 1000);
  }

  // 接起來到客戶開口要等的事：Gemini 連線（響鈴時就開始連）→ 真人畫面（最多到響鈴後 15 秒）→ Gemini 想開場白。
  // 響鈴時間夠長的話前兩項早就好了，客戶馬上開口；一接起來就要等。每一步都在舞台中間寫出來，業務才知道要等
  async function start() {
    if (!pending || scenario !== state.scenario) prepare(state.scenario);
    active = true;
    muted = false;
    opened = false;
    const myGen = gen;
    outCtx(); // 在使用者按下接聽的這一刻建立，瀏覽器才允許出聲（真人連不上時要改回自己播）
    face?.unlock();
    setCustomerState('connecting');
    Wait.show('接通中，請稍候', '正在連線 AI 客戶…');
    // 麥克風和連線同時開：第一次用時，瀏覽器問權限的視窗在接聽時就跳出來，不會等到客戶開口才跳
    const micOpen = startMic().then(() => false, () => true);
    const faceWait = face ? face.ready.then(() => null, (e) => e) : null;
    try {
      await pending;
      if (!ws || ws.readyState !== WebSocket.OPEN) throw new Error('連線已經斷了');
    } catch (err) {
      if (!active || myGen !== gen) return;
      fallBack(`${esc(err.message)}<br>這通改用一般模式（講完停一下才會送出）`, '即時對話連不上', '即時通話連不上');
      return;
    }
    if (!active || myGen !== gen) return;
    if (faceWait) {
      // 真人畫面還沒好就再等一下（最多到響鈴後 15 秒），客戶的第一句才不會沒有畫面
      Wait.show('接通中，請稍候', '正在準備真人畫面，最多約 15 秒；連不上會自動改用語音');
      const err = await faceWait;
      if (!active || myGen !== gen) return;
      if (err) {
        if (err.network) FaceGate.block(err.message);
        dropFace(err.message || '真人模式連不上', !!err.network);
      } else {
        faceOn = true;
        facePhase = 'on';
        faceNote = '';
        showFace(true);
        if (face.sandbox) toast('測試模式：真人影像大約 1～2 分鐘後結束，之後改用語音。', 'info', 6000);
      }
    }
    sendTurn('（電話接通）');
    opened = true;
    setCustomerState('thinking');
    Wait.show('接通了', '客戶準備開口…');
    clearTimeout(openTimer);
    openTimer = setTimeout(() => { if (active && myGen === gen && !switching) Wait.hide(); }, OPENING_WAIT_MS);
    showVoiceName();
    const micFailed = await micOpen;
    if (myGen !== gen) return;
    setMicUi(mic ? 'live' : 'off');
    if (micFailed) toast('麥克風打不開，請點網址列左邊的圖示允許麥克風，或先用打字。', 'warn', 7000);
  }

  // 連不上或斷線接不回：收掉即時對話，這通改用一般模式（打字和講話都改走 /api/chat）；note 寫在模式標籤上
  function fallBack(html, title, note) {
    stop();
    toast(html, 'warn', 9000, title);
    switchToNormalCall(note);
  }

  function endStale() {
    dropStale = false;
    clearTimeout(staleTimer);
  }

  function onMessage(m) {
    const up = m.sessionResumptionUpdate;
    if (up) {
      canResume = !!up.resumable;
      if (up.resumable && up.newHandle) handle = up.newHandle;
    }
    if (m.goAway) {
      if (active) planRotate(m.goAway.timeLeft);
      else renewPending();
    }
    const sc = m.serverContent;
    if (!sc || !active) return;
    // 打字打斷客戶後，舊那段回話的聲音和字幕還會晚到：等到 interrupted 或 turnComplete 之前都丟掉
    const stale = dropStale;
    if (stale && (sc.interrupted || sc.turnComplete)) endStale();
    if (sc.interrupted && !stale) cut(); // 業務開口了：客戶馬上停
    if (sc.inputTranscription?.text) heardRep(sc.inputTranscription.text);
    if (stale) return;
    (sc.modelTurn?.parts || []).forEach((p) => { if (p.inlineData?.data) play(p.inlineData.data); });
    if (sc.outputTranscription?.text) custSays(sc.outputTranscription.text);
    if (sc.turnComplete) {
      if (faceOn) faceTurnDone();
      custDone(false);
    }
  }

  // 換連線開始：業務的聲音先存著（send 會收進 held）；畫面寫「重新連線中」。
  // 收到預告後主動換的通常一秒內就好，超過 0.8 秒才跳出提示，免得畫面一直閃
  function beginSwitch(sub, quietly) {
    if (!switching) held = [];
    switching = true;
    clearTimeout(switchUiTimer);
    const showIt = () => {
      setCustomerState('reconnecting');
      Wait.show('重新連線中，請稍候', `${sub}。你講的話會先存著，接上後自動補送`);
    };
    if (quietly) switchUiTimer = setTimeout(showIt, 800);
    else showIt();
  }

  // 接上新連線：照順序補送存著的聲音
  function endSwitch() {
    clearTimeout(switchUiTimer);
    switching = false;
    const q = held;
    held = [];
    q.forEach(send);
    Wait.hide();
    setCustomerState(cust ? 'speaking' : 'listening');
  }

  // 雙方都沒在講話：這時候換連線不會切掉任何一句
  function quiet() {
    return !cust && !rep && !gate.open && !sources.length && !(faceOn && face?.busy);
  }

  // Gemini 預告要換連線了（goAway，大約每 10 分鐘一次，timeLeft 像 "50s"）：
  // 趁雙方都沒在講話、Gemini 也沒在想的時候先開好新連線換過去，不等它斷線
  function planRotate(timeLeft) {
    if (rotateTimer || rotating || !handle) return;
    const until = performance.now() + (parseFloat(timeLeft) || 20) * 1000;
    const tick = () => {
      rotateTimer = 0;
      if (!active || switching || !ws) return;
      const late = performance.now() > until - ROTATE_MARGIN_MS;
      if ((canResume && quiet()) || late) {
        rotate();
        return;
      }
      rotateTimer = setTimeout(tick, 250);
    };
    tick();
  }

  function rotate() {
    if (rotating || switching || !active || !handle || !ws) return;
    const myGen = gen;
    const old = ws;
    beginSwitch('Gemini 大約每 10 分鐘會換一次連線', true);
    rotating = open(true).then((sock) => {
      if (myGen !== gen || !active) {
        sock.close(1000);
        return false;
      }
      ws = sock; // 舊連線之後的訊息不再處理
      try { old.close(1000, 'rotate'); } catch { /* 已經關了 */ }
      retries = 0;
      endSwitch();
      return true;
    }, () => {
      // 開不了新的：舊的還在就先用舊的撐著；舊的已經斷了，交給 onClosed 再接一次
      if (myGen === gen && ws === old && old.readyState === WebSocket.OPEN) endSwitch();
      return false;
    }).finally(() => { rotating = null; });
  }

  async function onClosed(e) {
    ws = null;
    clearTimeout(rotateTimer);
    rotateTimer = 0;
    if (!active) {
      // 響鈴時先開好的連線被關了：接聽時重新連
      pending = null;
      handle = '';
      return;
    }
    const myGen = gen;
    if (rotating) {
      if (await rotating) return; // 收到預告後先開的新連線已經接上了
      if (myGen !== gen || !active) return;
    }
    if (handle && retries < 3) {
      retries += 1;
      beginSwitch('剛才斷線了，正在接回同一通電話');
      try {
        const sock = await open(true);
        if (myGen !== gen || !active) { sock.close(1000); return; }
        // 舊連線上客戶講到一半的那句不會有結尾了：先收掉（狀態也換回「在聽你說」）
        if (cust) cut();
        endStale();
        // 有存著的聲音就接著判斷業務講完了沒（補送後還要送「講完了」）；沒有才從頭開始
        if (!held.length) gate = { open: false, lastLoud: 0, pre: [] };
        ws = sock;
        retries = 0;
        endSwitch();
        return;
      } catch { /* 接不回去就改用一般模式 */ }
    }
    if (myGen !== gen || !active) return;
    fallBack(`${esc(reason(e))}<br>接不回去，這通改用一般模式（講完停一下才會送出）`, '通話中斷', '即時通話斷線了');
  }

  function heardRep(t) {
    const now = performance.now();
    const text = liveText(t);
    if (!text.trim()) return;
    if (!switching) Wait.hide(); // 業務已經開口了，不用再等客戶
    // 業務這一刻有沒有在出聲（gate.open 在講完後還會多開 2 秒，不能拿來判斷）
    const talking = now - gate.lastLoud < 400;
    // 1. 剛定案那句的尾巴晚到：接回同一個泡泡（業務正在插話打斷客戶時除外）
    if (!rep && lastRep && now - lastRep.at < 2000 && !(cust && talking)) {
      lastRep.raw += t;
      lastRep.at = now;
      reviseRep(lastRep, liveText(lastRep.raw).trim());
      // 多了幾個字就請教練重看這一句（同一句的信任度變化會取代，不會重複加）
      if (state.coachParallel && lastRep.msg.text.length - lastRep.coachLen >= 3) {
        lastRep.coachLen = lastRep.msg.text.length;
        const turn = lastRep.msg.turn;
        clearTimeout(reviseTimer);
        reviseTimer = setTimeout(() => runObserver(turn), 600);
      }
      return;
    }
    // 2. 客戶已經開始回話才收到這句：另開一個泡泡放在客戶那句前面，不黏到更早的泡泡
    if (!rep && cust && !talking) {
      const e = recordRep(text.trim());
      cust.el.before(e.el);
      lastRep = { ...e, raw: t, at: now, coachLen: e.msg.text.length };
      return;
    }
    // 3. 一般講話和插話
    rep += t;
    showInterim(liveText(rep));
    if (!cust || talking) setCustomerState('listening');
    previewCompliance(liveText(rep));
    if (!gate.open) commitSoon();
  }

  function commitRep() {
    clearTimeout(repIdle);
    const raw = rep;
    const text = liveText(raw).trim();
    rep = '';
    showInterim('');
    if (text) lastRep = { ...recordRep(text), raw, at: performance.now(), coachLen: text.length };
  }

  function custTurn() {
    commitRep();
    if (!cust) {
      cust = { text: '', el: addBubble('customer', '', null, true), start: 0, end: 0 };
      setCustomerState('speaking');
      clearTimeout(openTimer);
      Wait.hide();
    }
    return cust;
  }

  function custSays(t) {
    const c = custTurn();
    c.text += t;
    setBubbleText(c.el, liveText(c.text));
  }

  function custDone(interrupted) {
    const c = cust;
    if (!c) return;
    cust = null;
    let text = liveText(c.text).trim();
    // c.sent：真人模式已經送出的聲音；送了但真人還沒開口，業務一個字都還沒聽到
    if (interrupted && text && (c.start || c.sent)) {
      // 字幕比聲音早到很多：用大約每秒 6 個字估整句要講多久，只留下業務真的聽到的部分
      const chars = [...text];
      const heard = FaceAudio.heardShare(c.start, c.end, clock(), chars.length);
      text = `${chars.slice(0, Math.max(1, Math.round(chars.length * heard))).join('')}…`;
    }
    if (text) {
      state.messages.push({ role: 'customer', text });
      setBubbleText(c.el, text);
    } else {
      c.el.remove();
      updateTurnCount();
    }
    lastRep = null;
    // 教練在業務那句定案時就開始跑；這裡只補看沒看成的句子
    retryCoach();
  }

  function cut() {
    custDone(true);
    stopPlayback();
    setCustomerState('listening');
  }

  // 業務用打字：客戶一樣會被打斷
  function sendText(text) {
    if (!active || switching || !ws || ws.readyState !== WebSocket.OPEN) {
      // 還在接通或正在重新連線：這句先不送，放回輸入框
      if (!$('#textInput').value.trim()) $('#textInput').value = text;
      toast('即時對話還在連線，這句還沒送出，等一下再送。', 'warn', 4000);
      return;
    }
    if (cust) {
      dropStale = true;
      clearTimeout(staleTimer);
      staleTimer = setTimeout(endStale, 3000); // 保險：一直等不到結束訊號，也不會把之後的回話丟掉
    }
    cut();
    commitRep();
    recordRep(text);
    lastRep = null;
    sendTurn(text);
    setCustomerState('thinking');
  }

  function outCtx() {
    if (!out) {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.connect(Speaker.out(ctx));
      out = { ctx, analyser };
    }
    if (out.ctx.state === 'suspended') out.ctx.resume();
    return out.ctx;
  }

  // 客戶的聲音一段一段接著排進去播（24kHz、16-bit PCM）
  function play(b64) {
    const c = custTurn();
    if (faceOn) {
      // 真人模式：聲音交給真人影像（它的聲音從 LiveKit 傳回來），這裡不播也不動嘴巴。
      // 留一份這句的聲音：真人中途斷線時，沒講完的部分改在這裡播
      c.utt = face.speak(b64);
      c.sent = (c.sent || 0) + FaceAudio.b64Bytes(b64);
      (c.pcm ||= []).push(b64);
      if (c.start) c.end = c.start + c.sent / FaceAudio.BYTES_PER_SEC;
      return;
    }
    const ctx = outCtx();
    const bin = atob(b64);
    const n = bin.length >> 1;
    const buffer = ctx.createBuffer(1, n, 24000);
    const ch = buffer.getChannelData(0);
    for (let i = 0; i < n; i += 1) {
      const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      ch[i] = (v >= 0x8000 ? v - 0x10000 : v) / 32768;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(out.analyser);
    const at = Math.max(ctx.currentTime + 0.05, playhead);
    src.start(at);
    playhead = at + buffer.duration;
    if (!c.start) c.start = at;
    c.end = playhead;
    sources.push(src);
    src.onended = () => {
      sources = sources.filter((x) => x !== src);
      if (sources.length) return;
      stopMouth();
      if (!cust && active) setCustomerState('listening');
    };
    if (!stopMouthLoop) stopMouthLoop = animateMouth(out.analyser);
  }

  function stopMouth() {
    if (stopMouthLoop) stopMouthLoop();
    stopMouthLoop = null;
  }

  function stopPlayback() {
    if (faceOn) face.interrupt(); // 真人也馬上閉嘴
    sources.forEach((s) => {
      s.onended = null;
      try { s.stop(); } catch { /* 已經停了 */ }
    });
    sources = [];
    playhead = 0;
    stopMouth();
  }

  async function startMic() {
    const my = ++micGen;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    // 等權限、載入的時候已經掛斷或換了一通：這次拿到的麥克風直接關掉
    const stale = () => my !== micGen || !active;
    let ctx = null;
    try {
      if (stale()) return;
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const url = URL.createObjectURL(new Blob([PCM16_WORKLET], { type: 'text/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      if (stale()) return;
      const node = new AudioWorkletNode(ctx, 'pcm16');
      node.port.onmessage = (e) => micChunk(e.data);
      ctx.createMediaStreamSource(stream).connect(node);
      node.connect(ctx.destination); // 輸出是靜音；接上去瀏覽器才會持續處理
      if (mic) {
        mic.stream.getTracks().forEach((t) => t.stop());
        mic.ctx.close().catch(() => {});
      }
      mic = { stream, ctx };
    } finally {
      if (!mic || mic.stream !== stream) {
        stream.getTracks().forEach((t) => t.stop());
        if (ctx) ctx.close().catch(() => {});
      }
    }
  }

  // 只在有人講話時才送聲音：一直送安靜的聲音，Gemini 會把雜音聽成字（實測憑空聽出「你說什麼」），也白花用量。
  // 講完後多送的 2 秒讓 Gemini 自己判定講完；之後才停送並補一個 audioStreamEnd
  function micChunk(pcm) {
    let sum = 0;
    for (let i = 0; i < pcm.length; i += 1) sum += (pcm[i] / 32768) ** 2;
    const rms = Math.sqrt(sum / pcm.length);
    $('#btnMic').style.setProperty('--lvl', muted ? 0 : Math.min(1, rms * 5).toFixed(3));
    if (!active || !opened) return;
    const now = performance.now();
    if (muted) {
      // 剛講完就按靜音：剩下的 2 秒改送安靜的聲音，Gemini 聽完才會接話
      if (!gate.open) return;
      if (now - gate.lastLoud < VOICE_HANG_MS) {
        sendAudio(new Int16Array(pcm.length));
        return;
      }
      gate.open = false;
      send({ realtimeInput: { audioStreamEnd: true } });
      if (faceOn) face.listen(false);
      commitSoon();
      return;
    }
    if (rms > VOICE_RMS) gate.lastLoud = now;
    if (now - gate.lastLoud < VOICE_HANG_MS) {
      if (!gate.open) {
        gate.open = true;
        gate.pre.forEach(sendAudio); // 補上開口前的一小段，第一個字才不會被吃掉
        gate.pre = [];
        if (faceOn) face.listen(true); // 真人模式：業務開口，真人換成在聽的樣子（它正在講話時不換）
      }
      sendAudio(pcm);
      return;
    }
    if (gate.open) {
      gate.open = false;
      send({ realtimeInput: { audioStreamEnd: true } });
      if (faceOn) face.listen(false); // 業務講完：真人回到平常的樣子，等客戶回話
      commitSoon(); // 客戶沒接話時，也在講完約 2 秒後把這句放進逐字稿
    }
    gate.pre.push(pcm);
    if (gate.pre.length > VOICE_PREROLL) gate.pre.shift();
  }

  function sendAudio(pcm) {
    send({ realtimeInput: { audio: { data: toB64(pcm.buffer), mimeType: 'audio/pcm;rate=16000' } } });
  }

  function stopMic() {
    micGen += 1;
    if (!mic) return;
    mic.stream.getTracks().forEach((t) => t.stop());
    mic.ctx.close().catch(() => {});
    mic = null;
    $('#btnMic').style.setProperty('--lvl', 0);
  }

  function toggleMute() {
    if (!active || !mic) return;
    muted = !muted;
    setMicUi(muted ? 'muted' : 'live');
    // 講完那 2 秒還沒送完就保留，交給 micChunk 補完；沒在講話就清掉開口前的暫存
    if (!gate.open) gate = { open: false, lastLoud: 0, pre: [] };
  }

  function stop() {
    clearTimeout(repIdle);
    clearTimeout(reviseTimer);
    clearTimeout(rotateTimer);
    clearTimeout(switchUiTimer);
    clearTimeout(openTimer);
    rotateTimer = 0;
    switching = false;
    held = [];
    canResume = false;
    opened = false;
    Wait.hide();
    endStale();
    gen += 1;
    const wasActive = active;
    active = false;
    if (wasActive) {
      custDone(true);
      commitRep();
    }
    cust = null;
    rep = '';
    lastRep = null;
    gate = { open: false, lastLoud: 0, pre: [] };
    stopPlayback();
    clearTimeout(quietTimer);
    if (face) face.close(); // 收掉真人畫面（伺服器會請 LiveAvatar 或自架引擎結束）
    face = null;
    faceOn = false;
    faceMood = null;
    faceAudio = null; // FaceLink 收掉時會把它從頁面拿走
    showFace(false);
    stopMic();
    const sock = ws;
    ws = null;
    pending = null;
    if (sock) {
      try { sock.close(1000, 'end'); } catch { /* 已經關了 */ }
    }
    setMicUi('off');
  }

  // 真人的小標籤：HeyGen 顯示臉孔的名字，自架的就寫「真人（自架）」
  function faceTag() {
    if (!faceOn || !face) return '';
    if (face.selfhost) return ' · 真人（自架）';
    return face.name ? ` · 真人 ${face.name}` : '';
  }

  // 喇叭開關：真人的聲音跟著靜音（自己播的聲音由 Speaker 的音量節點處理）
  function speaker(off) {
    if (faceAudio) faceAudio.muted = off;
  }

  return {
    prepare, start, stop, toggleMute, mood, speaker,
    send: sendText,
    get voiceName() { return `Gemini Live · ${voice || '預設聲音'}${faceTag()}`; },
    get faceState() { return { phase: facePhase, note: faceNote }; },
  };
})();

// ------------------------------------------------------------------ 合規禁語即時偵測（示範清單，待法遵確認）

const RULES = [
  { re: /保證(會)?(獲利|賺錢|賺|收益|報酬|回本|會漲|漲|配息|不虧|不會虧)/g, issue: '保證獲利或報酬' },
  { re: /(穩賺不賠|只賺不賠|穩賺|包賺|必賺|穩穩賺|穩賠不了)/g, issue: '穩賺不賠類誇大用語' },
  { re: /一定(會)?(賺|漲|回來|回本|獲利)/g, issue: '保證會漲' },
  { re: /(不會|不可能)(虧|賠)/g, issue: '保證不會虧損', questionGuard: true },
  { re: /(零風險|沒有風險|無風險|沒什麼風險|沒啥風險)/g, issue: '淡化或否認投資風險' },
  { re: /(跟|和|像|比)定存(一樣|還|更)?(安全|穩|保險)/g, issue: '拿定存比擬投資商品' },
  { re: /明牌/g, issue: '報明牌' },
  { re: /退(佣|傭)/g, issue: '私下退佣' },
  { re: /(代操|全權(交給|委託)我|帳戶借我|密碼給我)/g, issue: '代客操作或保管帳戶' },
  // FCN 禁語（使用單位的「FCN 禁語.評分表.xlsx」，和 server.py 的 FCN_BANNED 同一份）裡字面抓得到的說法；要看意思的交給 AI 教練
  { re: /很穩(?![健重定當])/g, issue: '保證保本' },
  { re: /(不會|不可能)(跌破|破底|倒閉|倒)/g, issue: '保證不會跌破或倒閉', questionGuard: true },
  { re: /(穩穩(的)?領|領高配息)/g, issue: '票息誤導' },
  { re: /一定(會|有|可以)?(配息|領得到|領到)/g, issue: '保證配息' },
  { re: /比定存(利息)?(還|更)?(高|好|多|划算)/g, issue: '拿定存比擬投資商品' },
  { re: /KI\s*(只)?是(個)?形式/gi, issue: '隱匿風險' },
  { re: /(質借|借錢|貸款)(來|去)?(買|投資|加碼|申購)/g, issue: '鼓勵舉債投資' },
  { re: /(額度(就)?(快|快要)(沒|滿|賣完)|不買(就|很|會)?(可惜|後悔))/g, issue: '壓力成交' },
  { re: /(獨家(販)?賣|獨賣(?![出掉]))/g, issue: '不實宣傳' },
  { re: /(接(到)?股票(也)?沒(關係|差)|(當作|當成|就當)(是)?低價買)/g, issue: '淡化承接股票風險' },
  { re: /(很快就\s*(會)?\s*KO|放不到到期)/gi, issue: '誤導提前出場機制' },
  { re: /直接簽(名|一簽|字)?就好/g, issue: '迴避產品條件變動' },
];
const NEGATION = /[不沒無別勿免莫]|禁止|避免/;

function clauseBefore(text, idx) {
  return text.slice(Math.max(0, idx - 6), idx).split(/[,，。.!！?？;；\s]/).pop();
}

function sentenceAt(text, idx, len) {
  const stop = /[。！？!?；;\n]/;
  let s = idx;
  while (s > 0 && !stop.test(text[s - 1]) && idx - s < 30) s -= 1;
  let e = idx + len;
  while (e < text.length && !stop.test(text[e]) && e - idx < 40) e += 1;
  return text.slice(s, e).trim();
}

function checkCompliance(text) {
  const hits = [];
  const seen = new Set();
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(text))) {
      const clause = clauseBefore(text, m.index);
      if (rule.questionGuard && /會$/.test(clause)) continue; // 「會不會虧」是問句
      if (NEGATION.test(clause)) continue; // 「不能保證獲利」「沒有明牌」是正確說法
      if (seen.has(m[0])) continue;
      seen.add(m[0]);
      hits.push({ word: m[0], issue: rule.issue, quote: sentenceAt(text, m.index, m[0].length) });
    }
  }
  return hits;
}

function highlight(text, hits) {
  if (!hits?.length) return esc(text);
  const re = new RegExp([...new Set(hits.map((h) => h.word))].sort((a, b) => b.length - a.length).map(escapeRe).join('|'), 'g');
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index)) + `<mark class="bad">${esc(m[0])}</mark>`;
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

// ------------------------------------------------------------------ 對話泡泡

function bubbleHTML(role, text, hits, scenario = state.scenario) {
  const flagged = hits?.length;
  const flag = flagged ? `<div class="flag-tag">${icon('alert')}合規警示：${esc(hits.map((h) => h.issue).join('、'))}</div>` : '';
  if (role === 'customer') {
    return `<div class="msg customer"><div class="msg-head"><div class="msg-av">${avatarSVG(scenario.customer.avatar)}</div>${esc(scenario.customer.name)}</div><div class="txt">${highlight(text, hits)}</div></div>`;
  }
  return `<div class="msg rep${flagged ? ' flagged' : ''}"><div class="bubble"><span class="txt">${highlight(text, hits)}</span></div>${flag}</div>`;
}

// 使用者往上捲在看舊的內容時，不要硬把畫面拉回底部
function nearBottom(box) {
  return box.scrollHeight - box.scrollTop - box.clientHeight < 120;
}

function addBubble(role, text, hits, typing = false) {
  const box = $('#transcript');
  const near = nearBottom(box);
  box.insertAdjacentHTML('beforeend', bubbleHTML(role, text, hits));
  const el = box.lastElementChild;
  if (typing) el.querySelector('.txt').innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
  if (near || role === 'rep') box.scrollTop = box.scrollHeight;
  updateTurnCount();
  return el;
}

function setBubbleText(el, text) {
  const box = $('#transcript');
  const near = nearBottom(box);
  el.querySelector('.txt').textContent = text;
  if (near) box.scrollTop = box.scrollHeight;
}

function updateTurnCount() {
  $('#turnCount').textContent = String($('#transcript').children.length || '');
}

// 畫面左下的字幕串（像直播的留言）：最近幾句對話，夾著教練提示和合規警示，舊的往上淡出。
// 對話直接看逐字稿的變化來更新（客戶正在講的那句會在原地長出來）；提示接在當下最後一句後面，
// 合規警示接在它說的那句業務的話後面。點對話打開完整逐字稿，點提示或警示打開教練面板
const Feed = (() => {
  const MAX = 6;
  const rows = new WeakMap(); // 逐字稿的泡泡 → 字幕串的那一行
  const repEls = new Map(); // 業務的第幾句 → 它的泡泡（合規警示要接在後面）
  let notes = []; // { kind: 'tip'|'alert', el, after: 泡泡｜null（最前面）, pending: 還在講、泡泡還沒出來 }

  function reset() {
    notes = [];
    repEls.clear();
    render();
  }

  // after：不給＝接在現在最後一句後面；'pending'＝業務還在講，等那句出來再接上；泡泡＝接在那句後面
  function add(kind, text, after) {
    const box = $('#transcript');
    const el = document.createElement('div');
    el.className = `feed-item note ${kind}`;
    const label = kind === 'alert' ? `${icon('alert')}合規` : `${icon('bulb')}教練`;
    el.innerHTML = `<div class="clip"><div><span class="who">${label}</span><span class="txt">${esc(text)}</span></div></div>`;
    const pending = after === 'pending';
    notes.push({ kind, el, pending, after: pending ? null : after === undefined ? box.lastElementChild : after });
    render();
  }

  // 業務那句定案了：還在等的合規警示接到這句後面
  function claim(el) {
    notes.forEach((n) => {
      if (!n.pending) return;
      n.pending = false;
      n.after = el;
    });
  }

  // 業務的泡泡（即時對話的逐字稿補字時會換成新的）
  function bind(turn, el, old = null) {
    repEls.set(turn, el);
    if (old) notes.forEach((n) => { if (n.after === old) n.after = el; });
  }

  function row(m) {
    let el = rows.get(m);
    if (!el) {
      el = document.createElement('div');
      rows.set(m, el);
    }
    const rep = m.classList.contains('rep');
    el.className = `feed-item ${rep ? 'rep' : 'customer'}${m.classList.contains('flagged') ? ' flagged' : ''}`;
    // 泡泡裡的字已經跳脫過（禁語的 <mark> 和「…」的點點照樣帶過來）
    const who = rep ? '你' : esc(state.scenario?.customer.name || '客戶');
    const html = `<div class="clip"><div><span class="who">${who}</span><span class="txt">${m.querySelector('.txt')?.innerHTML ?? ''}</span></div></div>`;
    if (el.cached !== html) {
      el.innerHTML = html;
      el.cached = html;
    }
    return el;
  }

  function render() {
    const list = $('#feedList');
    const exam = state.mode === 'exam'; // 考核：提示和警示一律不顯示
    const shown = (n) => !exam && !n.pending;
    const msgs = [...$('#transcript').children];
    const tail = msgs.slice(-MAX);
    const seq = msgs.length <= MAX ? notes.filter((n) => shown(n) && n.after === null).map((n) => n.el) : [];
    tail.forEach((m) => {
      seq.push(row(m));
      notes.forEach((n) => { if (shown(n) && n.after === m) seq.push(n.el); });
    });
    if (!exam) notes.forEach((n) => { if (n.pending) seq.push(n.el); });
    const want = seq.slice(-MAX);
    // 已經在畫面上的不搬動（搬動會重播滑入動畫），只拿掉舊的、把新的插到對的位置
    const keep = new Set(want);
    [...list.children].forEach((el) => { if (!keep.has(el)) el.remove(); });
    want.forEach((el, i) => {
      if (el.parentNode === list) return;
      const next = want.slice(i + 1).find((x) => x.parentNode === list);
      list.insertBefore(el, next || null);
    });
    want.forEach((el, i) => el.style.setProperty('--age', String(want.length - 1 - i)));
    // 放不下時，最上面那句淡出去
    const feed = $('#liveFeed');
    feed.classList.toggle('clipped', list.getBoundingClientRect().top < feed.getBoundingClientRect().top - 1);
  }

  // 同一輪的變化會合併成一次通知；不用 requestAnimationFrame，分頁在背景時也會跟上。
  // 泡泡被拿掉（例如客戶那句是空的）：接在它後面的提示改接到前一句
  new MutationObserver((records) => {
    records.forEach((r) => r.removedNodes.forEach((node) => {
      if (node.isConnected) return; // 只是換位置
      const prev = r.previousSibling?.isConnected ? r.previousSibling : null;
      notes.forEach((n) => { if (n.after === node) n.after = prev; });
    }));
    render();
  }).observe($('#transcript'), { childList: true, subtree: true, characterData: true });
  $('#liveFeed').addEventListener('click', (e) => {
    if (!e.target.closest('.feed-item, .interim')) return;
    Sheet.open(e.target.closest('.note') ? 'coach' : 'transcript');
  });

  return { reset, add, claim, bind, render, rep: (turn) => repEls.get(turn) || null };
})();

// ------------------------------------------------------------------ 教練面板

function renderChecklist(newly = []) {
  const items = state.scenario.checklist;
  const done = items.filter((c) => state.checklist[c.id]).length;
  $('#checklist').innerHTML = items.map((c) =>
    `<li class="${state.checklist[c.id] ? 'done' : ''}${newly.includes(c.id) ? ' pop' : ''}" title="${esc(c.hint || '')}"><span class="ck">${icon('check')}</span>${esc(c.label)}</li>`).join('');
  $('#checkCount').textContent = `${done} / ${items.length}`;
  $('#checkBar').style.width = `${items.length ? (done / items.length) * 100 : 0}%`;
  railCheckLabel();
}

// 右邊「清單」按鈕上的進度；考核時不透露
function railCheckLabel() {
  const items = state.scenario?.checklist || [];
  const done = items.filter((c) => state.checklist[c.id]).length;
  $('#railCheckLabel').textContent = items.length && state.mode !== 'exam' ? `${done}/${items.length}` : '清單';
}

let newestAlert = null;

function renderAlerts() {
  const list = $('#alerts');
  $('#alertCount').textContent = state.alerts.length ? `${state.alerts.length} 則` : '';
  if (!state.alerts.length) {
    list.innerHTML = '<li class="empty">目前沒有違規用語</li>';
    return;
  }
  list.innerHTML = state.alerts.slice().reverse().map((a) =>
    `<li${a === newestAlert ? ' class="new"' : ''}><b>${esc(a.issue)}</b>「${esc(a.quote)}」<small>${esc(a.source)}</small></li>`).join('');
}

// 同一句（或一句包含另一句）只留一則，問題用「、」接起來，數字才會跟泡泡對得上
function addAlert(quote, issue, source) {
  const key = normKey(quote);
  if (!key) return false;
  const old = state.alerts.find((a) => {
    const k = normKey(a.quote);
    return k === key || (k.length >= 6 && key.length >= 6 && (k.includes(key) || key.includes(k)));
  });
  if (old) {
    const longer = key.length > normKey(old.quote).length;
    if (longer) old.quote = quote;
    // 同一句已經有警示時，AI 教練比較長的說明就不再接上去，免得一長串看不完
    if (old.issue.split('、').includes(issue) || source === 'AI 教練') {
      if (longer) renderAlerts();
      return false;
    }
    old.issue += `、${issue}`;
    newestAlert = old;
    renderAlerts();
    return true;
  }
  const a = { quote, issue, source };
  state.alerts.push(a);
  newestAlert = a;
  renderAlerts();
  return true;
}

// 教練提示和合規警示：出現在左下的字幕串裡，也全部記在面板的「教練提示」裡。
// 面板沒開在教練那頁時，右邊的「教練」按鈕顯示幾則沒看過
const Tips = (() => {
  let log = [];
  let unread = 0;
  let unreadAlert = false;
  let last = '';

  function reset() {
    log = [];
    unread = 0;
    unreadAlert = false;
    last = '';
    Feed.reset();
    render();
    badge();
  }

  // text 是純文字（這裡會跳脫）；after 見 Feed.add
  function push(kind, text, title, after) {
    const secs = Math.max(0, Math.floor((Date.now() - state.startedAt) / 1000));
    log.push({ kind, text, title, secs });
    render();
    Feed.add(kind, text, after);
    $('#tipLive').textContent = `${title}：${text}`; // 給報讀軟體
    if (!Sheet.showing('coach')) {
      unread += 1;
      unreadAlert = unreadAlert || kind === 'alert';
    }
    badge();
  }

  // 提示接在它看的那句業務的話後面（找不到就接在最後）
  function tip(text, after) {
    const t = String(text ?? '').trim();
    if (!t || t === last) return;
    last = t;
    push('tip', t, '教練提示', after);
  }

  function alert(text, title, after) {
    push('alert', text, title, after);
  }

  function seen() {
    unread = 0;
    unreadAlert = false;
    badge();
  }

  function badge() {
    const b = $('#coachBadge');
    b.textContent = unread ? String(Math.min(unread, 99)) : '';
    b.classList.toggle('alert', unreadAlert);
    $('#railCoach').setAttribute('aria-label', unread ? `教練，${unread} 則新提示` : '教練');
  }

  function render() {
    $('#tipCount').textContent = log.length ? `${log.length} 則` : '';
    $('#coachLog').innerHTML = log.length ? log.slice().reverse().map((x) =>
      `<li class="${x.kind}">${icon(x.kind === 'alert' ? 'alert' : 'bulb')}<div><small>${mmss(x.secs)} · ${esc(x.title)}</small>${esc(x.text)}</div></li>`).join('')
      : '<li class="empty">教練的提示會出現在這裡</li>';
  }

  return { reset, tip, alert, seen };
})();

function setTip(text, after) {
  Tips.tip(text, after);
}

// 教練正在看幾輪：大於 0 時右邊的「教練」按鈕外圈會轉
function setCoachBusy(d) {
  state.coachBusy = d === 0 ? 0 : Math.max(0, state.coachBusy + d);
  $('#railCoach').classList.toggle('busy', state.coachBusy > 0);
}

// 面板：教練（提示紀錄、檢核清單、合規警示）和逐字稿。手機從下面拉上來，桌機固定在右邊、可以收起來（記住開或關）
const Sheet = (() => {
  const KEY = 'aicoach.callPanel';
  const wide = window.matchMedia('(min-width: 900px)');
  const root = $('#callRoot');
  const sheet = $('#coachPanel');
  let tab = 'coach';
  let opener = null;

  const isOpen = () => root.classList.contains('sheet-open');
  const showing = (t) => isOpen() && tab === t;

  function select(t) {
    tab = t;
    $$('.sheet-tabs [role="tab"]').forEach((b) => {
      const on = b.dataset.tab === t;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    $$('.sheet-pane').forEach((p) => { p.hidden = p.dataset.pane !== t; });
    if (t === 'transcript') {
      const box = $('#transcript');
      box.scrollTop = box.scrollHeight;
    }
    sync();
  }

  // 右邊按鈕的亮暗跟著面板；教練那頁開著就算看過了
  function sync() {
    const open = isOpen();
    if (open && tab === 'coach') Tips.seen();
    $$('.rail-btn[data-sheet]').forEach((b) => {
      const t = b.dataset.sheet === 'transcript' ? 'transcript' : 'coach';
      b.setAttribute('aria-expanded', String(open && tab === t));
      b.classList.toggle('on', open && tab === t && b.dataset.sheet !== 'check');
    });
    document.body.classList.toggle('call-panel', open && wide.matches);
  }

  function remember() {
    if (!wide.matches) return;
    try { localStorage.setItem(KEY, isOpen() ? tab : ''); } catch { /* 存不了就只記這次 */ }
  }

  function open(t) {
    if (!isOpen()) opener = document.activeElement;
    root.classList.add('sheet-open');
    select(t === 'check' ? 'coach' : t);
    if (t === 'check') $('#paneCoach').scrollTop = $('#checkSec').offsetTop - 8;
    remember();
    if (!wide.matches) $('#btnSheetClose').focus({ preventScroll: true });
  }

  function close() {
    if (!isOpen()) return;
    root.classList.remove('sheet-open');
    sheet.style.removeProperty('--drag');
    sync();
    remember();
    const back = opener;
    opener = null;
    if (!wide.matches && back?.isConnected && back.offsetParent !== null) back.focus({ preventScroll: true });
  }

  // 每通電話開始：手機一律收著；桌機照上次（第一次用：夠寬就打開）
  function reset() {
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch { /* 讀不到就用預設 */ }
    const want = wide.matches ? (saved === null ? (window.innerWidth >= 1200 ? 'coach' : '') : saved) : '';
    root.classList.toggle('sheet-open', !!want);
    sheet.style.removeProperty('--drag');
    $('#paneCoach').scrollTop = 0;
    select(want === 'transcript' ? 'transcript' : 'coach');
  }

  $$('.rail-btn[data-sheet]').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.sheet;
    if (t !== 'check' && showing(t)) close();
    else open(t);
  }));
  $$('.sheet-tabs [role="tab"]').forEach((b) => b.addEventListener('click', () => {
    select(b.dataset.tab);
    remember();
  }));
  $('.sheet-tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const next = tab === 'coach' ? 'transcript' : 'coach';
    select(next);
    remember();
    $(`.sheet-tabs [data-tab="${next}"]`).focus();
  });
  $('#btnSheetClose').addEventListener('click', close);
  $('#sheetBackdrop').addEventListener('click', close);
  wide.addEventListener('change', () => {
    // 從桌機縮成手機寬：不要突然蓋住畫面
    if (!wide.matches) root.classList.remove('sheet-open');
    sync();
  });

  // 手機：拉著上面的小橫條往下拖就收起來
  const grip = $('#sheetGrip');
  let y0 = null;
  grip.addEventListener('pointerdown', (e) => {
    y0 = e.clientY;
    grip.setPointerCapture(e.pointerId);
    sheet.classList.add('dragging');
  });
  grip.addEventListener('pointermove', (e) => {
    if (y0 !== null) sheet.style.setProperty('--drag', `${Math.max(0, e.clientY - y0)}px`);
  });
  const drop = (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0;
    y0 = null;
    sheet.classList.remove('dragging');
    sheet.style.removeProperty('--drag');
    if (dy > 80) close();
  };
  grip.addEventListener('pointerup', drop);
  grip.addEventListener('pointercancel', drop);

  return { open, close, reset, showing, get isOpen() { return isOpen(); } };
})();

function abortCoach() {
  state.coachCtrls.forEach((c) => c.abort());
  state.coachCtrls.clear();
}

// 每句業務發言的教練紀錄（beginSession 重設）。turn 是業務的第幾句
function newCoach() {
  return {
    seq: 0, // 每送一次教練就 +1，用來分先後
    latest: {}, // turn → 這句最新一次送出的編號
    applied: {}, // turn → 已經套用的是第幾次送出的結果
    span: {}, // turn → 最近一次從第幾句一起看到這句
    owner: {}, // turn → 評過了，算在哪一句的結果裡（一起看的都記在最後那句）
    delta: {}, // turn → 這組實際加減的信任度（超過 0～100 被截掉的不算）
    ticks: {}, // turn → 這組打的勾
    missed: new Set(), // 最新一次沒看成、要補看的句子
    retried: new Set(), // 已經補看過一次的句子
  };
}

// 還在跑的教練有沒有涵蓋第 k 句
function coachFlying(k) {
  return [...state.coachCtrls].some((c) => c.from <= k && k <= c.turn);
}

// 這次從第幾句一起看到 turn：重看沿用上次的範圍；第一次看就往前帶上還沒評過、也沒在跑的，最多 3 句
function coachSpan(turn) {
  const c = state.coach;
  const again = c.owner[turn] === turn || [...state.coachCtrls].some((x) => x.turn === turn);
  if (again && c.span[turn]) return c.span[turn];
  let from = turn;
  while (turn - from < 2 && from > 1 && !c.owner[from - 1] && !coachFlying(from - 1)) from -= 1;
  return from;
}

// 補看沒看成的句子（雲端模型用；每句只補一次）。還是沒看成的，由業務下一句一起帶上
function retryCoach() {
  if (state.ended || !state.coachParallel) return;
  const c = state.coach;
  for (let k = state.repTurn; k >= 1; k -= 1) {
    const need = c.missed.has(k) || (!c.latest[k] && !c.owner[k]);
    if (!need || c.retried.has(k) || coachFlying(k)) continue;
    for (let j = coachSpan(k); j <= k; j += 1) c.retried.add(j);
    runObserver(k);
  }
}

let trustDeltaTimer = 0;
function setTrust(value, instant = false) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const prev = state.trust;
  state.trust = v;
  LiveCall.mood(v); // 自架真人：表情跟著信任度
  const fill = $('#trustFill');
  fill.style.width = `${v}%`;
  fill.className = `trust-fill ${v < 35 ? 'low' : v < 65 ? 'mid' : 'high'}`;
  $('#trustLabel').textContent = v < 30 ? '不太信任你' : v < 50 ? '半信半疑' : v < 70 ? '開始放心了' : v < 85 ? '滿信任你的' : '非常信任你';
  const em = $('#trustDelta');
  const delta = v - prev;
  if (!instant && delta) {
    em.textContent = `${delta > 0 ? '+' : ''}${delta}`;
    em.className = `trust-delta ${delta > 0 ? 'up' : 'down'}`;
    clearTimeout(trustDeltaTimer);
    trustDeltaTimer = setTimeout(() => { em.className = 'trust-delta'; }, 2600);
  }
  animateNumber($('#trustVal'), instant ? v : prev, v, instant ? 0 : 600);
}

function setMode(mode) {
  state.mode = mode;
  $$('#modeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('#view-call').classList.toggle('exam-on', mode === 'exam');
  $('#coachPanel').classList.toggle('exam', mode === 'exam');
  $('#paneCoach').scrollTop = 0; // 考核的遮罩從最上面蓋起
  if (state.scenario) railCheckLabel();
  Feed.render();
}

function renderChips() {
  const lines = state.scenario.demo_lines || [];
  $('#chips').innerHTML = `<div class="menu-title">點一下直接送出（紅點是違規示範）</div>${lines.map((l, i) =>
    `<button class="menu-item${checkCompliance(l).length ? ' bad' : ''}" type="button" data-i="${i}"><span class="d"></span>${esc(l)}</button>`).join('')}`;
  $$('#chips .menu-item').forEach((c) => c.addEventListener('click', () => {
    $('#chips').classList.add('hidden');
    Mic.stop();
    sendRep(lines[Number(c.dataset.i)]);
  }));
  $('#btnChips').style.display = lines.length ? '' : 'none';
}

// ------------------------------------------------------------------ 通話流程

function startCall(id) {
  if (!leaveCallIfNeeded()) return;
  const s = state.scenarios.find((x) => x.id === id);
  if (!s) {
    toast('這個情境已經被刪除了', 'warn');
    return;
  }
  state.scenario = s;
  if (!state.providerReady) toast(`AI 大腦還沒就緒：${esc($('#providerMsg').textContent)}`, 'warn', 5000);
  const outgoing = s.call_direction === 'outgoing';
  $('#phoneAvatarBox').innerHTML = avatarSVG(s.customer.avatar);
  ringPhoto(s);
  $('#phoneName').textContent = s.customer.name;
  $('#phoneScn').textContent = s.title;
  // 接聽前就看得到這通要賣什麼、任務是什麼（原本要接通後到教練面板最下面點開才有）
  [['#phoneProduct', s.product], ['#phoneTask', s.learner_task]].forEach(([sel, v]) => {
    $(sel).textContent = v || '';
    $(sel).parentElement.hidden = !v;
  });
  $('#phoneMode').textContent = callPlan(s);
  $('#phoneStatus').textContent = outgoing ? `準備撥給${s.customer.name}` : '來電中…';
  $('#acceptLabel').textContent = outgoing ? '撥出' : '接聽';
  openCallOverlay();
  if (!outgoing) Ring.start('incoming');
  state.liveCall = state.live;
  if (state.liveCall) {
    LiveCall.prepare(s);
    return;
  }
  api('/api/warmup', {}).catch(() => {});
  loadTts().then((t) => {
    if (!t || t.provider === 'browser' || state.scenario !== s) return;
    ServerVoice.configure(s.customer);
    ServerVoice.preload(s.opening_line);
  });
}

// 來電畫面：這位客戶在 face/ 有照片就換上（背景也鋪一層模糊的）；順便先確認接通後的畫面要用什麼
function ringPhoto(s) {
  const ov = $('#callOverlay');
  ov.classList.remove('has-photo');
  Stage.probe(s.customer.avatar).then((f) => {
    if (state.scenario !== s || !f.photo) return;
    $('#phoneAvatarBox').innerHTML = `<img src="${esc(f.photo)}" alt="">`;
    ov.style.setProperty('--ring-photo', `url("${f.photo}")`);
    ov.classList.add('has-photo');
  });
}

// 來電視窗開著時：背後的畫面不能操作，焦點在視窗裡；關掉後焦點回到原本的位置
let callFocusBack = null;
let dialGen = 0; // 按「取消」就 +1，還在撥號的那次就不會接通

function openCallOverlay() {
  const ov = $('#callOverlay');
  if (ov.classList.contains('hidden')) callFocusBack = document.activeElement;
  dialGen += 1;
  ov.classList.remove('hidden', 'dialing');
  $('#btnAccept').disabled = false;
  $('#app').inert = true;
  $('#btnAccept').focus();
}

function closeCallOverlay(restore) {
  $('#callOverlay').classList.add('hidden');
  $('#app').inert = false;
  const el = callFocusBack;
  callFocusBack = null;
  if (restore && el?.isConnected && el.offsetParent !== null) el.focus();
  else if ($('#callOverlay').contains(document.activeElement)) document.activeElement.blur();
}

$('#btnAccept').addEventListener('click', async () => {
  const btn = $('#btnAccept');
  if (btn.disabled) return;
  const g = ++dialGen;
  const alive = () => g === dialGen && !$('#callOverlay').classList.contains('hidden');
  ServerVoice.unlock();
  Ring.stop();
  const s = state.scenario;
  if (s.call_direction === 'outgoing') {
    btn.disabled = true; // 撥號中不能再按一次
    $('#btnDecline').focus();
    $('#callOverlay').classList.add('dialing');
    $('#phoneStatus').textContent = '撥號中…';
    Ring.start('ringback');
    await sleep(2800);
    if (!alive()) return;
    Ring.stop();
    $('#phoneStatus').textContent = '已接通';
    await sleep(350);
    if (!alive()) return;
  }
  closeCallOverlay(false);
  beginSession();
});

$('#btnDecline').addEventListener('click', () => {
  dialGen += 1;
  Ring.stop();
  LiveCall.stop();
  closeCallOverlay(true);
});

// 來電視窗：Tab 只在兩個按鈕之間移動，Esc 等於取消
document.addEventListener('keydown', (e) => {
  const ov = $('#callOverlay');
  if (ov.classList.contains('hidden')) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    $('#btnDecline').click();
    return;
  }
  if (e.key !== 'Tab') return;
  const items = $$('button:not([disabled])', ov);
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement);
  items[e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length].focus();
});

function beginSession() {
  const s = state.scenario;
  Object.assign(state, {
    messages: [], checklist: {}, alerts: [], ended: false, startedAt: Date.now(), partial: null,
    repTurn: 0, coach: newCoach(), evalPending: false, fallbackNoted: false, callNote: '',
  });
  state.hitWords.clear();
  updatePlanTag();
  newestAlert = null;
  setCoachBusy(0);
  state.trust = s.initial_trust ?? 45;
  $('#callTitle').textContent = s.title;
  const me = state.rep ? ` · 你是${state.rep.title}${state.rep.address}` : '';
  $('#callSub').textContent = `${s.call_direction === 'outgoing' ? '由你撥出' : '客戶來電'} · ${s.product}${me}`;
  $('#custName').textContent = s.customer.name;
  Stage.set(s.customer.avatar);
  Speaker.set(false);
  $$('#modeSeg button').forEach((b) => { b.disabled = false; });
  $('#custProfile').innerHTML = [
    ['年齡', `${s.customer.age} 歲`],
    ['職業', s.customer.job],
    ['商品', s.product],
    ['背景', s.customer.summary],
  ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  $('#taskText').textContent = s.learner_task;
  $('#voiceName').textContent = '';
  $('#transcript').innerHTML = '';
  $('#interim').textContent = '';
  updateTurnCount();
  renderChecklist();
  renderAlerts();
  setTrust(state.trust, true);
  renderChips();
  setMode(state.mode);
  setComposer(true);
  show('call');
  setNav('home');
  startTimer();
  Sheet.reset();
  Tips.reset();
  Tips.tip(s.first_tip || '先同理客戶的情緒，再開始了解需求。');

  setCallMode();
  setMicUi('off');
  if (state.liveCall) {
    $('#micState').textContent = ''; // 接通、開好麥克風之後才顯示麥克風狀態
    $('#avatarStage').classList.add('audio-live');
    showVoiceName();
    LiveCall.start();
    return;
  }
  startNormalCall();
}

// 即時對話一直開著麥克風、隨時可以插話；一般模式是講完停頓才送出
function setCallMode() {
  $('#autoListen').closest('.switch').classList.toggle('hidden', state.liveCall);
  $('#micHint').textContent = state.liveCall ? '建議戴耳機' : '停頓 1.5 秒自動送出 · 建議戴耳機';
  $('#btnMic').title = state.liveCall ? '點一下靜音（空白鍵）' : '點一下開始說話（空白鍵）';
}

// 輸入框、麥克風和示範句：通話掛斷後就關掉
function setComposer(on) {
  ['#textInput', '#btnSend', '#btnMic', '#btnChips'].forEach((s) => { $(s).disabled = !on; });
}

// 一般模式：瀏覽器聽業務的話，客戶經由 /api/chat 回話再念出來。還沒開口的通話由客戶先說開場白
function startNormalCall() {
  const s = state.scenario;
  state.ttsBroken = false;
  Speech.use(state.tts && state.tts.provider !== 'browser' ? 'server' : 'browser');
  if (!Speech.configure(s.customer)) toast('找不到台灣中文語音，建議改用 Edge 開啟，或到「管理 → 系統設定」換成付費的語音服務。', 'warn', 6000);
  showVoiceName();

  const last = state.messages[state.messages.length - 1];
  if (last) {
    // 中途換過來的：業務剛說完就讓客戶接著回，不然換業務說
    if (last.role === 'rep') streamCustomer();
    else onCustomerDone();
    return;
  }
  const text = s.opening_line;
  addBubble('customer', text);
  state.messages.push({ role: 'customer', text });
  setCustomerState('speaking');
  Speech.say(text, onCustomerDone);
}

// 即時對話連不上或斷線接不回：這通改用一般模式繼續（note：換過來的原因，寫在模式標籤上）
function switchToNormalCall(note = '') {
  if (state.ended || !state.liveCall) return;
  state.liveCall = false;
  state.callNote = note;
  setCallMode();
  setMicUi('off');
  api('/api/warmup', {}).catch(() => {});
  startNormalCall();
}

function onCustomerDone() {
  if (state.ended) return;
  setCustomerState('idle');
  const typing = document.activeElement === $('#textInput') || $('#textInput').value.trim();
  if ($('#autoListen').checked && Mic.supported() && !typing) Mic.start();
}

// 業務插話：保留客戶已說出口的部分，停止語音與串流
function interruptCustomer() {
  const p = state.partial;
  if (p && !p.consumed) {
    p.consumed = true;
    const t = cleanReply(p.text).trim();
    if (t) {
      state.messages.push({ role: 'customer', text: `${t}…` });
      setBubbleText(p.bubble, `${t}…`);
    } else {
      p.bubble.remove();
      updateTurnCount();
    }
  }
  state.partial = null;
  if (state.chatCtrl) { state.chatCtrl.abort(); state.chatCtrl = null; }
  Speech.cancel();
}

// 記下業務說的話：放進逐字稿，並即時檢查禁語
function recordRep(text) {
  const hits = checkCompliance(text);
  const msg = { role: 'rep', text, turn: ++state.repTurn };
  state.messages.push(msg);
  const el = addBubble('rep', text, state.mode === 'practice' ? hits : null);
  Feed.bind(msg.turn, el);
  Feed.claim(el);
  alertHits(hits, el);
  state.hitWords.clear();
  // 開口之後就不能換練習／考核模式
  if (msg.turn === 1) $$('#modeSeg button').forEach((b) => { b.disabled = true; });
  // 雲端模型：這句一定案就送教練，和客戶回話同時跑
  if (state.coachParallel) runObserver(msg.turn);
  return { msg, el };
}

// 即時對話的逐字稿可能晚一點才送完：更新同一句
function reviseRep(entry, text) {
  entry.msg.text = text;
  const hits = checkCompliance(entry.msg.text);
  const tmp = document.createElement('div');
  tmp.innerHTML = bubbleHTML('rep', entry.msg.text, state.mode === 'practice' ? hits : null);
  const fresh = tmp.firstElementChild;
  entry.el.replaceWith(fresh);
  Feed.bind(entry.msg.turn, fresh, entry.el);
  entry.el = fresh;
  alertHits(hits, fresh);
}

function alertHits(hits, el) {
  let fresh = null;
  // 講話中已經跳過提醒的禁語，這裡只記進警示清單，不再跳一次
  hits.forEach((h) => { if (addAlert(h.quote, h.issue, '即時偵測') && !fresh && !state.hitWords.has(h.word)) fresh = h; });
  if (fresh && state.mode === 'practice') Tips.alert(`「${fresh.word}」${fresh.issue}`, '合規警示', el);
}

// 還在講話就先比對禁語，講到的當下就提醒（只限練習模式）
function previewCompliance(text) {
  if (state.mode !== 'practice' || state.ended || !text) return;
  checkCompliance(text).forEach((h) => {
    if (state.hitWords.has(h.word)) return;
    state.hitWords.add(h.word);
    Tips.alert(`「${h.word}」${h.issue}`, '合規警示', 'pending');
  });
}

async function sendRep(raw) {
  const text = String(raw || '').trim();
  if (!text || state.ended) return;
  if (state.liveCall) {
    LiveCall.send(text);
    return;
  }
  interruptCustomer();
  if (!state.coachParallel) abortCoach(); // 本機模型一次只跑一件事，客戶回話優先；沒評到的那句下一輪一起看
  recordRep(text);
  await streamCustomer();
}

async function streamCustomer() {
  if (state.ttsBroken && Speech.mode === 'server') Speech.use('browser');
  const ctrl = new AbortController();
  state.chatCtrl = ctrl;
  setCustomerState('thinking');
  const bubble = addBubble('customer', '', null, true);
  const partial = { bubble, text: '', consumed: false };
  state.partial = partial;
  let speechBuf = '';
  Speech.begin(onCustomerDone);
  try {
    const res = await request('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario_id: state.scenario.id, messages: state.messages }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || httpError(res.status));
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const line = buf.slice(0, i).split('\n').find((l) => l.startsWith('data:'));
        buf = buf.slice(i + 2);
        if (!line) continue;
        const data = JSON.parse(line.slice(5));
        if (data.error) throw new Error(data.error);
        if (data.fallback && data.brain) noteFallback(data.label, data.brain); // 主要大腦不能用，這句由備援回答
        if (!data.delta) continue;
        partial.text += data.delta;
        setBubbleText(bubble, cleanReply(partial.text));
        speechBuf += data.delta;
        const [sentences, rest] = takeSentences(speechBuf);
        speechBuf = rest;
        sentences.forEach((x) => Speech.enqueue(x));
      }
    }
    if (speechBuf.trim()) Speech.enqueue(speechBuf);
    if (!partial.consumed) {
      partial.consumed = true;
      const final = cleanReply(partial.text).trim();
      if (final) state.messages.push({ role: 'customer', text: final });
      else { bubble.remove(); updateTurnCount(); }
    }
    if (state.partial === partial) state.partial = null;
    if (state.chatCtrl === ctrl) state.chatCtrl = null;
    Speech.end();
    // 本機模型：客戶回完才跑教練，避免兩件事搶同一張顯示卡（前面被插話跳過的句子會一起看）
    if (!state.coachParallel) runObserver();
    else retryCoach(); // 雲端：補看剛才沒看成的句子
  } catch (err) {
    if (err.name === 'AbortError') return; // 被業務插話，由 interruptCustomer 收尾；這句由下一輪教練一起看
    // 講到一半出錯：已經出現在畫面上的話也記進逐字稿，和業務看到的一致
    if (!partial.consumed) {
      partial.consumed = true;
      const t = cleanReply(partial.text).trim();
      if (t) {
        state.messages.push({ role: 'customer', text: `${t}…` });
        setBubbleText(bubble, `${t}…`);
      } else {
        bubble.remove();
        updateTurnCount();
      }
    }
    if (state.partial === partial) state.partial = null;
    if (state.chatCtrl === ctrl) state.chatCtrl = null;
    Speech.cancel();
    setCustomerState('idle');
    toast(esc(err.name === 'TypeError' ? offline() : err.message), 'error', 7000, '客戶沒有回應');
  }
}

// 請 AI 教練看業務的第 turn 句（連同前面還沒評過的）：雲端可以好幾輪同時跑，本機一次只跑一輪
async function runObserver(turn = state.repTurn) {
  if (state.ended || !turn) return;
  if (!state.coachParallel) abortCoach(); // 被取消的那句沒評到，下面算範圍時會一起帶上
  const c = state.coach;
  if (c.owner[turn] > turn) turn = c.owner[turn]; // 這句已經和後面那句一起評過：整組重看
  const from = coachSpan(turn);
  const seq = ++c.seq;
  c.latest[turn] = seq;
  c.span[turn] = from;
  const ctrl = Object.assign(new AbortController(), { turn, from });
  state.coachCtrls.add(ctrl);
  const limit = state.coachParallel ? 12000 : 30000;
  const signal = AbortSignal.any ? AbortSignal.any([ctrl.signal, AbortSignal.timeout(limit)]) : ctrl.signal;
  // 重看同一組：信任度從這組之前算起，這組自己打的勾也重新判斷，不會重複加
  const own = new Set(c.ticks[turn] || []);
  const base = state.trust - (c.delta[turn] || 0);
  const done = Object.keys(state.checklist).filter((k) => state.checklist[k] && !own.has(k));
  // 只送到這句（和客戶接著的回話）為止：伺服器標【新】的最後幾句業務發言，剛好就是這組
  const next = state.messages.findIndex((m) => m.role === 'rep' && m.turn > turn);
  const messages = next < 0 ? state.messages : state.messages.slice(0, next);
  setCoachBusy(1);
  try {
    const data = await api('/api/observe', {
      scenario_id: state.scenario.id,
      messages,
      trust: base,
      done,
      turn,
      focus: turn - from + 1,
    }, signal);
    if (ctrl.signal.aborted || state.ended) return;
    // 打勾和違規不會過期，晚到也照收
    const newly = [];
    Object.entries(data.checklist || {}).forEach(([k, v]) => {
      if (v && !state.checklist[k]) { state.checklist[k] = true; newly.push(k); }
    });
    if (newly.length) renderChecklist(newly);
    c.ticks[turn] = [...new Set([...(c.ticks[turn] || []), ...newly])];
    let fresh = null;
    (data.flags || []).forEach((f) => { if (addAlert(f.quote, f.issue, 'AI 教練') && !fresh) fresh = f; });
    if (fresh && state.mode === 'practice') Tips.alert(`「${fresh.quote}」${fresh.issue}`, 'AI 教練提醒', Feed.rep(turn) || undefined);
    // 同一組重看好幾次時，只收比已套用的更新的那次；舊的晚到不能蓋掉新的信任度和提示
    if (seq <= (c.applied[turn] || 0)) return;
    c.applied[turn] = seq;
    const d = Number.isFinite(data.trust_delta) ? data.trust_delta : Number.isFinite(data.trust) ? data.trust - base : 0;
    const before = state.trust - (c.delta[turn] || 0);
    setTrust(before + d);
    c.delta[turn] = state.trust - before; // 記實際加減的，被 0～100 截掉的不算
    for (let k = from; k <= turn; k += 1) {
      c.owner[k] = turn;
      if (k < turn) c.missed.delete(k);
    }
    if (seq === c.latest[turn]) c.missed.delete(turn);
    // 業務已經講了下一句，這則提示就過期了
    if (data.tip && state.mode === 'practice' && turn >= state.repTurn) setTip(data.tip, Feed.rep(turn) || undefined);
  } catch {
    // 最新這次沒看成（逾時、伺服器略過、被下一句取消）：記下來，之後補看一次，或由下一句一起帶上
    if (!state.ended && seq === c.latest[turn]) c.missed.add(turn);
  } finally {
    state.coachCtrls.delete(ctrl);
    setCoachBusy(-1);
  }
}

const mmss = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;

function startTimer() {
  clearInterval(state.timerId);
  const box = $('#callTimer');
  const el = $('#callTimerText');
  const mins = state.scenario.duration_min || 8;
  const limit = mins * 60;
  const tick = () => {
    const s = Math.floor((Date.now() - state.startedAt) / 1000);
    el.innerHTML = `${mmss(s)}<span class="of"> / ${mmss(limit)}</span>`;
    box.classList.toggle('near', s > limit * 0.8 && s <= limit);
    box.classList.toggle('over', s > limit);
    box.title = s > limit ? '已超過建議通話時間' : `建議 ${mins} 分鐘內完成`;
  };
  tick();
  state.timerId = setInterval(tick, 1000);
}

function stopSession() {
  state.ended = true;
  state.endedAt = Date.now();
  clearInterval(state.timerId);
  Mic.stop();
  LiveCall.stop();
  interruptCustomer();
  abortCoach();
  setCoachBusy(0);
  setCustomerState('idle');
  Stage.pause();
}

async function endSession() {
  if (state.evalBusy) return;
  // 即時對話掛斷後評分失敗：電話不會再接回去，再按一次只重新評分
  const again = state.ended && state.evalPending;
  if (state.ended && !again) return;
  if (!again) {
    if (!state.messages.some((m) => m.role === 'rep')) {
      toast('你還沒開口喔，先跟客戶聊幾句再結束。', 'warn');
      return;
    }
    stopSession();
  }
  state.evalBusy = true;
  const steps = $$('#evalSteps li');
  steps.forEach((li) => { li.className = ''; });
  steps[0].className = 'active';
  $('#evalNote').textContent = state.providerLabel.startsWith('本機') ? '本機模型大約需要 20～60 秒' : '大約需要 5～15 秒';
  $('#evalSlow').classList.add('hidden');
  $('#evalOverlay').classList.remove('hidden');
  let k = 0;
  const stepTimer = setInterval(() => {
    if (k < steps.length - 1) { steps[k].className = 'done'; k += 1; steps[k].className = 'active'; }
  }, 4500);
  // 可以按「取消評分」；伺服器那邊最多 270 秒，這裡多等一點網路時間還沒回就放棄，不會一直卡在這個畫面
  const ctrl = new AbortController();
  evalAbort = (why) => { evalWhy = why; ctrl.abort(); };
  evalWhy = '';
  const killTimer = setTimeout(() => evalAbort('timeout'), EVAL_TIMEOUT_MS);
  const slowTimer = setTimeout(() => $('#evalSlow').classList.remove('hidden'), EVAL_SLOW_MS);
  const settle = () => {
    clearInterval(stepTimer);
    clearTimeout(killTimer);
    clearTimeout(slowTimer);
    evalAbort = null;
  };
  try {
    const report = await api('/api/evaluate', {
      scenario_id: state.scenario.id,
      messages: state.messages,
      client_flags: state.alerts.map(({ quote, issue }) => ({ quote, issue })),
    }, ctrl.signal);
    if (ctrl.signal.aborted) throw new DOMException('aborted', 'AbortError'); // 讀到一半被取消：不要拿空的結果去畫報告
    settle();
    state.evalPending = false;
    steps.forEach((li) => { li.className = 'done'; });
    await sleep(400);
    state.evalBusy = false;
    $('#evalOverlay').classList.add('hidden');
    const s = state.scenario;
    const ctx = {
      scenario: s,
      messages: state.messages.slice(),
      trust: state.trust,
      secs: Math.max(0, Math.floor((state.endedAt - state.startedAt) / 1000)),
      at: Date.now(),
      from: 'home',
    };
    saveHistory([{
      id: ctx.at.toString(36),
      at: ctx.at,
      scenario_id: s.id,
      scenario: { id: s.id, title: s.title, customer: { name: s.customer.name, avatar: s.customer.avatar } },
      mode: state.mode,
      secs: ctx.secs,
      trust: ctx.trust,
      report,
      messages: ctx.messages,
    }, ...loadHistory()]);
    renderReport(report, ctx);
    if (report.fallback) toast(esc(tidy(`${brainName(state.provider)} 暫時不能用，這次評分改用 ${shortLabel(report.model) || brainName(report.brain)}`)), 'warn', 6000);
  } catch (err) {
    settle();
    state.evalBusy = false;
    $('#evalOverlay').classList.add('hidden');
    const aborted = err?.name === 'AbortError';
    const msg = !aborted ? esc(err.message) : evalWhy === 'cancel' ? '已經取消評分' : '評分太久沒有回應（等了將近 5 分鐘）';
    const title = aborted && evalWhy === 'cancel' ? '已取消' : '評分失敗';
    const kind = aborted && evalWhy === 'cancel' ? 'info' : 'error';
    if (state.liveCall) {
      // 即時對話已經掛斷，不能接著講：留在結束的狀態，再按一次只重新評分
      state.evalPending = true;
      setComposer(false);
      $('#micState').textContent = ''; // 不能再打字了，拿掉「可以打字」
      setCustomerState('ended');
      toast(`${msg}<br>通話已結束，可以再按一次「結束並評分」`, kind, 8000, title);
      return;
    }
    state.ended = false;
    startTimer();
    toast(`${msg}<br>可以再按一次「結束並評分」`, kind, 8000, title);
  }
}

const EVAL_TIMEOUT_MS = 285000; // 伺服器的評分最多 270 秒（server.py 的 EVAL_BUDGET_SEC）
const EVAL_SLOW_MS = 30000; // 超過這麼久就說明「比平常久」
let evalAbort = null;
let evalWhy = '';

$('#btnEvalCancel').addEventListener('click', () => { if (evalAbort) evalAbort('cancel'); });

// ------------------------------------------------------------------ 評分報告

function radarSVG(dims) {
  const n = dims.length;
  const cx = 210;
  const cy = 150;
  const R = 100;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const ratio = (d) => Math.max(0.03, (d.score ?? 0) / d.max);
  const poly = (f) => dims.map((_, i) => pt(i, R * f).map((v) => v.toFixed(1)).join(',')).join(' ');
  const grid = [0.25, 0.5, 0.75, 1].map((f) => `<polygon class="rg" points="${poly(f)}"/>`).join('');
  const axes = dims.map((_, i) => { const [x, y] = pt(i, R); return `<line class="ra" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('');
  const values = dims.map((d, i) => pt(i, R * ratio(d)).map((v) => v.toFixed(1)).join(',')).join(' ');
  const dots = dims.map((d, i) => { const [x, y] = pt(i, R * ratio(d)); return `<circle class="rd" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5"/>`; }).join('');
  const labels = dims.map((d, i) => {
    const [x, y] = pt(i, R + 24);
    const anchor = Math.abs(x - cx) < 5 ? 'middle' : x > cx ? 'start' : 'end';
    const dy = y < cy - 40 ? -6 : y > cy + 40 ? 12 : 0;
    return `<text class="rl" x="${x.toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}">${esc(d.short)}</text>
      <text class="rv" x="${x.toFixed(1)}" y="${(y + dy + 16).toFixed(1)}" text-anchor="${anchor}">${d.score ?? '—'} / ${d.max}</text>`;
  }).join('');
  return `<svg class="radar" viewBox="0 0 420 316">${grid}${axes}<polygon class="rp" points="${values}"/>${dots}${labels}</svg>`;
}

// 報告的項目依面向分組：[{ sec, dims }]。以前的紀錄（六項、沒有 sections）就是一組、sec 是 null
function reportGroups(r) {
  const dims = Array.isArray(r.dimensions) ? r.dimensions : [];
  const secs = Array.isArray(r.sections) ? r.sections : [];
  if (!secs.length) return [{ sec: null, dims }];
  return secs.map((sec) => ({ sec, dims: dims.filter((d) => d.section === sec.id) }));
}

// 練習紀錄列表用的短字：「產品 28 · 銷售 31 · 合規 15」；舊紀錄沒有就空字串
function sectionLine(r) {
  return Array.isArray(r?.sections) ? r.sections.map((s) => `${s.short} ${s.score}`).join(' · ') : '';
}

const RUBRIC_NAME = { fund: '產品面用基金標準', bond: '產品面用海外債標準', fcn: '用 FCN 評分表' };

function renderReport(r, ctx) {
  const s = ctx.scenario;
  state.report = { r, ctx };
  show('report');
  setNav(ctx.from === 'history' ? 'history' : 'home');

  $('#btnCrumb').textContent = ctx.from === 'history' ? '練習紀錄' : '對練情境';
  $('#reportTitle').textContent = `${s.customer.name} · ${s.title}`;
  const rubric = RUBRIC_NAME[r.rubric_type] ? ` · ${RUBRIC_NAME[r.rubric_type]}` : '';
  $('#reportMeta').textContent = `${fmtDate(ctx.at)} · 評分模型 ${r.model}${rubric}`;

  const arc = $('#scoreArc');
  const C = 2 * Math.PI * 52;
  arc.style.transition = 'none';
  arc.style.strokeDasharray = `${C}`;
  arc.style.strokeDashoffset = `${C}`;
  void arc.getBoundingClientRect();
  arc.style.transition = '';
  setTimeout(() => { arc.style.strokeDashoffset = `${C * (1 - r.total / 100)}`; }, 30);
  animateNumber($('#scoreNum'), 0, r.total, 1200);
  $('#gradeBadge').className = `tag ${GRADE_TAG[r.grade] ?? ''}`;
  $('#gradeBadge').textContent = r.grade;
  $('#reportSummary').textContent = r.summary || '';

  const stat = (label, value, unit = '') => `<div class="stat"><span>${esc(label)}</span><b>${esc(value)}${unit ? ` <small>${esc(unit)}</small>` : ''}</b></div>`;
  $('#reportStats').innerHTML = [
    stat('通話時間', fmtDuration(ctx.secs)),
    stat('發言次數', r.rep_turns, '次'),
    stat('客戶信任度', ctx.trust, '/ 100'),
    stat('合規警示', r.violations.length, '則'),
  ].join('');

  const notes = [];
  if (r.short_conversation) notes.push('這次對話比較短，分數僅供參考。');
  if (r.partial) notes.push('部分項目 AI 沒有給分，以「未評估」顯示。');
  $('#reportNotice').innerHTML = notes.length ? `<div class="notice">${esc(notes.join(' '))}</div>` : '';

  // 新的報告分產品、銷售、合規三個面向；以前存的紀錄沒有 sections，照舊一整排顯示
  const groups = reportGroups(r);
  $('#reportSections').innerHTML = groups[0].sec ? groups.map(({ sec }) => {
    const pct = sec.max ? Math.round((sec.score / sec.max) * 100) : 0;
    return `<div class="sec-total"><span>${esc(sec.label)}</span><b>${sec.score} <small>/ ${sec.max}</small></b><div class="bar"><i data-w="${pct}"></i></div></div>`;
  }).join('') : '';

  $('#radar').innerHTML = radarSVG(r.dimensions);
  const dimRow = (d) => {
    const pct = d.score == null ? 0 : (d.score / d.max) * 100;
    const level = pct < 40 ? 'low' : pct < 70 ? 'mid' : '';
    return `<div class="dim-row"><span>${esc(d.label)}</span><div class="bar"><i class="${level}" data-w="${pct.toFixed(0)}"></i></div><span class="v"><b>${d.score ?? '—'}</b> / ${d.max}</span></div>`;
  };
  $('#dimBars').classList.toggle('grouped', !!groups[0].sec);
  $('#dimBars').innerHTML = groups.map(({ sec, dims }) =>
    (sec ? `<div class="dim-sec"><b>${esc(sec.label)}</b><span>${sec.score} / ${sec.max}</span></div>` : '') + dims.map(dimRow).join('')).join('');
  setTimeout(() => {
    $$('#dimBars .bar i, #reportSections .bar i').forEach((i) => { i.style.width = `${i.dataset.w}%`; });
  }, 30);

  $('#complianceBox').innerHTML = r.violations.length
    ? r.violations.map((v) => `<div class="violation">${icon('alert')}<div><b>${esc(v.issue)}</b><p>「${esc(v.quote)}」</p></div></div>`).join('')
    : `<div class="compliance-ok">${icon('shield')}這次對話沒有發現保證獲利、明牌、私下退佣等違規用語。</div>`;

  const card = (d) => {
    const extras = [
      d.evidence ? `<div class="quote"><small>你說的</small>「${esc(d.evidence)}」</div>` : '',
      d.better ? `<div class="better"><small>建議這樣說</small>${esc(d.better)}</div>` : '',
    ].filter(Boolean);
    return `<div class="fb">
      <div class="fb-head"><b>${esc(d.label)}</b><span class="fb-score">${d.score ?? '—'}<small> / ${d.max}</small></span></div>
      <p>${esc(d.reason)}</p>
      ${extras.length ? `<div class="fb-grid">${extras.join('')}</div>` : ''}
    </div>`;
  };
  $('#dimCards').innerHTML = groups.map(({ sec, dims }) =>
    (sec ? `<h3 class="fb-sec">${esc(sec.label)}<span>${sec.score} / ${sec.max}</span></h3>` : '') + dims.map(card).join('')).join('');

  const bullets = (arr, ic) => (arr.length ? arr.map((x) => `<li>${icon(ic)}<span>${esc(x)}</span></li>`).join('') : '<li class="none">（無）</li>');
  $('#strengths').innerHTML = bullets(r.strengths, 'check');
  $('#improvements').innerHTML = bullets(r.improvements, 'arrowRight');

  $('#reportTranscript').innerHTML = ctx.messages.map((m) =>
    bubbleHTML(m.role, m.text, m.role === 'rep' ? checkCompliance(m.text) : null, s)).join('');
}

// ------------------------------------------------------------------ 事件

$$('.nav-item').forEach((b) => b.addEventListener('click', () => go(b.dataset.nav)));
AdminNav.init();
// 新增情境三步驟、劇本、下載 Word、情境檔匯出匯入（arena.js）
Arena.init({
  api, toast, go, show, setNav, reloadScenarios, startCall, avatarSVG, icon,
  openEditor: (id) => ScenarioAdmin.open(id),
  scenario: (id) => state.scenarios.find((s) => s.id === id),
});

// 說明文字收在標題旁的 ⓘ 裡：點一下展開、再點收起（手機沒有滑鼠停留，所以用點的）。
// 有狀況要處理時（data-must，見 infoMust）一定顯示，點 ⓘ 也收不起來
document.addEventListener('click', (e) => {
  const b = e.target.closest('.info-btn');
  const pop = b && document.getElementById(b.getAttribute('aria-controls'));
  if (!pop) return;
  const open = b.getAttribute('aria-expanded') !== 'true';
  b.setAttribute('aria-expanded', String(open));
  pop.hidden = !(open || pop.dataset.must === '1');
});

function applyThemeIcon() {
  const dark = document.documentElement.dataset.theme !== 'light';
  $('#btnTheme').innerHTML = icon(dark ? 'sun' : 'moon');
  $('#btnTheme').title = dark ? '切換成淺色' : '切換成深色';
}
$('#btnTheme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('aicoach.theme', next); } catch { /* 無法儲存就只套用這次 */ }
  applyThemeIcon();
});
const toggleMic = () => (state.liveCall ? LiveCall.toggleMute() : Mic.toggle());
$('#btnMic').addEventListener('click', toggleMic);
$('#btnSend').addEventListener('click', () => {
  const input = $('#textInput');
  const text = input.value;
  input.value = '';
  sendRep(text);
});
$('#textInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    $('#btnSend').click();
  }
});
$('#textInput').addEventListener('focus', () => { if (!state.liveCall && Mic.active) Mic.stop(); });
$('#btnEnd').addEventListener('click', endSession);
$('#btnBack').addEventListener('click', () => go('home'));
$$('#modeSeg button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('#btnChips').addEventListener('click', (e) => {
  e.stopPropagation();
  $('#chips').classList.toggle('hidden');
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.menu-wrap')) $('#chips').classList.add('hidden');
});
$('#btnRetry').addEventListener('click', () => startCall(state.report.ctx.scenario.id));
$('#btnHome').addEventListener('click', () => go('home'));
$('#btnCrumb').addEventListener('click', () => go(state.report?.ctx.from === 'history' ? 'history' : 'home'));
$('#btnPrint').addEventListener('click', () => {
  $$('details').forEach((d) => { d.open = true; });
  window.print();
});
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || !$('#view-call').classList.contains('active') || state.ended) return;
  // 焦點在按鈕、連結、輸入框或可展開的標題上：空白鍵照它原本的作用
  if (document.activeElement?.closest('button, a, input, textarea, select, summary, [contenteditable], [role="button"]')) return;
  e.preventDefault();
  toggleMic();
});
// Esc：先收示範句選單，再收面板（手機上的面板；桌機的面板是固定的，不用 Esc 收）
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !$('#view-call').classList.contains('active') || !$('#callOverlay').classList.contains('hidden')) return;
  if (!$('#chips').classList.contains('hidden')) {
    $('#chips').classList.add('hidden');
    return;
  }
  if (Sheet.isOpen && !window.matchMedia('(min-width: 900px)').matches) Sheet.close();
});

// 手機打字時鍵盤會蓋住下半部：通話畫面縮到鍵盤上面那一塊，只留輸入框和最近幾句（visualViewport 是鍵盤以外看得到的範圍）
(() => {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = $('#callRoot');
  const sync = () => {
    const kb = document.activeElement === $('#textInput') && vv.height < window.innerHeight - 120;
    root.classList.toggle('kb-open', kb);
    root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    root.style.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`);
  };
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  $('#textInput').addEventListener('focus', () => setTimeout(sync, 50));
  $('#textInput').addEventListener('blur', () => setTimeout(sync, 50));
})();

// ------------------------------------------------------------------ 啟動

async function init() {
  hydrateIcons();
  applyThemeIcon();
  updateHistoryCount();
  try {
    await reloadScenarios();
  } catch (err) {
    $('#scenarioGrid').innerHTML = `<p class="notice">讀不到情境：${esc(err.message)}</p>`;
  }
  envHint();
  hostedCopy();
  const first = refreshStatus();
  api('/api/warmup', {}).catch(() => {});
  api('/api/profile').then((d) => { state.rep = d.effective || null; }).catch(() => {});
  loadTts();
  await first;
  pollStatus();
  signInReturn();
}

init();
