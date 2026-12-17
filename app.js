'use strict';

/* ============================================================
   Moon Orbit（旧: Orbit、自動化スタディ）
   参考書で学び(インプット)、PDF・プリントで確認する(アウトプット)学習アプリ。
   教材 → 問題番号 → 判定 を管理する。番号・判定・メモ・範囲は localStorage、
   PDF本体は IndexedDB に端末内保存する（外部には送信しない）。
   ============================================================ */

const APP_VERSION = '2026.12.17-156';
const KEY = 'jidouka-study-v1';
const STATUS = { new: '未着手', weak: '未理解', ok: '理解', auto: '自動化' };
const KINDS = ['参考書', '過去問', '問題集', 'プリント'];
// 種類ごとの最初の設定（赤シート・本番モード）。教材の設定で、あとから教材ごとに変えられる
const KIND_DEFAULTS = {
  'プリント': { red: true, exam: false }, '過去問': { red: false, exam: true },
  '問題集': { red: false, exam: false }, '参考書': { red: false, exam: false },
};
const kindDef = (k) => KIND_DEFAULTS[k] || { red: false, exam: false };
// 設定がまだ保存されていない古い教材は、これまでの動きのまま（赤シートはオン、本番モードは参考書以外か音声つきで出す）
const redOn = (m) => !m || m.redSheet === undefined ? true : !!m.redSheet;
const examOn = (m) => (m.exam === undefined ? (m.kind !== '参考書' || !!m.audio) : !!m.exam);
const DECK_KIND = '一問一答';
const PDF_KINDS = { q: '問題PDF', a: '解答PDF' };

/* ---------- state ---------- */
let state = load();
let session = null; // 演習セッション（メモリのみ）
const ui = { rv: null, mats: {}, notes: { mid: 'all', s: 'weak', p: 'all', sel: [] }, ai: { text: '', result: null }, recs: { mid: 'all', p: 'all' } };

/* localStorage が使えない環境（プライベートブラウズ・埋め込み表示など）でも落ちないようにする。
   その場合はメモリにだけ保持し、ページを閉じると消える。 */
const memStore = {};
let storageWarned = false;
function warnVolatile(what) {
  if (storageWarned) return;
  storageWarned = true;
  setTimeout(() => toast(`この環境では${what}を保存できません。ページを閉じると消えます`), 0);
}
// AIで取り込んだままのノート（📖で始まる）を noteBase に控え、自分で書いたノートと区別する
function markAiNotes(s) {
  for (const m of s.materials || []) for (const c of m.chapters || []) for (const it of c.items || []) {
    if (it.noteBase === undefined && /^📖/.test(it.note || '')) it.noteBase = it.note;
  }
  return s;
}
// 一問一答の保存データを今の形にそろえる（種類の名前・卒業したカードの復習日）
function deckFix(m) {
  m.kind = '一問一答';
  for (const q of Object.values(m.questions || {})) if (q.status === 'auto') q.due = null;
}
// 種類の名前が変わったものを、今の名前にそろえる（演習プリント → プリント）
function kindFix(m) { if (m.kind === '演習プリント') m.kind = 'プリント'; }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.materials)) { s.materials.forEach((m) => { if (m.deck) deckFix(m); else kindFix(m); }); return markAiNotes(s); }
  } catch (e) { /* ignore */ }
  return { materials: [] };
}
function save() {
  const text = JSON.stringify(state);
  try { localStorage.setItem(KEY, text); } catch (e) { memStore[KEY] = text; warnVolatile('データ'); }
}


/* ---------- theme（外観・アクセント色・フォント） ---------- */
const THEME_KEY = 'jidouka-study-theme';
const HUES = [
  { id: 'pink', name: 'ピンク', h: 340 },
  { id: 'peach', name: 'ピーチ', h: 18 },
  { id: 'lemon', name: 'レモン', h: 46 },
  { id: 'mint', name: 'リーフ', h: 88, k: 0.42 },
  { id: 'sky', name: 'ブルー', h: 212 },
  { id: 'lavender', name: 'ラベンダー', h: 268 },
  /* 2色パレット：sw＝丸の表示色（右上／左下）、btn＝ボタンや強調、text＝文字や濃い部分、soft＝背景のやさしい色、weak＝「分からない」の色（省略可）。
     2行目＝パキッとした6色、3・4行目＝やわらかい12色 */
  { id: 'hotpink-black', name: 'ホットピンク×ブラック', sw: ['#FF2E93', '#111111'], btn: '#F0208A', text: '#111111', soft: '#FBE4EE', weak: '#FF9CC6' },
  { id: 'purple-pink', name: 'パープル×ピンク', sw: ['#F25C9A', '#6A2FD6'], btn: '#6A2FD6', text: '#2B1263', soft: '#F3E8FA', weak: '#F7A3C4' },
  { id: 'ultramarine-pink', name: 'ウルトラマリン×ホットピンク', sw: ['#FF4FA3', '#2B3BFF'], btn: '#2B3BFF', text: '#141C80', soft: '#E8EAFF', weak: '#FF8CC4' },
  { id: 'cyan-navy', name: 'シアン×ネイビー', sw: ['#00A6D6', '#0B1F4B'], btn: '#0096C7', text: '#0B1F4B', soft: '#DDF2FA', weak: '#7FD0EA' },
  { id: 'orange-black', name: 'オレンジ×ブラック', sw: ['#F26A1B', '#111111'], btn: '#E0601A', text: '#111111', soft: '#FBE6D8', weak: '#F7B38A' },
  { id: 'black-red', name: 'ブラック×レッド', sw: ['#E02D2D', '#111111'], btn: '#E02D2D', text: '#111111', soft: '#F3E3E3', weak: '#F2A0A0' },
  { id: 'rose-olive', name: 'ローズ×オリーブ', sw: ['#BA7D7D', '#595528'], btn: '#BA7D7D', text: '#595528', soft: '#F5EDD9' },
  { id: 'blueberry-choco', name: 'ブルーベリー×チョコ', sw: ['#A0BEDA', '#34211B'], btn: '#6288B5', text: '#34211B', soft: '#DCE8F3' },
  { id: 'blue-cream', name: 'ブルー×クリーム', sw: ['#6A97C0', '#F3EED8'], btn: '#6A97C0', text: '#1B3D59', soft: '#F3EED8' },
  { id: 'fig-mauve', name: 'フィグ×モーヴ', sw: ['#66705A', '#A8898C'], btn: '#66705A', text: '#3B4233', soft: '#E9DEDF' },
  { id: 'pink-navy', name: 'ピンク×ネイビー', sw: ['#EB9CA9', '#1B3D59'], btn: '#E27389', text: '#1B3D59', soft: '#FBE6EA' },
  { id: 'mono', name: 'モノクロ', sw: ['#B0B0B0', '#3B3B3B'], btn: '#6E6E6E', text: '#2B2B2B', soft: '#E6E6E6' },
  { id: 'terracotta-teal', name: 'テラコッタ×ティール', sw: ['#D98A6C', '#2F6F6B'], btn: '#C97B5B', text: '#1F4A47', soft: '#F6E3DA' },
  { id: 'mustard-navy', name: 'マスタード×ネイビー', sw: ['#D9B24C', '#1F2F4F'], btn: '#AB8630', text: '#1F2F4F', soft: '#F4EAD0' },
  { id: 'lavender-sage', name: 'ラベンダー×セージ', sw: ['#B7A6D6', '#6E8B6A'], btn: '#8E7BBB', text: '#3A4F38', soft: '#E8E1F3' },
  { id: 'coral-slate', name: 'コーラル×スレート', sw: ['#EE8A7A', '#3E4A5C'], btn: '#D86B5A', text: '#2F3A4A', soft: '#FBE3DE' },
  { id: 'champagne-wine', name: 'シャンパン×ワイン', sw: ['#E8D5B5', '#7A2E45'], btn: '#7A2E45', text: '#4A1A2A', soft: '#F3E6CF' },
  { id: 'mint-plum', name: 'ミント×プラム', sw: ['#A8D8C3', '#5B3A5E'], btn: '#5AA384', text: '#4A2B4D', soft: '#E4F3EC' },
];
const FONTS = [
  { id: 'system', name: '標準', note: 'ゴシック体（端末の標準）', css: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif' },
  { id: 'round', name: 'まるい', note: '丸ゴシック体', css: '"Hiragino Maru Gothic ProN", "Hiragino Maru Gothic Pro", ui-rounded, "SF Pro Rounded", "Yu Gothic", "Noto Sans JP", sans-serif' },
  { id: 'mincho', name: '明朝', note: '明朝体', css: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif' },
  { id: 'mono', name: '等幅', note: '数字がそろって見やすい', css: 'ui-monospace, "SF Mono", Menlo, "Hiragino Sans", "Noto Sans JP", monospace' },
];
const themeDefault = { hue: 'pink', font: 'system' };
function loadTheme() {
  try {
    const t = JSON.parse(localStorage.getItem(THEME_KEY));
    if (t && typeof t === 'object') return { ...themeDefault, ...t };
  } catch (e) { /* ignore */ }
  return { ...themeDefault };
}
let theme = loadTheme();
function hsl(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, f = (n) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
}
const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
const lum = (rgb) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
/* 色相ごとに見た目の明るさがバラバラ（黄・オレンジ・ミントはまぶしい）ので、
   ピンク／ブルーと同じ明るさ（LUMA_CAP）を超える色だけ、明度を下げて揃える */
const LUMA_CAP = 138;
function capLuma(h, s, l, cap = LUMA_CAP) {
  let rgb = hsl(h, s, l);
  while (lum(rgb) > cap && l > 20) { l -= 0.5; rgb = hsl(h, s, l); }
  return rgb;
}
const hueBtn = (h, k = 1) => capLuma(h, 75 * k, 62);
const hexToRgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t)); // aからbへtだけ近づける
const hueBg = (id) => {
  const a = HUES.find((x) => x.id === id) || HUES[0];
  return a.sw ? `linear-gradient(45deg, ${a.sw[1]} 50%, ${a.sw[0]} 50%)` : hueColor(id);
};
const hueColor = (id) => { const a = HUES.find((x) => x.id === id) || HUES[0]; return hex(hueBtn(a.h, a.k || 1)); };
function applyTheme() {
  const hue = HUES.find((x) => x.id === theme.hue) || HUES[0];
  const h = hue.h || 0, k = hue.k || 1; // k：彩度の倍率（1より小さいほどくすんだ色）
  const font = (FONTS.find((f) => f.id === theme.font) || FONTS[0]).css;
  let btn = hueBtn(h, k);
  let v;
  if (hue.btn) {
    const W = [255, 255, 255];
    btn = hexToRgb(hue.btn);
    const text = hexToRgb(hue.text), soft = hexToRgb(hue.soft), bg = mix(soft, W, 0.72);
    v = {
      '--bg': hex(bg), '--panel': hex(bg), '--panel2': hex(mix(soft, W, 0.4)),
      '--hi': '#ffffff', '--lo': hex(mix(soft, W, 0.1)), '--line': `rgba(${mix(soft, text, 0.3).join(',')}, .35)`,
      '--text': hex(text), '--mute': hex(mix(text, W, 0.45)),
      '--weak': hue.weak ? hue.weak : hex(lum(soft) > 205 ? mix(soft, btn, 0.35) : soft), '--ok': hex(btn),
      '--auto': hex(mix(text, btn, 0.25)), '--deep': hex(mix(text, btn, 0.25)),
      '--btn': hex(btn), '--on-btn': lum(btn) > 170 ? hex(text) : '#fff',
      '--bar': `rgba(${bg.join(',')}, .9)`, '--inp': hex(bg), '--overlay': `rgba(${text.join(',')}, .32)`,
      '--font': font,
    };
  } else v = {
    '--bg': '#ffffff', '--panel': '#ffffff', '--panel2': hex(hsl(h, 70 * k, 96)),
    '--hi': '#ffffff', '--lo': hex(hsl(h, 35 * k, 90)), '--line': `rgba(${hsl(h, 35 * k, 70).join(',')}, .35)`,
    '--text': hex(hsl(h, 50 * k, 22)), '--mute': hex(hsl(h, 20 * k, 50)),
    '--weak': hex(capLuma(h, 85 * k, 78, 205)), '--ok': hex(btn), '--auto': hex(hsl(h, 70 * k, 40)), '--deep': hex(hsl(h, 70 * k, 40)),
    '--btn': hex(btn), '--on-btn': lum(btn) > 170 ? hex(hsl(h, 50 * k, 22)) : '#fff',
    '--bar': 'rgba(255,255,255,.9)', '--inp': '#ffffff', '--overlay': `rgba(${hsl(h, 50 * k, 22).join(',')}, .32)`,
    '--font': font,
  };
  const r = document.documentElement;
  r.dataset.theme = 'light';
  for (const k in v) r.style.setProperty(k, v[k]);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = v['--bg'];
}
function saveTheme() {
  const text = JSON.stringify(theme);
  try { localStorage.setItem(THEME_KEY, text); } catch (e) { memStore[THEME_KEY] = text; warnVolatile('表示設定'); }
}
applyTheme();

/* ---------- utils ---------- */
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* ---------- 数式表示（KaTeX） ----------
   カードの $...$（文中）・$$...$$（別行）を KaTeX で表示する。KaTeX は vendor/katex/ に
   ローカルに入れてあり、外のサイトや API にはつながらない。設定の「表示」で切ると、
   以前と同じただの文字になる。$ の外の文字は esc() で逃がすので、HTML は入らない。 */
const mathOn = () => theme.math !== 'off' && typeof window !== 'undefined' && !!window.katex;
function mathHtml(s) {
  const text = String(s ?? '');
  if (!mathOn() || !/\$/.test(text)) return esc(text);
  return text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g).map((p) => {
    const m = p.match(/^\$\$([\s\S]+?)\$\$$/) || p.match(/^\$([^$\n]+?)\$$/);
    if (!m) return esc(p);
    try { return window.katex.renderToString(m[1], { throwOnError: false, displayMode: p.startsWith('$$') }); }
    catch (e) { return esc(p); }
  }).join('');
}
const uid = () => Math.random().toString(36).slice(2, 9);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const daysAgo = (s) => (s ? Math.round((new Date(today() + 'T00:00:00') - new Date(s + 'T00:00:00')) / 864e5) : null);
const agoText = (s) => { const d = daysAgo(s); return d === null ? '—' : d <= 0 ? '今日' : d === 1 ? '昨日' : `${d}日前`; };
const dueText = (s) => {
  if (!s) return '—';
  const d = -daysAgo(s);
  return d <= 0 ? '今日' : d === 1 ? '明日' : `${d}日後`;
};
const find = (id) => state.materials.find((m) => m.id === id);
const shown = () => state.materials.filter((m) => !m.hidden); // 非表示の教材は、ホーム・今日の復習・集計から外す
const go = (h) => { location.hash = '#' + h; };

// 画面を移って、描き終わったら指定の場所までスクロールする
function goScroll(h, sel) {
  if (location.hash === '#' + h) route(); else go(h);
  setTimeout(() => document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
}

/* confirm() の代わりに画面内ダイアログを使う（埋め込み表示やホーム画面アプリでは confirm が効かないことがある） */
function ask(msg, okLabel = '削除') {
  return new Promise((resolve) => {
    const o = document.createElement('div');
    o.className = 'modal';
    o.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true"><p style="white-space:pre-line">${esc(msg)}</p>
      <div class="row grow"><button class="btn" data-r="0">キャンセル</button><button class="btn danger" data-r="1">${esc(okLabel)}</button></div></div>`;
    o.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b && e.target !== o) return;
      o.remove();
      resolve(!!b && b.dataset.r === '1');
    });
    document.body.appendChild(o);
  });
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- PDF storage (IndexedDB) ---------- */
const DB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('jidouka-study-pdf', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('pdf');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('pdf', mode);
      const rq = fn(t.objectStore('pdf'));
      t.oncomplete = () => res(rq.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  };
  // IndexedDB が使えないときはメモリに退避（ページを閉じると消える）
  const mem = new Map();
  return {
    async put(k, v) {
      try { await tx('readwrite', (s) => s.put(v, k)); mem.delete(k); }
      catch (e) { mem.set(k, v); warnVolatile('PDF'); }
    },
    async get(k) {
      try { const r = await tx('readonly', (s) => s.get(k)); if (r !== undefined) return r; } catch (e) { /* fall through */ }
      return mem.get(k);
    },
    async del(k) {
      mem.delete(k);
      try { await tx('readwrite', (s) => s.delete(k)); } catch (e) { /* ignore */ }
    },
  };
})();

/* ---------- PDF rendering (pdf.js, vendor/ に同梱) ---------- */
let pdfLibP;
// 埋め込み表示では相対パスの import() が解決できないことがあるため、絶対URLにしてから読み込む
const vendorUrl = (f) => new URL('./vendor/pdfjs/' + f, location.href).href;
const pdfLib = () => pdfLibP || (pdfLibP = import(vendorUrl('pdf.min.mjs')).then((l) => {
  l.GlobalWorkerOptions.workerSrc = vendorUrl('pdf.worker.min.mjs');
  return l;
}));
const docCache = new Map(); // `${mid}:${k}` -> Promise<PDFDocumentProxy>

function loadDoc(mid, k) {
  const key = `${mid}:${k}`;
  if (!docCache.has(key)) {
    docCache.set(key, (async () => {
      const buf = await DB.get(key);
      if (!buf) throw new Error('missing');
      const lib = await pdfLib();
      return lib.getDocument({
        data: new Uint8Array(buf.slice(0)),
        cMapUrl: vendorUrl('cmaps/'), cMapPacked: true,
        standardFontDataUrl: vendorUrl('standard_fonts/'),
        wasmUrl: vendorUrl('wasm/'), iccUrl: vendorUrl('iccs/'),
      }).promise;
    })().catch((e) => { docCache.delete(key); throw e; }));
  }
  return docCache.get(key);
}

async function attachPdf(m, k, file) {
  const buf = await file.arrayBuffer();
  const key = `${m.id}:${k}`;
  const lib = await pdfLib();
  const doc = await lib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise; // 壊れたPDFはここで弾く
  await DB.put(key, buf);
  docCache.delete(key);
  m.pdf = { ...(m.pdf || {}), [k]: { name: file.name, pages: doc.numPages } };
  save();
  try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch (e) { /* 非対応環境は無視 */ }
}

/* ---------- 写真から作るPDF ----------
   ワークなどの写真を、アプリの中でPDFにして、ふつうのPDFと同じ場所（IndexedDB `教材ID:q|a`）に保存する。
   PDFにしておけば、赤シート・ページ送り・ページ登録・バックアップが今の仕組みのまま使える。
   JPEG をそのまま埋め込む（DCTDecode）だけの小さなPDFを自前で組み立てる。外部ライブラリは使わない。
   あとから写真を足すときは、自分で作ったPDFからJPEGを取り出して、最後に足して作り直す。 */
const PHOTO_MAX = 2000; // 長辺のピクセル数。ワークは字が細かいので少し大きめ
const PHOTO_PAGES_MAX = 300;

// 写真1枚 → 向きを直して縮めた JPEG（{ bytes, w, h }）
async function photoJpeg(file) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {
    // createImageBitmap が使えない・読めないときは <img> で読む（<img> も写真の向きを反映して描く）
    const url = URL.createObjectURL(file);
    try {
      img = await new Promise((ok, ng) => { const el = new Image(); el.onload = () => ok(el); el.onerror = ng; el.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  }
  const sw = img.width || img.naturalWidth; const sh = img.height || img.naturalHeight;
  if (!sw || !sh) throw new Error('empty image');
  const s = Math.min(1, PHOTO_MAX / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * s)); const h = Math.max(1, Math.round(sh * s));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // 透明なPNGも白い紙にする
  ctx.drawImage(img, 0, 0, w, h);
  if (img.close) img.close();
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob) throw new Error('encode failed');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
}

// JPEG の配列 → 1枚1ページのPDF（ArrayBuffer）。ページの大きさは長辺 842pt（A4の長辺）にそろえる
function photosToPdf(pages) {
  const enc = new TextEncoder();
  const parts = []; const offs = []; let len = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (id, body) => { offs[id] = len; put(`${id} 0 obj\n`); body(); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  const n = pages.length;
  const pageId = (i) => 3 + i * 3; // 3つずつ: ページ・中身・画像
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`));
  pages.forEach((p, i) => {
    const id = pageId(i);
    const s = 842 / Math.max(p.w, p.h);
    const pw = +(p.w * s).toFixed(2); const ph = +(p.h * s).toFixed(2);
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(id, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`));
    obj(id + 1, () => put(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(id + 2, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`); put(p.bytes); put('\nendstream'); });
  });
  const info = 3 + n * 3;
  obj(info, () => put('<< /Producer (Orbit photos) >>'));
  const xref = len;
  put(`xref\n0 ${info + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= info; id++) put(`${String(offs[id]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len); let at = 0;
  for (const b of parts) { out.set(b, at); at += b.length; }
  return out.buffer;
}

// photosToPdf で作ったPDFから、ページ順に JPEG を取り出す（写真を足すときに使う）
function pdfPhotos(buf) {
  const u8 = new Uint8Array(buf);
  const text = new TextDecoder('latin1').decode(u8); // 1バイト＝1文字なので、文字の位置＝バイトの位置
  const re = /\/Subtype \/Image \/Width (\d+) \/Height (\d+) [^>]*?\/Length (\d+) >>\nstream\n/g;
  const out = []; let mt;
  while ((mt = re.exec(text))) {
    const at = mt.index + mt[0].length; const l = +mt[3];
    out.push({ w: +mt[1], h: +mt[2], bytes: u8.slice(at, at + l) });
    re.lastIndex = at + l;
  }
  return out;
}

// 写真からPDFを作って添付する。add のときは、今の写真のPDFの最後に足す
async function attachPhotos(m, k, files, add) {
  let pages = [];
  if (add) {
    const buf = await DB.get(`${m.id}:${k}`);
    pages = buf ? pdfPhotos(buf) : [];
    if (!pages.length) throw new Error('not a photo pdf');
  }
  const before = pages.length;
  const failed = [];
  for (const f of files) {
    if (pages.length >= PHOTO_PAGES_MAX) { failed.push(f.name); continue; }
    try { pages.push(await photoJpeg(f)); } catch (e) { failed.push(f.name); }
  }
  if (pages.length === before) throw new Error('no photos');
  const pdf = photosToPdf(pages);
  const name = `写真 ${pages.length}枚`;
  await attachPdf(m, k, new File([pdf], `${name}.pdf`, { type: 'application/pdf' }));
  m.pdf[k] = { ...m.pdf[k], name, photo: true };
  // 1ページ＝1問: まだ判定していない教材は、問題数を写真の枚数に合わせる。写真を足したときは、問題数がそれまでの枚数と同じなら一緒に増やす
  const fresh = !Object.values(m.questions || {}).some((q) => q.status && q.status !== 'new');
  const field = k === 'q' ? 'page' : 'apage';
  if (k === 'q' && ((!add && fresh) || (add && m.count === before))) m.count = pages.length;
  if (m.count === pages.length) {
    for (let n = (add ? before : 0) + 1; n <= pages.length; n++) if (!getQ(m, n)[field]) m.questions[n] = { ...getQ(m, n), [field]: n };
  }
  if (!add) m.redSheet = true; // 答えを隠すために撮っているので、赤シートをオンにする
  save();
  return failed;
}

// サンプルのリスニング模試に、問題PDF・解答PDF・音声を付ける（オフラインなどで取れなくても教材自体は使える）
async function sampleFiles(m) {
  const get = async (path, name, type) => {
    const r = await fetch(`samples/${path}?v=${APP_VERSION}`);
    if (!r.ok) throw new Error(path);
    return new File([await r.blob()], name, { type });
  };
  toast('サンプルの問題PDF・音声を読み込み中…');
  try {
    const [q, a, s] = await Promise.all([
      get('listening-q.pdf', 'listening-q.pdf', 'application/pdf'),
      get('listening-a.pdf', 'listening-a.pdf', 'application/pdf'),
      get('listening.mp3', 'listening.mp3', 'audio/mpeg'),
    ]);
    if (!state.materials.includes(m)) return; // 読み込み中に消された
    await attachPdf(m, 'q', q); await attachPdf(m, 'a', a); await attachAudio(m, s);
    toast('サンプルの問題PDF・解答PDF・音声を付けました');
    route();
  } catch (e) {
    toast('サンプルのPDF・音声を読み込めませんでした（教材は使えます）');
  }
}

async function removePdf(m, k) {
  const key = `${m.id}:${k}`;
  await DB.del(key);
  docCache.delete(key);
  if (m.pdf) delete m.pdf[k];
  save();
}

/* ---------- 音声（リスニングなど） ----------
   PDFと同じ IndexedDB に `${mid}:au` で保存する。教材ごとに1つ。 */
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm|mp4)$/i;
function audioDuration(blob) {
  return new Promise((res, rej) => {
    const a = new Audio();
    const url = URL.createObjectURL(blob);
    const done = (fn, v) => { clearTimeout(t); URL.revokeObjectURL(url); a.removeAttribute('src'); fn(v); };
    const t = setTimeout(() => done(res, null), 8000); // 長さが取れない形式でも添付はできるようにする
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(res, Number.isFinite(a.duration) ? a.duration : null);
    a.onerror = () => done(rej, new Error('audio'));
    a.src = url;
  });
}
async function attachAudio(m, file) {
  if (!/^audio\//.test(file.type) && !AUDIO_EXT.test(file.name)) throw new Error('type');
  const buf = await file.arrayBuffer();
  const type = file.type || 'audio/mpeg';
  const dur = await audioDuration(new Blob([buf], { type })); // 再生できないファイルはここで弾く
  await DB.put(`${m.id}:au`, buf);
  m.audio = { name: file.name, type, dur: dur ? Math.round(dur) : null };
  if (au.mid === m.id) dropAudio();
  save();
  try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch (e) { /* 非対応環境は無視 */ }
}
async function removeAudio(m) {
  await DB.del(`${m.id}:au`);
  if (au.mid === m.id) dropAudio();
  delete m.audio;
  save();
}
// 教材に付いているファイル（PDF・音声）をまとめて消す
const removeFiles = (m) => Promise.all([...['q', 'a'].map((k) => removePdf(m, k).catch(() => {})), removeAudio(m).catch(() => {}), removeRecs(m).catch(() => {})]);

/* 音声プレーヤーは #app の外（画面下に固定）に置き、問題を切り替えても止まらないようにする。
   演習では問題ごとに「頭の位置」（q.at 秒）を登録でき、問題が変わるとそこへ移る。
   本番モードでは位置を動かさず、流しっぱなしにする。 */
const au = { mid: null, url: null, err: false, qkey: null, el: null, dock: null, pendingSeek: null, pendingPlay: false };
function dropAudio() {
  if (au.el) { au.el.pause(); au.el.removeAttribute('src'); au.el.load(); }
  if (au.url) URL.revokeObjectURL(au.url);
  Object.assign(au, { mid: null, url: null, err: false, qkey: null, pendingSeek: null, pendingPlay: false });
}
function loadAudio(m) {
  if (au.mid === m.id) return;
  dropAudio();
  au.mid = m.id;
  DB.get(`${m.id}:au`).then((buf) => {
    if (au.mid !== m.id) return;
    if (!buf) throw new Error('missing');
    au.url = URL.createObjectURL(new Blob([buf], { type: m.audio.type || 'audio/mpeg' }));
    au.el.src = au.url;
    au.el.load();
    if (au.pendingSeek != null) { seekAudio(au.pendingSeek); au.pendingSeek = null; }
    if (au.pendingPlay) { au.pendingPlay = false; playAudio(); }
  }).catch(() => { if (au.mid === m.id) { au.err = true; syncDock(); } });
}
function seekAudio(sec) {
  const a = au.el;
  if (!au.url) { au.pendingSeek = sec; return; }
  if (a.readyState >= 1) a.currentTime = sec;
  else a.addEventListener('loadedmetadata', () => { a.currentTime = sec; }, { once: true });
}
function playAudio() {
  if (!au.url) { au.pendingPlay = true; return; }
  const p = au.el.play();
  if (p && p.catch) p.catch(() => toast('▶ を押して音声を流してください'));
}
function dockTarget() {
  const h = location.hash;
  if (h === '#/practice' && session && session.i < session.queue.length) {
    const { mid, n } = session.queue[session.i];
    return { m: find(mid), n, mode: 'practice' };
  }
  const mm = h.match(/^#\/exam\/([\w-]+)$/);
  if (mm && !(exam && (exam.mid !== mm[1] || exam.phase === 'review'))) return { m: find(mm[1]), mode: 'exam' };
  return null;
}
function syncDock() {
  if (!au.dock) {
    au.dock = document.createElement('div');
    au.dock.id = 'audio-dock'; au.dock.hidden = true;
    au.dock.innerHTML = '<div class="ad-in"><div class="ad-name mute small"></div><audio controls preload="auto"></audio><div class="ad-btns"></div></div>';
    document.body.appendChild(au.dock);
    au.el = au.dock.querySelector('audio');
  }
  const t = dockTarget();
  if (!t || !t.m || !t.m.audio) {
    if (!au.dock.hidden) { au.el.pause(); au.dock.hidden = true; document.body.classList.remove('has-dock'); }
    return;
  }
  loadAudio(t.m);
  au.dock.hidden = false; document.body.classList.add('has-dock');
  au.dock.querySelector('.ad-name').textContent = au.err
    ? '音声を読み込めませんでした。教材の設定から添付し直してください'
    : `🎧 ${t.m.audio.name}`;
  let btns = '';
  if (t.mode === 'practice') {
    const q = getQ(t.m, t.n);
    const has = q.at != null;
    btns = `<button class="btn sm" data-act="au-jump" ${has ? '' : 'disabled'}>問${dispNum(t.m, t.n)}の頭へ${has ? `（${fmtSec(q.at)}）` : ''}</button>
      <button class="btn sm" data-act="au-reg">今の位置を問${dispNum(t.m, t.n)}の頭に登録</button>`;
    // 問題が変わったら止めて、その問題の頭へ移る
    const key = `${session.sid}:${session.i}`;
    if (au.qkey !== key) { au.qkey = key; au.el.pause(); if (has) seekAudio(q.at); }
  } else {
    au.qkey = null;
    if (exam && exam.phase === 'run') btns = `<button class="btn sm" data-act="au-back" data-s="5">5秒戻す</button><button class="btn sm" data-act="au-back" data-s="15">15秒戻す</button>`;
  }
  au.dock.querySelector('.ad-btns').innerHTML = btns;
}

/* ---------- 録音（スピーキングなど） ----------
   演習中に自分の答えを録音し、あとで聞き返して振り返る。
   本体は IndexedDB に `${mid}:rec:${n}:${id}`、一覧は q.recs = [{ id, d, dur, type, memo }]。 */
const REC_MAX = 600; // 10分で自動で止める
const REC_RATE = 16000; // 声の聞き返しには16kHzモノラルで十分（1分で約2MB）
let rec = null; // { ctx, stream, src, proc, chunks, rate, mid, n, where, start, timer }
let recBusy = false;
const recKey = (mid, n, id) => `${mid}:rec:${n}:${id}`;
const recUrls = [];
const AC = () => window.AudioContext || window.webkitAudioContext;

/* マイクの音を自分でWAVにする。MediaRecorder はブラウザごとに形式が違い、
   iPhone・iPadのSafariでは録れても再生できないことがあるため使わない。 */
function encodeWav(chunks, inRate, outRate) {
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const all = new Float32Array(total);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  const ratio = Math.max(1, inRate / outRate);
  const len = Math.floor(total / ratio);
  const buf = new ArrayBuffer(44 + len * 2);
  const v = new DataView(buf);
  const str = (off, t) => { for (let i = 0; i < t.length; i++) v.setUint8(off + i, t.charCodeAt(i)); };
  const rate = Math.round(inRate / ratio);
  str(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, len * 2, true);
  for (let i = 0; i < len; i++) {
    // 間引くぶんの平均をとる
    const a = Math.floor(i * ratio), b = Math.min(total, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += all[j];
    const x = Math.max(-1, Math.min(1, b > a ? sum / (b - a) : 0));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return buf;
}
async function recStart(m, n, where, inExam) {
  if (rec || recBusy) return;
  const Ctx = AC();
  if (!Ctx || !navigator.mediaDevices?.getUserMedia) return toast('このブラウザでは録音できません');
  recBusy = true;
  const ctx = new Ctx(); // ボタンを押した流れで作る（iPhone・iPadの制限のため）
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { recBusy = false; ctx.close().catch(() => {}); return toast('マイクを使えませんでした。ブラウザのマイクの許可を確かめてください'); }
  await ctx.resume().catch(() => {});
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const r = (rec = { ctx, stream, src, proc, chunks: [], rate: ctx.sampleRate, mid: m.id, n, where, start: Date.now() });
  recBusy = false;
  proc.onaudioprocess = (e) => { if (!r.done) r.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  src.connect(proc); proc.connect(ctx.destination); // 出力は無音。つながないと動かないブラウザがある
  if (au.el && !inExam) au.el.pause(); // 演習では流している音声が録音に入らないように止める（本番モードは本番どおり流し続ける）
  r.timer = setInterval(() => {
    const sec = (Date.now() - r.start) / 1000;
    const el = document.getElementById('rec-time');
    if (el) el.textContent = fmtSec(sec);
    if (sec >= REC_MAX) recStop();
  }, 500);
  refreshRecCard();
}
function recStop() {
  if (!rec) return;
  const r = rec; rec = null;
  r.done = true;
  clearInterval(r.timer);
  r.dur = Math.round((Date.now() - r.start) / 1000);
  try { r.src.disconnect(); r.proc.disconnect(); } catch (e) { /* ignore */ }
  r.stream.getTracks().forEach((t) => t.stop());
  r.ctx.close().catch(() => {});
  recSave(r);
}
async function recSave(r) {
  const m = find(r.mid);
  if (!m || !r.chunks.length) { refreshRecCard(); return toast('録音できませんでした'); }
  const buf = encodeWav(r.chunks, r.rate, REC_RATE);
  const id = uid();
  await DB.put(recKey(m.id, r.n, id), buf);
  const q = getQ(m, r.n);
  setQ(m, r.n, { recs: [...(q.recs || []), { id, d: new Date().toISOString(), dur: r.dur || null, type: 'audio/wav', memo: '' }] });
  toast(`録音しました（${fmtSec(r.dur || 0)}）`);
  // 本番モードを終えた瞬間に止まった録音は、振り返りの画面に足し直す
  if (!document.getElementById('rec-card') && exam && exam.phase === 'review' && location.hash === `#/exam/${exam.mid}`) route();
  else refreshRecCard();
}
// 前の作りで録った録音（mp4・webm）が再生できないときは、読み直してWAVに作り直し、保存し直す
async function recToWav(key, buf) {
  const Ctx = AC(); if (!Ctx) throw new Error('no audio');
  const ctx = new Ctx();
  try {
    const ab = await new Promise((res, rej) => {
      const p = ctx.decodeAudioData(buf.slice(0), res, rej);
      if (p && p.then) p.then(res, rej);
    });
    const chunks = [];
    for (let c = 0; c < ab.numberOfChannels; c++) chunks.push(ab.getChannelData(c));
    const mono = new Float32Array(ab.length);
    for (const ch of chunks) for (let i = 0; i < ab.length; i++) mono[i] += ch[i] / chunks.length;
    const wav = encodeWav([mono], ab.sampleRate, REC_RATE);
    await DB.put(key, wav);
    const [mid, , n, id] = key.split(':');
    const m = find(mid);
    if (m) { const q = getQ(m, +n); setQ(m, +n, { recs: (q.recs || []).map((x) => (x.id === id ? { ...x, type: 'audio/wav' } : x)) }); }
    return wav;
  } finally { ctx.close().catch(() => {}); }
}
async function recDel(m, n, id) {
  await DB.del(recKey(m.id, n, id));
  const q = getQ(m, n);
  setQ(m, n, { recs: (q.recs || []).filter((x) => x.id !== id) });
}
async function removeRecs(m) {
  for (const [n, q] of Object.entries(m.questions)) {
    for (const x of q.recs || []) await DB.del(recKey(m.id, n, x.id)).catch(() => {});
    delete q.recs;
  }
  save();
}
const recCount = (m, since) => Object.values(m.questions).reduce((a, q) => a + (q.recs || []).filter((x) => !since || x.d >= since).length, 0);
const recWhen = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// 録音1件ぶん（プレーヤー・日時・メモ・削除）
function recRow(m, n, x, latest) {
  return `<div class="rec-row">
    <div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span class="small"><b>${recWhen(x.d)}</b>${x.dur ? ` ・ ${fmtSec(x.dur)}` : ''}${latest ? ' <span class="badge s-ok">最新</span>' : ''}</span>
      <button class="btn sm danger" data-act="rec-del" data-m="${m.id}" data-n="${n}" data-id="${x.id}">削除</button></div>
    <audio controls preload="metadata" data-recsrc="${recKey(m.id, n, x.id)}" data-type="${esc(x.type || '')}"></audio>
    ${x.memo ? `<div class="mute small" style="margin-top:4px">${esc(x.memo)}</div>` : ''}
  </div>`;
}
function recList(m, n, since) {
  const recs = (getQ(m, n).recs || []).filter((x) => !since || x.d >= since).reverse();
  return recs.map((x, i) => recRow(m, n, x, i === 0 && recs.length > 1)).join('');
}
// 演習画面の録音カード（中身だけ差し替えられるように id を付ける）
function recCardInner(m, n) {
  const on = rec && rec.mid === m.id && rec.n === n;
  const since = recTarget()?.since; // 本番モードでは、この回に録った分だけ出す
  const list = recList(m, n, since);
  return `<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div class="panel-title" style="font-size:15px;margin:0">録音</div>
      ${on ? `<span class="rec-live"><i></i><span id="rec-time">${fmtSec((Date.now() - rec.start) / 1000)}</span></span>` : ''}</div>
    <button class="btn block ${on ? 'danger' : 'primary'}" style="margin-top:8px" data-act="${on ? 'rec-stop' : 'rec-start'}">${on ? '■ 止めて保存' : '● 録音する'}</button>
    ${list ? `<div class="mute small" style="margin-top:10px">${since ? 'この回の録音（新しい順）' : 'この問題の録音（新しい順）。前の録音と聞き比べられます'}</div>${list}`
      : `<div class="mute small" style="margin-top:8px">${since ? 'ほかの問題に移ると、録音は止まって保存されます。振り返りで聞き返して判定できます。' : '答えを声に出して録音すると、聞き返して判定できます。'}</div>`}`;
}
// 今の画面で録音できる問題（演習の今の問題・本番モードで開いている問題）
function recTarget() {
  if (location.hash === '#/practice' && session && session.i < session.queue.length) {
    const { mid, n } = session.queue[session.i];
    return { m: find(mid), n, where: `${session.sid}:${session.i}` };
  }
  if (exam && exam.phase === 'run' && location.hash === `#/exam/${exam.mid}`) {
    return { m: find(exam.mid), n: exam.cur, where: `exam:${exam.start}:${exam.cur}`, since: new Date(exam.start).toISOString(), exam: true };
  }
  return null;
}
function refreshRecCard() {
  const card = document.getElementById('rec-card');
  if (!card) return;
  const t = recTarget();
  if (!t || !t.m) return;
  card.innerHTML = recCardInner(t.m, t.n);
  mountRecs(card);
}
// 録音のプレーヤーに中身を入れる（画面を描くたびに前のURLは捨てる）
// blob: のURLで再生できないとき（iPadのSafariなど）は、data: のURLで入れ直す
function mountRecs(root) {
  root.querySelectorAll('audio[data-recsrc]').forEach(async (a) => {
    const key = a.dataset.recsrc;
    const buf = await DB.get(key).catch(() => null);
    if (!a.isConnected) return;
    const fail = () => a.isConnected && a.replaceWith(Object.assign(document.createElement('div'), { className: 'mute small', textContent: 'この録音は再生できませんでした' }));
    if (!buf) return fail();
    const blobUrl = (b) => { const url = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); recUrls.push(url); return url; };
    let wav = buf;
    if (a.dataset.type !== 'audio/wav') {
      // 前の作りの録音（mp4・webm）はWAVに作り直して保存し直す
      try { wav = await recToWav(key, buf); a.dataset.type = 'audio/wav'; } catch (e) { return fail(); }
      if (!a.isConnected) return;
    }
    // iPadのSafariは再生を押すまで読み込まないので、待っても来ないことは失敗にしない。
    // 読めない・長さが0と分かったときだけ、次の入れ方に切り替える。
    let switching = false;
    const bad = async () => {
      if (switching) return;
      if (a.src.startsWith('data:')) return fail();
      switching = true;
      a.src = `data:audio/wav;base64,${await bufToB64(wav)}`; a.load();
      switching = false;
    };
    a.addEventListener('error', bad);
    a.addEventListener('loadedmetadata', () => { if (!(a.duration > 0)) bad(); });
    a.src = blobUrl(wav);
  });
}
// 演習の別の問題・別の画面に移ったら、録音中のものは止めて保存する
function recGuard() {
  if (!rec) return;
  if (recTarget()?.where !== rec.where) recStop();
}

/* PDFビューア。1ページずつcanvasに描画し、ページ送りだけを提供する。 */
const viewers = {}; // 'q' | 'a' -> { mid, doc, page, token }
async function mountViewer(k, el, m, startPage) {
  const wrap = el.querySelector('.pdfv-wrap');
  try {
    const doc = await loadDoc(m.id, k);
    const v = (viewers[k] = { mid: m.id, doc, page: Math.min(Math.max(1, startPage || 1), doc.numPages), token: 0, el, edit: false, red: false, sel: null, peek: new Set() });
    bindMaskLayer(k);
    await drawViewer(k);
  } catch (e) {
    wrap.innerHTML = `<div class="warn" style="margin:12px">${location.protocol === 'file:'
      ? 'PDFの表示にはサーバー経由（http/https）で開く必要があります。'
      : 'PDFを読み込めませんでした。設定画面から添付し直してください。'}</div>`;
  }
}

async function drawViewer(k) {
  const v = viewers[k];
  if (!v || !v.el.isConnected) return;
  const token = ++v.token;
  const page = await v.doc.getPage(v.page);
  if (token !== v.token) return;
  const base = page.getViewport({ scale: 1 });
  const wrap = v.el.querySelector('.pdfv-wrap');
  const cssW = Math.max(200, wrap.clientWidth || 340);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const vp = page.getViewport({ scale: (cssW / base.width) * dpr });
  const canvas = v.el.querySelector('canvas');
  canvas.width = Math.floor(vp.width);
  canvas.height = Math.floor(vp.height);
  canvas.style.width = '100%';
  if (v.task) { try { v.task.cancel(); } catch (e) { /* ignore */ } }
  v.task = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
  try { await v.task.promise; } catch (e) { return; }
  if (token !== v.token) return;
  v.el.querySelector('.pg').textContent = `${v.page} / ${v.doc.numPages}`;
  if (session) session.lastPage[`${v.mid}:${k}`] = v.page;
  updateRegButton(k);
  v.sel = null; v.peek = new Set();
  renderMasks(k);
}

function updateRegButton(k) {
  const v = viewers[k];
  if (!v || !session) return;
  const btn = v.el.querySelector('[data-act="pv-reg"]');
  if (!btn) return;
  const { mid, n } = session.queue[session.i];
  const q = getQ(find(mid), n);
  const reg = k === 'q' ? q.page : q.apage;
  const word = k === 'q' ? '問題' : '解答';
  btn.textContent = reg === v.page ? `✓ ${word}ページ登録済み` : `このページを${word}ページに登録`;
  btn.disabled = reg === v.page;
}

/* ---------- 赤シート：PDFのページに「隠す枠」を置き、赤シートモードでその部分を消す ----------
   枠はページの幅・高さに対する割合(0〜1)で state.masks['教材ID:q|a'][ページ] に保存する（拡大縮小しても同じ場所）。 */
const MK_MIN = 0.015;
const mkList = (v, create) => {
  const key = `${v.mid}:${Object.keys(viewers).find((x) => viewers[x] === v)}`;
  state.masks = state.masks && typeof state.masks === 'object' ? state.masks : {};
  if (create) { state.masks[key] = state.masks[key] || {}; state.masks[key][v.page] = state.masks[key][v.page] || []; }
  return (state.masks[key] && state.masks[key][v.page]) || [];
};
const mkClamp = (n) => Math.min(1, Math.max(0, n));
function renderMasks(k) {
  const v = viewers[k];
  if (!v || !v.el || !v.el.isConnected) return;
  const layer = v.el.querySelector('.mk-layer');
  if (!redOn(find(v.mid))) { layer.innerHTML = ''; return; } // オフの教材では、つくってある枠も出さない（枠は消さずに残す）
  const list = mkList(v, false);
  v.el.classList.toggle('mk-edit', !!v.edit);
  v.el.classList.toggle('mk-red', !!v.red);
  v.el.querySelector('[data-act="pv-edit"]').classList.toggle('on', !!v.edit);
  v.el.querySelector('[data-act="pv-red"]').classList.toggle('on', !!v.red);
  v.el.querySelector('.mk-tools').hidden = !v.edit;
  layer.innerHTML = list.map((r, i) => {
    const cover = v.red && !v.edit && !v.peek.has(i);
    const sel = v.edit && v.sel === i;
    return `<div class="mk${cover ? ' cover' : ''}${sel ? ' sel' : ''}" data-i="${i}" ${v.red && !v.edit ? `data-act="mk-peek" data-k="${k}"` : ''}
      style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%">${sel
      ? ['nw', 'ne', 'sw', 'se'].map((h) => `<span class="hd ${h}" data-h="${h}"></span>`).join('') : ''}</div>`;
  }).join('');
}
function bindMaskLayer(k) {
  const v = viewers[k];
  const layer = v.el.querySelector('.mk-layer');
  let drag = null;
  const pt = (e) => { const b = layer.getBoundingClientRect(); return { x: mkClamp((e.clientX - b.left) / b.width), y: mkClamp((e.clientY - b.top) / b.height) }; };
  layer.addEventListener('pointerdown', (e) => {
    if (!v.edit) return;
    const p = pt(e);
    const list = mkList(v, true);
    const hd = e.target.closest('.hd');
    const box = e.target.closest('.mk');
    if (hd && v.sel != null) {
      const r = list[v.sel]; const h = hd.dataset.h;
      // 動かさない側の角（反対側）を固定して、ドラッグした角だけ動かす
      drag = { t: 'size', i: v.sel, ax: h.includes('w') ? r.x + r.w : r.x, ay: h.includes('n') ? r.y + r.h : r.y };
    } else if (box) {
      const i = +box.dataset.i; v.sel = i; const r = list[i];
      drag = { t: 'move', i, dx: p.x - r.x, dy: p.y - r.y };
    } else {
      list.push({ x: p.x, y: p.y, w: 0, h: 0 });
      v.sel = list.length - 1;
      drag = { t: 'new', i: v.sel, ax: p.x, ay: p.y };
    }
    try { layer.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
    renderMasks(k);
  });
  layer.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const list = mkList(v, true); const r = list[drag.i]; if (!r) return;
    const p = pt(e);
    if (drag.t === 'move') {
      r.x = Math.min(1 - r.w, Math.max(0, p.x - drag.dx));
      r.y = Math.min(1 - r.h, Math.max(0, p.y - drag.dy));
    } else {
      r.x = Math.min(drag.ax, p.x); r.y = Math.min(drag.ay, p.y);
      r.w = Math.abs(p.x - drag.ax); r.h = Math.abs(p.y - drag.ay);
    }
    renderMasks(k);
    e.preventDefault();
  });
  const end = () => {
    if (!drag) return;
    const list = mkList(v, true); const r = list[drag.i];
    const m = find(v.mid);
    if (r && (r.w < MK_MIN || r.h < MK_MIN)) {
      const last = drag.t === 'new' && m && m.mkSize;
      if (last) {
        // ドラッグせずにタップしたら、前と同じ大きさの枠を、タップした位置を真ん中にして置く（ワークの空欄はだいたい同じ大きさなので）
        r.w = Math.min(1, last.w); r.h = Math.min(1, last.h);
        r.x = mkClamp(Math.min(1 - r.w, drag.ax - r.w / 2)); r.y = mkClamp(Math.min(1 - r.h, drag.ay - r.h / 2));
      } else { list.splice(drag.i, 1); v.sel = null; } // 小さすぎる枠は作らない
    } else if (r && m && drag.t !== 'move') m.mkSize = { w: r.w, h: r.h }; // 作った・大きさを変えた枠の大きさを、教材ごとに覚えておく
    drag = null; save(); renderMasks(k);
  };
  layer.addEventListener('pointerup', end);
  layer.addEventListener('pointercancel', end);
}

function viewerHtml(k, label, noReg, m) {
  const red = redOn(m);
  return `<section class="card pdfv" data-v="${k}">
    <div class="pdfv-bar"><span class="mute small">${label}</span>
      <div class="row"><button class="icon-btn sm" data-act="pv-prev" data-k="${k}" aria-label="前のページ">‹</button>
      <span class="pg small">–</span>
      <button class="icon-btn sm" data-act="pv-next" data-k="${k}" aria-label="次のページ">›</button></div></div>
    ${red ? `<div class="row mk-bar"><button class="chip" data-act="pv-edit" data-k="${k}">隠す</button><button class="chip" data-act="pv-red" data-k="${k}">赤シート</button></div>` : ''}
    <div class="mk-tools small mute" hidden>斜めにドラッグして枠をつくる ／ 何もないところをタップで、前と同じ大きさの枠を置く ／ 枠をドラッグで移動 ／ 角をドラッグで大きさを変える
      <div class="row" style="margin-top:6px"><button class="chip" data-act="mk-del" data-k="${k}">選んだ枠を消す</button><button class="chip" data-act="mk-clear" data-k="${k}">このページの枠を全部消す</button></div></div>
    <div class="pdfv-wrap"><canvas></canvas><div class="mk-layer"></div></div>
    ${noReg ? '' : `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="pv-reg" data-k="${k}">このページを登録</button></div>`}
  </section>`;
}

/* ---------- domain ---------- */
const allNums = (m) => Array.from({ length: m.count }, (_, i) => i + 1);
const blankQ = () => ({ status: 'new', streak: 0, due: null, last: null, n: 0, memo: '', title: '', loc: '', page: null, apage: null, at: null });
const getQ = (m, n) => ({ ...blankQ(), ...(m.questions[n] || {}) });
function setQ(m, n, patch) { m.questions[n] = { ...getQ(m, n), ...patch }; save(); }

function counts(m, nums) {
  const c = { new: 0, weak: 0, ok: 0, auto: 0 };
  for (const n of nums) c[getQ(m, n).status]++;
  return c;
}

function parseRange(str, max) {
  const set = new Set();
  String(str || '')
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
    .replace(/[－−—―]/g, '-')
    .split(/[,、，\s]+/)
    .forEach((tok) => {
      const mm = tok.match(/^(\d+)(?:[-〜~ー–](\d+))?$/);
      if (!mm) return;
      let a = +mm[1];
      let b = mm[2] ? +mm[2] : a;
      if (a > b) [a, b] = [b, a];
      for (let i = Math.max(1, a); i <= Math.min(max, b); i++) set.add(i);
    });
  return [...set].sort((x, y) => x - y);
}

/* 表示用の問題番号。章がある教材では「章-章内番号」（例：2-1）で出し、
   章に book がある教材では「本-本内番号」（例：A-1）で出す。
   章がない教材や、どの章の範囲にも入らない番号は通し番号のまま出す。
   表示だけの関数で、保存・判定・復習のキー（通し番号 n）には触らない。 */
const _dispCache = new WeakMap(); // 教材オブジェクト -> {fp, segs}
function dispSegs(m) {
  const chs = (m && m.chapters) || [];
  let fp = (m ? m.count : 0) + '|';
  for (const c of chs) {
    fp += (c.book || '') + '/' + (c.name || '') + '/';
    for (const it of c.items || []) fp += (it.range || '') + ',';
    fp += ';';
  }
  const hit = _dispCache.get(m);
  if (hit && hit.fp === fp) return hit.segs;
  const segs = [];
  for (let ci = 0; ci < chs.length; ci++) {
    const set = new Set();
    for (const it of chs[ci].items || []) for (const n of parseRange(it.range, m.count)) set.add(n);
    if (!set.size) continue;
    segs.push({ ci, set, lo: Math.min(...set) });
  }
  const bookMin = {};
  for (const s of segs) {
    const b = chs[s.ci].book;
    if (!b) continue;
    if (bookMin[b] === undefined || s.lo < bookMin[b]) bookMin[b] = s.lo;
  }
  for (const s of segs) {
    const b = chs[s.ci].book || '';
    s.book = b;
    s.base = b ? bookMin[b] : s.lo;
    s.short = b ? (String(b).replace(/^数学/, '') || String(b)) : '';
  }
  _dispCache.set(m, { fp, segs });
  return segs;
}
function dispNum(m, n) {
  n = +n;
  for (const s of dispSegs(m)) {
    if (s.set.has(n)) return s.book ? `${s.short}-${n - s.base + 1}` : `${s.ci + 1}-${n - s.lo + 1}`;
  }
  return String(n);
}

/* ---------- 本・章のまとまり（範囲マップ用） ---------- */
// 章を本ごとにまとめる（連続する同じ book を1グループに）。book のない章は1章ずつ。
function bookGroups(m) {
  const groups = [];
  (m.chapters || []).forEach((c, ci) => {
    const b = c.book || '';
    const last = groups[groups.length - 1];
    if (b && last && last.book === b) last.chapters.push(ci);
    else groups.push({ book: b, chapters: [ci] });
  });
  return groups;
}
/* 判定の分類（未理解／理解／自動化）と連続回数
   理解を3回連続 → 自動化。自動化から「理解」に落ちたら、あと2回で再び自動化。
   演習・本番モードなど（一問一答以外）の復習日は、ここの days（未理解 → 翌日 / 理解 → 3日後 → 7日後 / 自動化 → 30日後）で決める。
   一問一答だけは、復習日を FSRS（srs.js）で決める（ここの days は、FSRS のライブラリが読み込まれる前の控え）。 */
function schedule(q, status) {
  let streak = q.streak || 0;
  let days;
  if (status === 'weak') { streak = 0; days = 1; }
  else if (status === 'ok') {
    streak = (q.status === 'auto' ? 1 : streak) + 1;
    if (streak >= 3) { status = 'auto'; days = 30; } else days = streak === 1 ? 3 : 7;
  } else { streak = Math.max(streak, 3); days = 30; }
  return { status, streak, days };
}

/* 判定を記録する。
   未理解／理解／自動化と連続回数（画面に出る分類）は、これまでの schedule() のまま決める。
   「次にいつ出すか」（復習日）は、一問一答だけ FSRS（srs.js）で決め、ほかの教材はこれまでの固定の間隔のまま。
   opt.rating: FSRS の評価（一問一答テストの「答える前の自信 × 正解か」から作ったもの）。なければ判定から読みかえる */
function judge(m, n, picked, memo, opt = {}) {
  const q = getQ(m, n);
  let r = schedule(q, picked), keepDue = false;
  // 一問一答: 短期記憶のまま自動化にならないように、できた回数は「復習日が来てから」だけ進める
  if (m.deck && picked === 'ok') {
    if (q.status === 'auto') r = { status: 'auto', streak: Math.max(q.streak || 0, 3), days: 30 }; // 卒業したカードは、できたら卒業のまま
    else if (q.status === 'ok' && q.due && q.due > today()) { r = { status: 'ok', streak: q.streak || 1, days: 0 }; keepDue = true; } // 復習日の前の解き直しは、進めない（間違えたときだけ落とす）
  }
  // FSRS を使うのは一問一答だけ。復習日の前の解き直し（keepDue）は、FSRS の状態も復習日も動かさない
  const sr = !m.deck || keepDue || !SRS ? null : srsReview(q, opt.rating ?? SRS.ratingForJudge(picked));
  // 続けて速く正解した回数（自動化の目安。0〜2）。一問一答は「答える前から分かる」で正解、ほかの教材は教材の正解の時間のまん中×0.7以内（時間がなければ「自動化」を選んだとき）
  const fast = picked !== 'weak' && (opt.fast ?? (opt.sec && !m.deck && LOAD ? (() => { const t = matSec(m); return t.measured ? LOAD.isFast(opt.sec, t.sec) : null; })() : null) ?? picked === 'auto');
  const fc = keepDue ? fcOf(q) : fast ? Math.min(LOAD ? LOAD.FAST_NEED : 2, fcOf(q) + 1) : 0;
  m.questions[n] = {
    ...q, status: r.status, streak: r.streak, due: m.deck && r.status === 'auto' ? null : keepDue ? q.due : sr ? sr.due : addDays(r.days), // 一問一答は、自動化（3回連続で分かる）になったら卒業。もう復習日を出さない
    ...(sr ? { fsrs: sr.fsrs } : {}),
    last: today(), n: (q.n || 0) + 1, memo: memo ?? q.memo, fc,
    first: q.first || (q.last && q.status !== 'new' ? q.last : today()), // はじめて判定した日（以前の版のデータは、前回の日で代わりにする）
  };
  state.days = state.days || {};
  state.days[today()] = (state.days[today()] || 0) + 1; // 日ごとの演習数（連続日数用。一問一答も含む）
  if (m.deck) { state.deckDays = state.deckDays || {}; state.deckDays[today()] = (state.deckDays[today()] || 0) + 1; } // 一問一答の分は、直近7日の棒グラフには数えない
  save();
  return r;
}

/* 「もう解いた問題」: アプリを使う前に解いた問題を、最初から「理解」にする（一問一答以外）。
   まだ判定していない問題だけ。復習が一度に押し寄せないよう、復習日を2〜15日後に散らす。
   演習の記録（state.days）には数えない（今日解いたわけではないので）。last も入れない */
function markSolved(m, str) {
  if (m.deck) return 0;
  const nums = parseRange(str, m.count).filter((n) => getQ(m, n).status === 'new');
  nums.forEach((n, i) => { m.questions[n] = { ...getQ(m, n), status: 'ok', streak: 1, due: addDays(2 + (i % 14)), n: 1, pre: true }; });
  if (nums.length) save();
  return nums.length;
}

/* FSRS（srs.js）とのつなぎ。一問一答だけで使う。ライブラリの準備前（読み込み直後の一瞬）は null を返し、呼ぶ側はこれまでの間隔を使う */
const SRS = window.OrbitSRS;
const srsReview = (q, rating) => (SRS && SRS.isReady() ? SRS.review(q, rating, new Date()) : null);
// 判定ボタンに出す「次に出る日」（今日から何日後か）。一問一答以外と、準備前はこれまでの間隔
function srsDays(m, q, picked) {
  const p = m.deck && SRS && SRS.isReady() ? SRS.preview(q, SRS.ratingForJudge(picked), new Date()) : null;
  return p ? p.days : schedule(q, picked).days;
}
// 今出してよいか（復習日が今日以前）。一問一答の短期ステップ中のカードは、テストの外ではその時刻（1分後）が来てから
const isDueQ = (m, q) => (m.deck && SRS ? SRS.isDue(q, new Date()) : !!q.due && q.due <= today());

function dueList(mids) {
  const out = [];
  for (const m of state.materials) {
    if (mids ? !mids.includes(m.id) : m.hidden || m.deck) continue; // 全体の復習には一問一答を混ぜない（一問一答は、デッキのテスト画面の「今日の復習」でやる）
    for (const [k, q] of Object.entries(m.questions)) {
      const n = Number(k);
      if (isDueQ(m, q) && n <= m.count) out.push({ mid: m.id, n, status: q.status, due: q.due, at: m.deck && SRS ? SRS.dueTime(q) : 0 });
    }
  }
  // 教材ごとにまとめる（参考書を何度も持ち替えないように）。順番はホームの教材一覧と同じ。
  // その中では、未理解を先に、次に復習日の早いもの（一問一答は、同じ日なら due の時刻の早いもの）から
  const order = new Map(state.materials.map((m, i) => [m.id, i]));
  out.sort((a, b) => order.get(a.mid) - order.get(b.mid) || (a.status === 'weak' ? 0 : 1) - (b.status === 'weak' ? 0 : 1) || a.due.localeCompare(b.due) || a.at - b.at || a.n - b.n);
  return out;
}

/* 一問一答の短期ステップのカードを、テスト・演習の中に戻すための控え。
   byScreen: テストでは時刻を待たずに「次の画面」に戻す。演習（1枚ずつ）では、すぐ次の問題にならないよう時刻（1分後）が来てから。
   pend: Map(問題のキー → { mid, n, at:出してよい時刻 }), back: Map(キー → 戻した回数) */
function srsHold(pend, back, m, n, byScreen = false) {
  const key = `${m.id}:${n}`;
  const q = getQ(m, n);
  if (!m.deck || !SRS || !SRS.inSteps(q) || !q.due) { pend.delete(key); return; } // 一問一答以外・1日以上先・卒業したカードは、このセッションでは戻さない
  if ((back.get(key) || 0) >= SRS.SESSION_RETURN_MAX) { pend.delete(key); return; } // 戻しすぎない。残りはホームの「今日の復習」に、時間が来たら出る
  pend.set(key, { mid: m.id, n, at: byScreen ? 0 : new Date(q.fsrs.due).getTime() });
}
// 時間が来たカードを、早いものから取り出す
function srsTake(pend, back, now = Date.now()) {
  const ready = [...pend.entries()].filter(([, x]) => x.at <= now).sort((a, b) => a[1].at - b[1].at);
  for (const [key] of ready) { pend.delete(key); back.set(key, (back.get(key) || 0) + 1); }
  return ready.map(([, x]) => x);
}

/* ---------- タイマー（1問あたりの時間） ----------
   合計の勉強時間は集計も表示もしない。時間は「どれだけ身についたか」の物差しとして使う。
   1回目は測るだけ。2回目からは目安時間（1回目の7割か自己ベストの短いほう）と比べて色を変える。
   問題ごとの記録: t1=1回目 / tl=前回 / tp=その前 / tb=自己ベスト / goal=手で決めた目安（秒） / tu=前回を記録する前の値 */
// これより長いのは置きっぱなしとみなして記録しない。
// 基本は90分。1回目が45分を超える長い問題は「1回目の2倍」。1回目はまだ基準がないので3時間まで。
const timeCap = (q) => (q.t1 ? Math.max(90 * 60, q.t1 * 2) : 180 * 60);
const timerOn = (m) => !!m.count && (m.timer ?? m.kind !== '参考書');
const fmtSec = (sec) => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600); const mm = Math.floor((sec % 3600) / 60); return h ? `${h}:${pad(mm)}:${pad(sec % 60)}` : `${mm}:${pad(sec % 60)}`; };
function goalOf(q) {
  if (q.goal) return q.goal;
  if (!q.t1) return null;
  return Math.max(5, Math.round(Math.min(q.t1 * 0.7, q.tb || q.t1)));
}
// 「2:30」「2.5」「3」(分) を秒にする。空なら null（自動）
function parseDur(v) {
  const t = String(v || '').trim().replace(/[０-９：．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!t) return null;
  const mm = t.match(/^(\d+):(\d{1,2})$/);
  if (mm) return (+mm[1]) * 60 + (+mm[2]) || null;
  const f = parseFloat(t);
  return f > 0 ? Math.round(f * 60) : null;
}
function recordTime(m, n, sec) {
  const q = getQ(m, n);
  // tu = 記録する前の値。「前回の時間だけ消す」で1回分だけ戻せるようにする
  setQ(m, n, { t1: q.t1 || sec, tp: q.tl || null, tl: sec, tb: Math.min(q.tb || sec, sec),
    tu: { t1: q.t1 || null, tp: q.tp || null, tl: q.tl || null, tb: q.tb || null } });
}
// 前回とその前の比べ方（数字を隠す設定でも使う）
function timeTrend(q) {
  if (!q.tl || !q.tp) return '';
  const d = q.tl - q.tp;
  return Math.abs(d) <= Math.max(1, q.tp * 0.05) ? 'ほぼ同じ' : d < 0 ? '前より速い' : '前より遅い';
}
const elapsed = () => {
  const t = session && session.timer;
  if (!t) return 0;
  return (t.acc + (t.pausedAt ? 0 : Date.now() - t.start)) / 1000;
};
function timerHtml(m, q) {
  if (!timerOn(m)) return '';
  return `<button class="timer" id="timer" data-act="timer-pause" aria-label="タイマー"><span class="tm-main"></span><span class="tm-sub"></span><i class="tm-bar"><b></b></i></button>`;
}
function drawTimer() {
  const el = document.getElementById('timer');
  if (!el || !session || !session.timer) return;
  const t = session.timer;
  const sec = elapsed();
  const goal = t.goal;
  const hide = theme.timerHide === 'on';
  let st = 'run', main, sub;
  if (!goal) {
    main = hide ? '計測中' : fmtSec(sec);
    sub = '';
  } else {
    const r = sec / goal;
    st = r >= 1 ? 'over' : r >= 0.8 ? 'near' : 'run';
    main = hide ? (st === 'over' ? '目安を超えたよ' : st === 'near' ? 'もうすぐ目安' : '目安まで余裕あり')
      : st === 'over' ? `＋${fmtSec(sec - goal)}` : fmtSec(sec);
    sub = hide ? '' : `目安 ${fmtSec(goal)}`;
  }
  if (t.pausedAt) { st += ' paused'; sub = '一時停止中・タップで再開'; }
  el.className = 'timer ' + st + (goal ? ' has-goal' : '');
  el.querySelector('.tm-main').textContent = main;
  el.querySelector('.tm-sub').textContent = sub;
  el.querySelector('.tm-bar b').style.width = goal ? `${Math.min(100, (sec / goal) * 100)}%` : '0';
}
setInterval(drawTimer, 1000);

const itemsOf = (m) => (m.chapters || []).flatMap((c) => c.items);

/* 項目が指す問題: 自分の教材の範囲 + 他の教材(演習PDFなど)から紐づけた範囲 */
function itemTargets(m, it) {
  const out = [{ m, nums: parseRange(it.range, m.count) }];
  for (const l of it.links || []) {
    if (l.iid) continue; // 項目どうしの紐づけは問題を持たない
    const lm = find(l.mid);
    if (lm) out.push({ m: lm, nums: parseRange(l.range, lm.count) });
  }
  return out.filter((t) => t.nums.length);
}
function itemCounts(m, it) {
  const c = { new: 0, weak: 0, ok: 0, auto: 0 };
  let total = 0;
  for (const t of itemTargets(m, it)) {
    const k = counts(t.m, t.nums);
    for (const s in c) c[s] += k[s];
    total += t.nums.length;
  }
  return { c, total };
}
/* ある問題に関連する項目（どの参考書のどこを見直すか） */
function relatedItems(mid, n) {
  const out = [];
  for (const book of state.materials) {
    for (const it of itemsOf(book)) {
      const own = book.id === mid && parseRange(it.range, book.count).includes(n);
      const linked = (it.links || []).some((l) => {
        const lm = find(l.mid);
        return !l.iid && l.mid === mid && lm && parseRange(l.range, lm.count).includes(n);
      });
      if (own || linked) out.push({ book, it });
    }
  }
  // 見つかった項目と「項目どうし」で紐づいている別の参考書の項目も出す
  const seen = new Set(out.map((x) => x.it.id));
  for (const { book, it } of out.slice()) {
    for (const x of itemPeers(book, it)) {
      if (!seen.has(x.it.id)) { seen.add(x.it.id); out.push({ book: x.book, it: x.it }); }
    }
  }
  return out;
}
const findItem = (mid, iid) => {
  const book = find(mid);
  const it = book && itemsOf(book).find((i) => i.id === iid);
  return it ? { book, it } : null;
};
/* 項目どうしの紐づけ（問題番号なし）。片方にだけ保存して、両方の項目に表示する */
function itemPeers(m, it) {
  const out = [];
  (it.links || []).forEach((l, idx) => {
    const t = l.iid && findItem(l.mid, l.iid);
    if (t) out.push({ ...t, ownM: m.id, ownI: it.id, idx });
  });
  for (const book of state.materials) {
    for (const o of itemsOf(book)) {
      (o.links || []).forEach((l, idx) => {
        if (l.iid === it.id && l.mid === m.id) out.push({ book, it: o, ownM: book.id, ownI: o.id, idx });
      });
    }
  }
  return out;
}

/* 項目名をくらべるための正規化（空白・全角半角の違いを無視） */
const normName = (v) => String(v || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
const linkedPair = (m, it, b, o) => itemPeers(m, it).some((p) => p.book.id === b.id && p.it.id === o.id);
/* 別の教材 b の中で、項目 it と同じ名前の項目（同じ章名を優先） */
function sameItemIn(m, it, b) {
  const key = normName(it.name);
  const ch = (m.chapters || []).find((c) => c.items.includes(it));
  let hit = null;
  for (const c of b.chapters || []) for (const o of c.items) {
    if (normName(o.name) !== key) continue;
    if (ch && normName(c.name) === normName(ch.name)) return o;
    hit = hit || o;
  }
  return hit;
}
/* 範囲マップが同じ（同じ名前の項目がある）教材ごとの、紐づけ候補 */
function sameMapPairs(m) {
  return state.materials.filter((b) => b.id !== m.id).map((b) => {
    const pairs = itemsOf(m).map((it) => ({ it, o: sameItemIn(m, it, b) })).filter((x) => x.o);
    const linked = pairs.filter((x) => linkedPair(m, x.it, b, x.o));
    return { b, pairs, linked, fresh: pairs.filter((x) => !linked.includes(x)) };
  }).filter((x) => x.pairs.length);
}

function parseToc(text) {
  const chapters = [];
  let cur = null;
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    const isItem = /^\s+|^[-・*]\s*/.test(raw);
    const line = raw.trim().replace(/^[-・*]\s*/, '');
    if (!isItem) { cur = { id: uid(), name: line, items: [] }; chapters.push(cur); continue; }
    if (!cur) { cur = { id: uid(), name: '未分類', items: [] }; chapters.push(cur); }
    const mm = line.match(/^(.*?)[\s　]+([\d０-９,、，\-〜~ー–－−—―\s]+)$/);
    cur.items.push({ id: uid(), name: (mm ? mm[1] : line).trim(), range: mm ? mm[2].trim() : '', note: '', links: [] });
  }
  return chapters;
}

function mergeChapters(m, chapters) {
  m.chapters = m.chapters || [];
  for (const c of chapters) {
    const ex = m.chapters.find((x) => x.name === c.name);
    if (ex) ex.items.push(...c.items); else m.chapters.push(c);
  }
  save();
}

/* ---------- layout ---------- */
/* ---------- 集中タイマー（ポモドーロ・ストップウォッチ） ----------
   設定でオンにした人だけ、画面の上にストップウォッチの記号が出る。時間を区切る・測るための道具で、時間はどこにも記録しない（合計も出さない）。
   動いている状態だけを localStorage に置く（スタートした時刻から計算するので、アプリを閉じても止まらない）。
   ポモドーロは、集中・休憩が終わるたびに止まって、次を押すまで進まない（閉じているあいだに勝手に進まないように）。
   アプリを閉じているあいだは音を鳴らせないので、戻ったときに「終わっていました」と出す。 */
const FOCUS_KEY = 'orbit-focus';
const focusOn = () => theme.focus === 'on';
const focusCfg = () => ({
  focus: +theme.focusMin || 25, short: +theme.focusShort || 5, long: +theme.focusLong || 15, every: +theme.focusEvery || 4,
  sound: theme.focusSound !== 'off', wake: theme.focusWake === 'on',
});
const PHASE = { focus: '集中', short: '休憩', long: '長い休憩' };
const focusBlank = () => ({ mode: 'pomo', open: false, pomo: { phase: 'focus', round: 0, endAt: null, left: null, ended: null }, sw: { start: null, acc: 0 } });
let focus = (() => {
  try { const s = JSON.parse(localStorage.getItem(FOCUS_KEY)); if (s && s.pomo && s.sw) return { ...focusBlank(), ...s, open: false }; } catch (e) { /* ignore */ }
  return focusBlank();
})();
function focusSave() { try { localStorage.setItem(FOCUS_KEY, JSON.stringify(focus)); } catch (e) { /* 保存できなくても、開いているあいだは動く */ } }
const phaseMin = (ph) => focusCfg()[ph];
const pomoLeft = () => { const p = focus.pomo; return p.endAt ? Math.max(0, p.endAt - Date.now()) : p.left != null ? p.left : phaseMin(p.phase) * 60000; };
const pomoRunning = () => !!focus.pomo.endAt;
const swMs = () => focus.sw.acc + (focus.sw.start ? Date.now() - focus.sw.start : 0);
const fmtClock = (ms, hours) => {
  const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); const mm = Math.floor((s % 3600) / 60); const ss = s % 60;
  return (h || hours ? `${h}:${String(mm).padStart(2, '0')}` : String(mm)) + `:${String(ss).padStart(2, '0')}`;
};
// 次のフェーズ: 集中のあとは休憩（every 回ごとに長い休憩）、休憩のあとは集中
const nextPhase = () => (focus.pomo.phase !== 'focus' ? 'focus' : (focus.pomo.round + 1) % focusCfg().every === 0 ? 'long' : 'short');

let audioCtx = null;
function focusAudioUnlock() {
  // iPhone は、ボタンを押したときに音の準備をしておかないと、あとで鳴らせない
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) { audioCtx = null; }
}
function focusBeep() {
  if (!focusCfg().sound || !audioCtx) return;
  try {
    const t0 = audioCtx.currentTime;
    [0, 0.35, 0.7].forEach((d) => {
      const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.3, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.25);
      o.connect(g).connect(audioCtx.destination); o.start(t0 + d); o.stop(t0 + d + 0.3);
    });
  } catch (e) { /* 鳴らせなくても止めない */ }
  try { navigator.vibrate?.([200, 100, 200]); } catch (e) { /* 非対応 */ }
}

// 画面を消さない（対応している端末だけ）。動いているあいだだけ
let wakeLock = null;
async function focusWake() {
  const want = focusOn() && focusCfg().wake && (pomoRunning() || !!focus.sw.start) && document.visibilityState === 'visible';
  if (want && !wakeLock && navigator.wakeLock) {
    try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch (e) { wakeLock = null; }
  } else if (!want && wakeLock) { try { await wakeLock.release(); } catch (e) { /* ignore */ } wakeLock = null; }
}

// フェーズが終わっていたら止めて、知らせる
function focusCheckEnd() {
  const p = focus.pomo;
  if (!p.endAt || Date.now() < p.endAt) return;
  const late = Date.now() - p.endAt;
  const was = p.phase;
  if (was === 'focus') p.round++;
  p.ended = { phase: was, at: p.endAt };
  p.phase = was === 'focus' ? ((p.round % focusCfg().every === 0) ? 'long' : 'short') : 'focus';
  p.endAt = null; p.left = null;
  focusSave();
  const at = new Date(p.ended.at);
  const hm = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
  if (late < 5000) { focusBeep(); toast(`${PHASE[was]}おわり！`); } else toast(`${PHASE[was]}は ${hm} に終わっていました`);
  syncFocus(); focusWake();
}

// 閉じているときにヘッダーに出す時間（絵文字は付けず、時間だけ）。動いているものを先に、なければ一時停止中のものを出す
// 休憩中は色を薄く、一時停止中はさらに薄くして見分ける
function focusChipState() {
  const p = focus.pomo; const sw = focus.sw;
  if (pomoRunning()) return { t: fmtClock(pomoLeft()), cls: p.phase === 'focus' ? '' : ' rest' };
  if (sw.start) return { t: fmtClock(swMs()), cls: '' };
  if (p.left != null) return { t: fmtClock(p.left), cls: ' paused' };
  if (sw.acc) return { t: fmtClock(sw.acc), cls: ' paused' };
  return null;
}
// 止まっているときのボタンの記号（ストップウォッチの線画）。絵文字は端末で色や形が変わるので、文字色で描く
const FOCUS_ICON = '<svg class="fc-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 2.75h5M12 2.75V6M18.2 6.8l1.3-1.3"/></svg>';
const focusChip = () => {
  if (!focusOn()) return '';
  const st = focusChipState();
  return `<button class="${st ? `focus-chip${st.cls}` : 'icon-btn'}" id="focus-chip" data-act="focus-open" aria-label="集中タイマー">${st ? st.t : FOCUS_ICON}</button>`;
};

function focusPanelHtml() {
  const c = focusCfg(); const p = focus.pomo;
  const tabs = `<nav class="tabs"><a role="button" tabindex="0" style="cursor:pointer" data-act="focus-mode" data-v="pomo" class="${focus.mode === 'pomo' ? 'on' : ''}">ポモドーロ</a><a role="button" tabindex="0" style="cursor:pointer" data-act="focus-mode" data-v="sw" class="${focus.mode === 'sw' ? 'on' : ''}">ストップウォッチ</a></nav>`;
  let main;
  if (focus.mode === 'pomo') {
    const run = pomoRunning(); const paused = !run && p.left != null;
    const inSet = p.round % c.every; // 今のセットで終わった集中の回数
    const dots = Array.from({ length: c.every }, (_, i) => `<i class="${i < inSet || (inSet === 0 && p.round > 0 && p.phase === 'long') ? 'on' : ''}"></i>`).join('');
    const ended = p.ended && !run && !paused ? `<div class="small" style="text-align:center;color:var(--btn);font-weight:600">${PHASE[p.ended.phase]}おわり！ 次は${PHASE[p.phase]}（${phaseMin(p.phase)}分）</div>` : '';
    const btns = run
      ? `<button class="btn" data-act="pomo-pause">一時停止</button><button class="btn" data-act="pomo-skip">${p.phase === 'focus' ? '集中' : '休憩'}を終える</button>`
      : `<button class="btn primary" data-act="pomo-start">${paused ? '再開' : `${PHASE[p.phase]}をはじめる`}</button>${paused || p.phase !== 'focus' ? `<button class="btn" data-act="pomo-skip">${p.phase === 'focus' ? 'この集中をとばす' : '休憩をとばす'}</button>` : ''}`;
    main = `<div class="fc-phase small mute">${PHASE[p.phase]}・${phaseMin(p.phase)}分</div>
      <div class="fc-time" id="fc-time">${fmtClock(pomoLeft())}</div>
      <div class="fc-dots">${dots}</div>${ended}
      <div class="row grow">${btns}</div>
      <div class="row" style="justify-content:center"><button class="btn sm" data-act="pomo-reset">リセット</button></div>
      <p class="mute small" style="margin:0;text-align:center">集中${c.focus}分・休憩${c.short}分、${c.every}回ごとに${c.long}分の長い休憩。設定の「集中タイマー」で変えられます。</p>`;
  } else {
    const run = !!focus.sw.start;
    main = `<div class="fc-phase small mute">ストップウォッチ</div>
      <div class="fc-time" id="fc-time">${fmtClock(swMs(), true)}</div>
      <div class="row grow">${run ? '<button class="btn" data-act="sw-pause">一時停止</button>' : `<button class="btn primary" data-act="sw-start">${focus.sw.acc ? '再開' : 'スタート'}</button>`}
      ${!run && focus.sw.acc ? '<button class="btn" data-act="sw-reset">リセット</button>' : ''}</div>`;
  }
  return `<div class="fc-in card">
    <div class="row" style="justify-content:space-between;align-items:center"><b>集中タイマー</b><button class="icon-btn sm" data-act="focus-close" aria-label="閉じる">×</button></div>
    ${tabs}${main}
    <p class="mute small" style="margin:0;text-align:center">時間は記録しません。アプリを閉じても止まりませんが、閉じているあいだは音が鳴りません。</p></div>`;
}

function syncFocus() {
  let el = document.getElementById('focus-panel');
  if (!focusOn() || !focus.open) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'focus-panel'; document.body.appendChild(el); }
  el.innerHTML = focusPanelHtml();
}

// 1秒ごとに、上の表示とパネルの数字だけを書きかえる
setInterval(() => {
  if (!focusOn()) return;
  focusCheckEnd();
  const chip = document.getElementById('focus-chip');
  if (chip) { const st = focusChipState(); chip.className = st ? `focus-chip${st.cls}` : 'icon-btn'; if (st) chip.textContent = st.t; else if (!chip.querySelector('svg')) chip.innerHTML = FOCUS_ICON; }
  if (focus.open) {
    const t = document.getElementById('fc-time');
    if (t) t.textContent = focus.mode === 'pomo' ? fmtClock(pomoLeft()) : fmtClock(swMs(), true);
  }
}, 1000);
// パネルの外を押したら閉じる（ヘッダーの時間を押したときは、上の切り替えにまかせる）
document.addEventListener('pointerdown', (e) => {
  if (!focus.open || e.target.closest('#focus-panel .fc-in, #focus-chip')) return;
  focus.open = false; syncFocus();
}, true);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !focusOn()) return;
  focusCheckEnd(); syncFocus(); focusWake();
});

const focusActs = {
  'focus-open'() { focusAudioUnlock(); focus.open = !focus.open; syncFocus(); }, // ヘッダーの時間を押すたびに、開く・閉じるを切り替える
  'focus-close'() { focus.open = false; syncFocus(); },
  'focus-mode'(el) { focus.mode = el.dataset.v; focusSave(); syncFocus(); },
  'pomo-start'() {
    focusAudioUnlock();
    const p = focus.pomo;
    p.endAt = Date.now() + (p.left != null ? p.left : phaseMin(p.phase) * 60000); p.left = null; p.ended = null;
    focusSave(); syncFocus(); route(); focusWake();
  },
  'pomo-pause'() { const p = focus.pomo; p.left = pomoLeft(); p.endAt = null; focusSave(); syncFocus(); route(); focusWake(); },
  'pomo-skip'() {
    // 今のフェーズを終わったことにして、次へ（集中を途中で終えても、1回に数える。集中の「とばす」は始めたあとにだけ出る）
    const p = focus.pomo;
    p.phase = nextPhase();
    if (p.phase !== 'focus') p.round++;
    p.endAt = null; p.left = null; p.ended = null;
    focusSave(); syncFocus(); route(); focusWake();
  },
  'pomo-reset'() { focus.pomo = focusBlank().pomo; focusSave(); syncFocus(); route(); focusWake(); },
  'sw-start'() { focus.sw.start = Date.now(); focusSave(); syncFocus(); route(); focusWake(); },
  'sw-pause'() { focus.sw.acc = swMs(); focus.sw.start = null; focusSave(); syncFocus(); route(); focusWake(); },
  'sw-reset'() { focus.sw = { start: null, acc: 0 }; focusSave(); syncFocus(); route(); focusWake(); },
};

function render({ title, back, tab, body, actions = '' }) {
  recUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  $app.innerHTML = `
    <header class="top">
      ${back ? `<a class="icon-btn" href="#${back}" aria-label="戻る">‹</a>` : '<span class="icon-btn ghost"></span>'}
      <h1>${esc(title)}</h1>
      <div class="top-actions">${focusChip()}${actions}</div>
    </header>
    <main>${body}</main>
    ${tab ? tabbar(tab) : ''}`;
  recGuard();
  syncDock();
  mountRecs($app);
}
function tabbar(cur) {
  // 下のタブ: 教材・課題・計画・つまずきは、設定の「出す・出さない」だけで決める。出すにすれば、何も入っていなくてもタブに出る
  // 今いる画面のタブだけは、その場では出す（戻れるように）
  const all = [['home', '/', 'ホーム'], ['mats', '/mats', '教材'], ['tasks', '/tasks', '課題'], ['plan', '/plan', '計画'], ['notes', '/notes', 'つまずき'], ['settings', '/settings', '設定']];
  const t = all.filter(([k]) => {
    if (k === cur) return true;
    if (k === 'mats') return theme.tabMats !== 'off';
    if (k === 'tasks') return theme.tabTasks !== 'off';
    if (k === 'plan') return theme.tabPlan !== 'off';
    if (k === 'notes') return theme.tabNotes !== 'off';
    return true;
  });
  return `<nav class="tabbar ${t.length > 5 ? 'many' : ''}">${t.map(([k, h, l]) => `<a href="#${h}" class="${cur === k ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
}
const bar = (c, total) => `<div class="bar">
  <i class="auto" style="width:${(c.auto / total) * 100}%"></i>
  <i class="ok" style="width:${(c.ok / total) * 100}%"></i>
  <i class="weak" style="width:${(c.weak / total) * 100}%"></i></div>`;
const legend = (c) => `<div class="legend small">
  <span><i class="dot auto"></i>自動化 ${c.auto}</span><span><i class="dot ok"></i>理解 ${c.ok}</span>
  <span><i class="dot weak"></i>未理解 ${c.weak}</span><span><i class="dot new"></i>未着手 ${c.new}</span></div>`;


/* ---------- dashboard ---------- */
function streakDays() {
  const days = state.days || {};
  let n = 0, d = new Date();
  if (!days[ymd(d)]) d.setDate(d.getDate() - 1); // 今日まだなら昨日から数える
  while (days[ymd(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function weekBars() {
  const days = state.days || {}, out = [], names = '日月火水木金土';
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const k = ymd(d);
    out.push({ n: Math.max(0, (days[k] || 0) - ((state.deckDays || {})[k] || 0)), label: i === 0 ? '今日' : names[d.getDay()] });
  }
  return out;
}
function totals() {
  const t = { new: 0, weak: 0, ok: 0, auto: 0 };
  for (const m of shown()) { if (m.deck) continue; const c = counts(m, allNums(m)); for (const k in t) t[k] += c[k]; }
  return t;
}
// ホーム: 今日の復習（メーター）と今日のキュー。side は広い画面で右の列に並べるカード
function dashToday(due, side = '', plan = '') {
  const topDue = due.slice(0, 4).map((x) => {
    const m = find(x.mid), q = getQ(m, x.n);
    return `<button class="qrow ${q.status === 'weak' ? '' : 'alt'}" data-act="practice-queue" data-m="${m.id}" data-n="${x.n}">
      <span class="dotp"><i class="dot ${q.status}"></i></span>
      <span class="qmain"><b>${esc(m.name)} 問${dispNum(m, x.n)}</b><small>${esc(q.title || '') || STATUS[q.status]}</small></span>
      <span class="badge s-${q.status}">${STATUS[q.status]}</span></button>`;
  }).join('');
  return `<div class="dash">
    <section class="card dash-hero">
      <div class="knob"><div class="knob-in"><b>${due.length}</b><span>今日の復習</span></div></div>
      <div class="dash-side"><div class="mute small">${new Date().getMonth() + 1}月${new Date().getDate()}日　${'日月火水木金土'[new Date().getDay()]}曜日</div>
        <div class="dash-msg">${due.length ? `${due.length}問が待っています` : '今日の復習は完了です'}</div>
        <button class="btn primary" data-act="practice-due" ${due.length ? '' : 'disabled'}>はじめる</button></div>
    </section>
    ${plan ? plan.replace('class="card', 'class="span-all card') : ''}
    ${due.length ? `<section class="card dash-queue ${side ? '' : 'span-all'}"><div class="dash-h"><b>今日のキュー</b><span class="mute small">上位${Math.min(4, due.length)}件</span></div>${topDue}</section>` : ''}
    ${side ? side.replace('class="card', `class="${due.length ? '' : 'span-all '}card`) : ''}
  </div>`;
}
// 教材タブ: 判定ごとの数・連続日数・直近7日の演習
function dashStats() {
  const t = totals(), wk = weekBars(), max = Math.max(1, ...wk.map((x) => x.n)), week = wk.reduce((s, x) => s + x.n, 0);
  return `<div class="dash">
    <section class="kpis">
      <div class="kpi"><span class="mute small">連続日数</span><b>${streakDays()}<small>日</small></b></div>
      <div class="kpi"><span class="mute small">自動化</span><b>${t.auto}</b></div>
      <div class="kpi"><span class="mute small">理解</span><b>${t.ok}</b></div>
      <div class="kpi"><span class="mute small">未理解</span><b>${t.weak}</b></div>
    </section>
    <section class="card dash-week dash-cal"><div class="dash-h"><b>直近7日の演習</b><span class="mute small">${week}問</span></div>
      <div class="tubes">${wk.map((x) => `<div><u><i style="height:${x.n ? Math.max(8, Math.round(x.n / max * 100)) : 0}%"></i></u><span>${x.label}</span></div>`).join('')}</div></section>
  </div>`;
}

/* ---------- 使い方（設定画面に置く） ---------- */
function guideCard() {
  return `<details class="card fold" ${keepFold('guide')}>
    <summary class="panel-title" style="font-size:15px">使い方</summary>
    <ol class="guide-steps">
      <li><b>参考書で理解する</b>　参考書を登録して、範囲マップに章・項目・ページを作る</li>
      <li><b>問題で確かめる</b>　問題PDFの教材を登録して、問題を参考書の項目に紐づける</li>
      <li><b>判定する</b>　解いたら、未理解・理解・自動化のどれかを選ぶ</li>
      <li><b>間隔をあけて復習</b>　「今日の復習」に出てきた問題を解く</li>
    </ol>
    <div class="guide-sub">判定の目安</div>
    <dl class="guide-defs">
      <div><dt><i class="dot weak"></i>未理解</dt><dd>解けなかった。または答えを見ても、なぜそうなるか説明できない<span>翌日にもう一度</span></dd></div>
      <div><dt><i class="dot ok"></i>理解</dt><dd>考えれば解けて、理由も説明できる。でも少し迷ったり時間がかかったりする<span>3日後 → 7日後。3回連続で自動化</span></dd></div>
      <div><dt><i class="dot auto"></i>自動化</dt><dd>見た瞬間に解き方が浮かび、迷わずすらすら解ける<span>30日後に確認</span></dd></div>
    </dl>
    <div class="guide-sub">勉強のタイプごとの使い方</div>
    <ul class="guide-tips mute small">
      <li><b>問題を解いて身につけるもの</b>　例題や問題を番号で登録して、そのまま解いて判定します。</li>
      <li><b>流れや仕組みを理解するもの</b>　参考書の項目に、その範囲の問題集・過去問の問題を紐づけます。何も見ずに流れを説明できて解けたら、その問題を「自動化」にします。見直したいときは、演習画面の「📖 参考書で見直す」から参考書のページを開けます。</li>
      <li><b>読み方・考え方のルールを身につけるもの</b>　同じ問題を解き直すと答えを覚えてしまうので、演習は初めて見る問題（過去問・問題集）で行い、ルールを使って根拠を言えたかで判定してください。</li>
      <li><b>答えが1つに決まらない問題（文章で答えるものなど）</b>　つまずきメモに採点のポイント（入れるべき語句や流れ）を書き、それを満たせたかで判定します。</li>
      <li><b>用語をたくさん覚えるもの（一問一答集など）</b>　1問ずつ登録しなくて大丈夫です。1ページ（または見開き）を1問として登録して、ページ全部言えたら「自動化」にします。</li>
    </ul>
    <div class="guide-sub">計画モード</div>
    <p class="mute small" style="margin:4px 0 0">試験日と使う教材から逆算して、教材ごとの「やる期間」を割り振り、毎日「今日の分」（復習と新しい問題）をホームに出します。教材は教科ごとに「基礎 → 演習 → 応用 → 実戦」の順に重ね、教科どうしは並行して進みます。単語などの「毎日コツコツ」は最初から最後まで毎日です。試験までの最後の3割（2〜4割で選べます）は新しい問題を入れない、復習だけの期間です。復習と新しい問題は、1日の上限（分）の中で「今日の分」に出します。遅れても、残りの日数で自動で組み直します。「AIで作る」では、AIが質問をまとめて聞いてきて、答えると教材の仕分けとヒントを返します（日付の割り振りはアプリが計算します）。下の「計画」タブから始められます。</p>
    <div class="guide-sub">課題モード</div>
    <p class="mute small" style="margin:4px 0 0">下の「課題」タブで、レポート・小論文・報告・発表・そのほか（リアペ・プリント・語学など）の大学の課題を管理できます。締切を入れると、作業の目安日を逆算してホームに出します。本文はWordなどで書き、アプリでは課題文の読み解き・問いと主張・資料・構成を受け持ちます。手順にチェックを付ける必要はなく、書いた欄から「次にやること」が自動で進みます。AIは課題ごとに「使ってよいか」を記録し、本文を書かせない相談用のプロンプトだけを用意します。「AIでまとめて追加」では、シラバスや課題一覧から締切・条件ごと課題をまとめて作れます（問い・主張・構成は作りません）。</p>
    <div class="guide-sub">タイマー</div>
    <p class="mute small" style="margin:4px 0 0">演習では1問ごとの時間を測ります（合計の勉強時間は記録しません）。1回目は時間を測るだけで、2回目からは目安時間（1回目の7割か自己ベストの短いほう）と比べて、近づくとテーマ色、超えると塗りつぶしで「＋」表示になります。教材ごとに測る・測らないを選べ、設定の「表示」で数字を隠せます。過去問・問題集・演習プリント（と、音声を付けた参考書）は「本番モード」で試験全体の時間を計れます。</p>
    <p class="mute small" style="margin:4px 0 0">設定の「集中タイマー」をオンにすると、画面の上にストップウォッチの記号が出て、どの画面からでもポモドーロとストップウォッチを使えます。時間は記録しません。ポモドーロは集中・休憩が終わるたびに止まるので、次を押してはじめます。アプリを閉じても止まりませんが、閉じているあいだは音が鳴らないので、戻ったときに「終わっていました」と出します。</p>
    <p class="mute small" style="margin:4px 0 0">リスニングなどの音声は、教材の設定で添付できます。演習と本番モードで画面の下にプレーヤーが出ます。演習では「今の位置を問○の頭に登録」しておくと、次からその問題を開いたときに音声がその位置へ移ります。本番モードでは問題を切り替えても止まらずに流れ続けます。</p>
    <p class="mute small" style="margin:4px 0 0">スピーキングや面接の練習は、教材の設定で「演習で自分の答えを録音する」をオンにすると、演習画面に録音ボタンが出ます。問題ごとに何回でも録れて、前の録音と聞き比べられます。つまずきノートの「録音を聞き返す」で、録音をまとめて聞き返し、気づいたことをメモできます。本番モードでも録音でき、ほかの問題に移ると止まって保存されます。終わったあとの振り返りで、その回の録音を聞きながら判定できます。</p>
    <p class="mute small" style="margin:6px 0 0"><b>放置したときの扱い：</b>紙で解いている間に画面がロックされても止まらないように、タイマーはアプリを閉じても動き続けます。席を外すときはタイマーをタップして一時停止してください。置きっぱなしの時間が混ざらないよう、次の時間は記録しません。<br>・90分を超えた時間（1回目が45分を超える長い問題は「1回目の2倍」、1回目は3時間まで記録）<br>・判定せずにスキップした問題や、途中で終了した演習の時間<br>・3秒未満の時間<br>本番モードは止められませんが、制限時間を過ぎた分は記録されません。</p>
    <p class="mute small" style="margin:10px 0 0">自動化から「理解」に落ちたら、あと2回理解で再び自動化になります。自動化を直接選んでも30日後に出題されます。</p>
    <div class="guide-sub">一問一答の卒業</div>
    <p class="mute small" style="margin:4px 0 0">テストで「分かる」を、<b>復習日が来てから</b>3回連続で付けたカードは、自動化（卒業）になります。復習日の前にやり直して「分かる」を付けても、連続回数は進みません。短期記憶のまま卒業してしまわないための決まりです。間違えたときは、いつでも未理解に戻ります。</p>
    <p class="mute small" style="margin:4px 0 0">一問一答の復習日は、上の判定の目安の間隔ではなく、カードごとの覚え具合から「FSRS」という方法で計算します。できるたびに間隔が伸び、間違えると短くなります。答える前の色も使い、「分かる」で合っていたら長め、「曖昧」「分からない」で合っていたら短めになります。間違えたカードは、同じテストの次の画面にもう一度出ます（初めてのカードは「曖昧」「分からない」で合っていたときも）。初めてのカードでも「分かる」で合っていたら、その日はもう出ません。</p>
    <p class="mute small" style="margin:4px 0 0">テストの範囲は「続き・今日の復習・未着手・未理解・理解・自動化・全部」から選べます。卒業したカードも「自動化」や「全部」でテストでき、できれば卒業のままです。</p>
    <p class="mute small" style="margin:8px 0 0">データ（判定・メモ・PDF）はこの端末の中だけに保存され、外部には送信されません。PDFは自分が使う権利のあるものを入れてください。</p>
  </details>`;
}

/* ---------- screens ---------- */
const welcomeCard = () => `<section class="card empty">
      <h2>まず教材を登録しましょう</h2>
      <p>参考書で学んで、PDFやプリントで確認する使い方を想定しています。参考書は範囲マップ（章・項目・ページ）で管理し、演習用のPDFを添付した教材で解いて判定します。</p>
      <div class="row center"><a class="btn primary" href="#/ai">AIでまとめて作る</a><a class="btn" href="#/new">1つずつ追加</a><button class="btn" data-act="sample">サンプルを入れる</button></div>
    </section>`;

/* はじめて開いたとき: 教材と課題のどちらからでも始められるように、2つの入口を並べる */
const startCard = () => `<section class="card start">
    <h2>Moon Orbitへようこそ</h2>
    <p class="mute small">使いたいほうから始めてください。片方だけでも使えます。</p>
    <div class="start-grid">
      <div class="start-opt"><b>課題</b><span class="mute small">レポート・発表・提出物を、締切から逆算して進める。シラバスや課題一覧をAIに読ませると、締切つきで一気に並びます。</span>
        <a class="btn primary" href="#/tasks/ai">AIでまとめて追加</a><a class="btn" href="#/tasks/new">1件ずつ追加</a></div>
      <div class="start-opt"><b>教材</b><span class="mute small">参考書や問題集・過去問の問題を解いて判定し、間隔をあけて復習する。テスト勉強向けです。</span>
        <a class="btn primary" href="#/ai">AIでまとめて作る</a><a class="btn" href="#/new">1つずつ追加</a></div>
    </div>
    <div class="row center" style="margin-top:12px;flex-wrap:nowrap;gap:6px"><button class="btn sm" style="padding:6px 8px;white-space:nowrap" data-act="task-sample">課題のサンプルを入れる</button><button class="btn sm" style="padding:6px 8px;white-space:nowrap" data-act="sample">教材のサンプルを入れる</button></div>
    <p class="mute small" style="text-align:center;margin:12px 0 0">データはこの端末の中だけに保存され、外には送られません。<a href="#/terms" style="color:inherit;text-decoration:underline">利用規約とプライバシー</a></p>
  </section>`;

/* ホーム: 今日やることだけ（今日の復習・項目の復習・締切が近い課題） */
function home() {
  const bk = needBackup();
  const body = `${bk ? `<section class="card bk-remind"><div><b>${bk}</b><span class="mute small">PDFも含めて書き出しておくと、機種変更しても元通りにできます。</span></div>
        <div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-act="backup-later">あとで</button><a class="btn sm primary" href="#/settings">バックアップ</a></div></section>` : ''}
    ${state.materials.length ? `${dashToday(dueList(), taskHomeCard(), planHomeCard())}`
      : !tasks().length ? startCard()
      : taskHomeCard() || `<section class="card empty"><h2>進行中の課題はありません</h2>
          <div class="row center"><a class="btn primary" href="#/tasks/ai">AIでまとめて追加</a><a class="btn" href="#/tasks/new">1件ずつ追加</a></div></section>`}`;
  render({ title: 'Moon Orbit', tab: 'home', body });
}

/* 教材タブ: 勉強の全体（数字・直近7日・教材の一覧） */
function matsView() {
  if (!state.materials.length && !rdReads().length) return render({ title: '教材', tab: 'mats', body: welcomeCard() });
  if (!state.materials.length) return render({ title: '教材', tab: 'mats', body: `${readsSection()}<div class="add-row"><a class="btn primary" href="#/ai">AIでまとめて作る</a><a class="btn" href="#/new">＋ 1つずつ追加</a></div>` });
  const hiddenN = state.materials.length - shown().length + rdReads().filter((r) => r.hidden).length;
  const body = `${dashStats()}
    <div class="section-head"><span class="section-title">教材</span><a class="link-sm" href="#/manage">整理${hiddenN ? `（非表示 ${hiddenN}）` : ''}</a></div>
    <div class="mats">${shown().map(materialCard).join('') || '<div class="mute small" style="text-align:center;padding:12px 0">表示中の教材はありません。「整理」から表示に戻せます。</div>'}</div>
    ${readsSection()}
    <div class="add-row"><a class="btn primary" href="#/ai">AIでまとめて作る</a><a class="btn" href="#/new">＋ 1つずつ追加</a></div>
`;
  render({ title: '教材', tab: 'mats', body });
}

/* 問題数0の教材（参考書など）は、章・項目と紐づけの状況をサマリーにする */
function mapSummary(m) {
  const items = itemsOf(m);
  const linked = items.filter((i) => itemCounts(m, i).total).length;
  return { total: items.length, linked };
}
const pdfBadges = (m) => ['q', 'a'].filter((k) => m.pdf && m.pdf[k]).map((k) => `<span class="badge s-new">${PDF_KINDS[k]}</span>`).join('')
  + (m.audio ? '<span class="badge s-new">音声</span>' : '');

function materialCard(m) {
  const c = counts(m, allNums(m));
  const dueN = dueList([m.id]).length;
  const ms = mapSummary(m);
  const sub = m.deck ? `一問一答 ・ ${m.count}枚` : m.count ? `${esc(m.kind)} ・ ${m.count}問` : `${esc(m.kind)} ・ ${ms.total}項目`;
  const stat = m.count
    ? (m.deck ? deckBar(m) : `${bar(c, m.count)}${legend(c)}`)
    : `<div class="mute small">問題が紐づいた項目 ${ms.linked} ・ まだ ${ms.total - ms.linked}</div>`;
  return `<a class="card mat" href="#/m/${m.id}">
    <div class="mat-head">
      <div><div class="mat-name">${esc(m.name)}</div><div class="mute small">${sub}</div></div>
      ${dueN ? `<span class="pill">復習 ${dueN}</span>` : ''}
    </div>${stat}${(m.pdf && (m.pdf.q || m.pdf.a)) || m.audio ? `<div class="chips" style="margin-top:8px">${pdfBadges(m)}</div>` : ''}</a>`;
}

function mui(m) { return (ui.mats[m.id] = ui.mats[m.id] || { filter: null, sel: null, item: null }); }

function detail(m, tab) {
  if (m.deck) tab = 'q'; // 一問一答は、番号のグリッドも範囲マップも持たない
  const u = mui(m);
  const nums = allNums(m);
  const c = counts(m, nums);
  const dueN = dueList([m.id]).length;
  const body = `
    ${m.count ? `<section class="card">${m.deck ? deckBar(m) : `${bar(c, m.count)}${legend(c)}`}</section>` : ''}
    ${m.deck ? '' : `<nav class="tabs"><a href="#/m/${m.id}/q" class="${tab === 'q' ? 'on' : ''}">問題一覧</a><a href="#/m/${m.id}/map" class="${tab === 'map' ? 'on' : ''}">範囲マップ</a></nav>`}
    ${m.deck ? `<div class="row grow"><a class="btn primary" href="#/deck/${m.id}">一問一答テスト</a>
      <button class="btn" data-act="deck-due" data-m="${m.id}" ${dueN ? '' : 'disabled'}>今日の復習 ${dueN}</button></div>
      <a class="btn block" href="#/words/${langOf(m).code}/${m.id}"><span style="display:block;text-align:center">カードを追加<span style="display:block;font-size:11.5px;font-weight:400;opacity:.75;margin-top:2px">拾った単語・スクショ・用語集から、AIで作って入れる</span></span></a>`
    : m.count ? `<div class="row grow">
      <button class="btn primary" data-act="practice-mat-due" data-m="${m.id}" ${dueN ? '' : 'disabled'}>今日の復習 ${dueN}</button>
      <button class="btn" data-act="practice-weak" data-m="${m.id}">未理解・理解</button>
      <button class="btn" data-act="practice-all" data-m="${m.id}">全問演習</button>
    </div>
    ${examOn(m) ? `<a class="btn block" href="#/exam/${m.id}">本番モードで解く${m.examMin ? `（${m.examMin}分）` : ''}</a>` : ''}` : ''}
    ${matLang(m) && !m.deck ? `<a class="btn block" href="#/words/${langOf(m).code}"><span style="display:block;text-align:center">単語ストック${wordCount(m) ? ` ${wordCount(m)}語` : ''}<span style="display:block;font-size:11.5px;font-weight:400;opacity:.75;margin-top:2px">勉強中に拾った単語を溜めて、AIで意味をつける</span></span></a>` : ''}
    ${m.deck ? (m.count ? '' : questionsView(m, u, c)) : tab === 'q' ? questionsView(m, u, c) : mapView(m, u)}
    ${m.deck ? deckEditor(m) : ''}`;
  render({
    title: m.name, back: '/mats', body,
    actions: `<a class="icon-btn" href="#/m/${m.id}/edit" aria-label="教材の設定">⚙</a>`,
  });
}

function questionsView(m, u, c) {
  if (m.deck && !m.count) {
    return `<section class="card empty"><h2>カードがまだありません</h2>
      <p>AIが返したJSON（「問い｜答え」の行でも）を貼り付けて、カードを入れましょう。</p>
      <a class="btn primary" href="#/m/${m.id}/cards">カードを追加</a></section>`;
  }
  if (!m.count) {
    return `<section class="card empty"><h2>問題数が0です</h2>
      <p>この教材には問題がありません（参考書として使う場合は範囲マップを使ってください）。演習PDFを使う場合は、教材の設定で問題数を入れてください。</p>
      <a class="btn" href="#/m/${m.id}/edit">教材の設定</a></section>`;
  }
  const t = today();
  const chip = (s, label, n) => `<button class="chip ${u.filter === s ? 'on' : ''}" data-act="filter" data-m="${m.id}" data-s="${s}"><i class="dot ${s}"></i>${label} ${n}</button>`;
  const cells = allNums(m).map((n) => {
    const q = getQ(m, n);
    const cls = ['cell', 's-' + q.status];
    if (u.filter && u.filter !== q.status) cls.push('dim');
    if (u.sel === n) cls.push('sel');
    if (q.due && q.due <= t) cls.push('due');
    return `<button class="${cls.join(' ')}" data-act="pick-q" data-m="${m.id}" data-n="${n}">${dispNum(m, n)}</button>`;
  }).join('');
  return `
    <div class="chips">${chip('weak', '未理解', c.weak)}${chip('ok', '理解', c.ok)}${chip('auto', '自動化', c.auto)}${chip('new', '未着手', c.new)}</div>
    <section class="card"><div class="grid">${cells}</div>
      <div class="mute small" style="margin-top:10px">右上の白い点は今日が復習日の問題</div>
      ${m.deck ? '' : `<div class="row" style="margin-top:10px;justify-content:space-between"><span class="mute small">見出し ${allNums(m).filter((n) => (getQ(m, n).title || '').trim()).length}/${m.count}問</span><a class="btn sm" href="#/m/${m.id}/titles">AIで見出しを入れる</a></div>`}</section>
    ${u.sel ? questionPanel(m, u.sel) : '<div class="mute small" style="text-align:center">番号をタップすると詳細が出ます</div>'}`;
}

// AI取り込みで付く「📖 ページ」行だけならノートなし扱い
const noted = (i) => {
  const n = (i.note || '').trim();
  if (!n || n === (i.noteBase || '').trim()) return '';
  return n.replace(/^📖[^\n]*\n?/, '').trim();
};

function questionPanel(m, n) {
  const q = getQ(m, n);
  const hasPdf = m.pdf && (m.pdf.q || m.pdf.a);
  return `<section class="card" data-qpanel>
    <div class="mute small">選択中</div>
    <div class="panel-title">問${dispNum(m, n)} ${q.title ? esc(q.title) : ''}</div>
    ${m.deck ? `<div class="small" style="margin-bottom:6px">答え: <b>${mathHtml(dkCard(m, n).a) || '—'}</b></div>
      ${q.c1 ? `<div class="mute small" style="margin-bottom:6px">前回のテスト: 答える前 ${DK[q.c1].name} → 答えを見て ${DK[q.c2].name}${q.over ? ` ・ 過信 ${q.over}回` : ''}</div>` : ''}` : ''}
    <div class="meta"><span>${esc(STATUS[q.status])}</span><span>最終演習 ${agoText(q.last)}</span><span>次回 ${q.due ? dueText(q.due) : '—'}</span><span>演習 ${q.n || 0}回</span><span>連続理解 ${q.streak || 0}</span></div>
    ${timerOn(m) ? timeInfo(q, m, n) : ''}
    ${relatedChips(m.id, n)}
    ${m.deck ? '' : `<label>見出し</label><input class="inp" data-q="title" data-m="${m.id}" data-n="${n}" value="${esc(q.title || '')}" maxlength="60" placeholder="例: 確率変数の期待値">`}
    ${hasPdf ? `<div class="field-row">
      ${m.pdf.q ? `<div><label>問題PDFのページ</label><input class="inp" type="number" min="1" data-q="page" data-m="${m.id}" data-n="${n}" value="${q.page ?? ''}"></div>` : ''}
      ${m.pdf.a ? `<div><label>解答PDFのページ</label><input class="inp" type="number" min="1" data-q="apage" data-m="${m.id}" data-n="${n}" value="${q.apage ?? ''}"></div>` : ''}</div>` : ''}
    <label>分からなかった場所・メモ</label><textarea data-q="memo" data-m="${m.id}" data-n="${n}">${esc(q.memo)}</textarea>
    ${(q.recs || []).length ? `<label>録音（新しい順）</label>${recList(m, n)}` : ''}
    <div class="seg">
      <button data-act="set-status" data-m="${m.id}" data-n="${n}" data-s="new">未着手</button>
      <button data-act="set-status" data-m="${m.id}" data-n="${n}" data-s="weak">未理解</button>
      <button data-act="set-status" data-m="${m.id}" data-n="${n}" data-s="ok">理解</button>
      <button data-act="set-status" data-m="${m.id}" data-n="${n}" data-s="auto">自動化</button>
    </div>
    <div class="row" style="margin-top:12px"><button class="btn primary" data-act="practice-one" data-m="${m.id}" data-n="${n}">この問題を演習</button></div>
  </section>`;
}

function timeInfo(q, m, n) {
  const hide = theme.timerHide === 'on';
  const tr = timeTrend(q);
  const g = goalOf(q);
  const line = !q.tl ? '<span>時間 まだ記録なし</span>'
    : hide ? `<span>時間 ${tr || '記録あり'}</span>`
    : `<span>時間 ${q.tp ? `${fmtSec(q.tp)} → ` : ''}${fmtSec(q.tl)}${tr ? `（${tr}）` : ''}</span><span>自己ベスト ${fmtSec(q.tb)}</span>`;
  return `<div class="meta">${line}${g && !hide ? `<span>目安 ${fmtSec(g)}${q.goal ? '（手動）' : ''}</span>` : ''}</div>
    <label>目安時間（任意・空欄で自動）</label><input class="inp" data-q="goal" data-m="${m.id}" data-n="${n}" inputmode="decimal" value="${q.goal ? fmtSec(q.goal) : ''}" placeholder="${g ? `自動: ${fmtSec(g)}` : '例: 2:30 / 3（分）'}">
    ${q.tl ? `<div class="row" style="margin-top:8px">${q.tp ? `<button class="btn sm" data-act="time-undo" data-m="${m.id}" data-n="${n}">前回の時間だけ消す${hide ? '' : `（${fmtSec(q.tl)}）`}</button>` : ''}
      <button class="btn sm" data-act="time-reset" data-m="${m.id}" data-n="${n}">${q.tp ? '全部消す' : '時間の記録を消す'}</button></div>` : ''}`;
}

/* ---------- 参考書で見直す（問題 → 参考書の一方通行） ----------
   見直し先は、ほかの教材（参考書など）の項目だけ。同じ教材の中の範囲マップの項目は出さない。
   参考書にPDFがあれば、参考書のその項目のページに移る（演習のタイマーは止める）。PDFがなければ、その場にページを出す。 */
const lookItems = (mid, n) => relatedItems(mid, n).filter((x) => x.book.id !== mid);
// AIが入れた「📖 p.45」や pages から、印刷のページ表記と番号を取る
const pageLabel = (it) => String(it.pages || ((it.note || '').match(/^📖\s*([^\n]*)/) || [])[1] || '').trim();
const printedPage = (it) => { const mm = pageLabel(it).match(/\d+/); return mm ? +mm[0] : null; };
// PDF上のページ: 項目で登録したページ → 印刷ページ＋参考書ごとのずれ（pageOff）
function itemPdfPage(book, it) {
  if (it.pdfPage) return it.pdfPage;
  const p = printedPage(it);
  return p ? Math.max(1, p + (book.pageOff || 0)) : 1;
}
function relatedChips(mid, n) {
  const rel = lookItems(mid, n);
  if (!rel.length) return '';
  return `<div class="look-list">${rel.map(({ book, it }) => {
    const pg = pageLabel(it);
    const name = `📖 ${esc(book.name)} › ${esc(it.name)}${pg ? `（${esc(pg)}）` : ''}`;
    if (book.pdf && book.pdf.q) return `<button class="chip" data-act="look" data-m="${book.id}" data-id="${it.id}" data-n="${n}">${name}</button>`;
    return `<span class="chip" style="cursor:default">${name}</span>`; // PDFがない参考書は、ページ番号を見て紙の本で確認する
  }).join('')}</div>`;
}

function lookView(bid, iid) {
  const f = findItem(bid, iid);
  if (!f) return go(ui.look ? ui.look.back : '/');
  const { book, it } = f;
  const hasPdf = !!(book.pdf && book.pdf.q);
  const ch = (book.chapters || []).find((c) => c.items.includes(it));
  const pg = pageLabel(it);
  const lk = ui.look || { back: `/m/${book.id}/map`, label: '範囲マップに戻る' };
  render({
    title: book.name, back: null,
    body: `<button class="btn block" data-act="look-back">‹ ${esc(lk.label)}</button>
    <section class="card">${ch ? `<div class="mute small">${esc(ch.name)}</div>` : ''}
      <div class="panel-title" style="margin:2px 0 6px">${esc(it.name)}${pg ? ` <span class="mute small">${esc(pg)}</span>` : ''}</div>
      ${lk.paused ? '<div class="mute small" style="margin-top:8px">演習のタイマーは止めています。戻ると再開します。</div>' : ''}</section>
    ${wordQuick(book)}
    ${hasPdf ? `${viewerHtml('q', '参考書PDF', true, book)}
      <div class="row"><button class="btn sm" data-act="look-reg" data-m="${book.id}" data-id="${it.id}">${it.pdfPage ? '✓ ' : ''}今のページをこの項目のページにする</button></div>
      <div class="mute small" style="margin-top:6px">ページがずれていたら、正しいページを開いて押してください。同じ参考書のほかの項目も、そのずれに合わせて開きます。</div>`
      : '<div class="mute small" style="text-align:center">この参考書にはPDFが付いていません。ページ番号を見て、紙の参考書で確認してください。</div>'}`,
  });
  if (hasPdf) mountViewer('q', $app.querySelector('[data-v="q"]'), book, itemPdfPage(book, it));
}

/* 演習中は誤タップで画面を離れないよう、たたんで一番下に置く */
function relatedFold(mid, n) {
  const n_ = lookItems(mid, n).length;
  if (!n_) return '';
  return `<details class="rel-fold"><summary class="mute small">📖 参考書で見直す（${n_}）</summary>${relatedChips(mid, n)}</details>`;
}

function mapView(m, u) {
  const chs = m.chapters || [];
  const items = itemsOf(m);
  const total = items.length;
  const linkedN = items.filter((i) => itemCounts(m, i).total).length;
  const sel = items.find((i) => i.id === u.item);

  const summary = total
    ? `<section class="card"><div class="mute small">全${total}項目中</div>
        <div class="panel-title">問題が紐づいている項目 ${linkedN}・まだ ${total - linkedN}</div>
        <div class="progress"><i style="width:${(linkedN / total) * 100}%"></i></div></section>`
    : `<section class="card empty"><h2>範囲マップはまだ空です</h2>
        <p>章と項目を作って、演習PDFなどの問題を紐づけると、項目ごとの自動化の進み具合が見えて、演習中に該当項目のページへすぐ戻れます。</p></section>`;

  const tree = bookGroups(m).map((g) => {
    const head = g.book ? `<div class="book-head"><span>${esc(g.book)}</span></div>` : '';
    return head + g.chapters.map((ci) => { const ch = chs[ci]; return `
    <div class="chapter">
      <div class="chapter-head"><span>${esc(ch.name)}</span><button data-act="del-chapter" data-m="${m.id}" data-c="${ch.id}">章を削除</button></div>
      ${ch.items.map((it) => {
        const { c: ic, total } = itemCounts(m, it);
        const pct = total ? Math.round((ic.auto / total) * 100) : null;
        const pg = pageLabel(it);
        return `<button class="node ${total ? '' : 'empty'} ${sel && sel.id === it.id ? 'sel' : ''}" data-act="pick-item" data-m="${m.id}" data-id="${it.id}">
          <span class="circle ${pct === 100 ? 'on' : ''}"></span>
          <span class="nbody"><span class="nm">${esc(it.name)}</span>
            <span class="tags">${pg ? `<span class="sub">${esc(pg)}</span>` : ''}
            <span class="sub">${total ? `問題${total}` : '問題なし'}</span>
            ${pct === null ? '' : `<span class="sub">自動化${pct}%</span>`}</span></span></button>`;
      }).join('')}
    </div>`; }).join('');
  }).join('');

  const panel = sel ? itemPanel(m, sel) : '';
  const chapterOptions = chs.map((c) => `<option value="${esc(c.name)}"></option>`).join('');

  return `${summary}
    ${chs.length ? `<section class="card">${tree}</section>` : ''}
    ${panel}
    ${sameMapCard(m)}
    <section class="card">
      <div class="panel-title" style="font-size:15px">項目を追加</div>
      <form data-form="add-item" data-m="${m.id}">
        <label>章</label><input class="inp" name="chapter" list="chs-${m.id}" placeholder="例: 権利関係" required>
        <datalist id="chs-${m.id}">${chapterOptions}</datalist>
        <label>項目名</label><input class="inp" name="name" placeholder="例: 抵当権" required>
        ${m.count ? '<label>問題番号の範囲（任意）</label><input class="inp" name="range" placeholder="例: 1-12, 15">' : ''}
        <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">追加</button></div>
      </form>
    </section>`;
}

/* 項目に紐づく問題を、問題一覧と同じ色のマスで並べる。タップでその教材の問題一覧へ（問題を選んだ状態・演習はまだ始めない） */
function itemQGrid(m, it) {
  const t = today();
  const rows = itemTargets(m, it).map(({ m: lm, nums }) => `<div class="mute small" style="margin:8px 0 4px">${esc(lm.name)}</div>
    <div class="grid">${nums.map((n) => { const q = getQ(lm, n);
      return `<button class="cell s-${q.status}${q.due && q.due <= t ? ' due' : ''}" data-act="goto-q" data-m="${lm.id}" data-n="${n}">${dispNum(lm, n)}</button>`; }).join('')}</div>`).join('');
  return rows ? `<label>この項目の問題（タップで問題の詳細へ）</label>${rows}` : '';
}

function itemPanel(m, it) {
  const { c, total } = itemCounts(m, it);
  const peers = itemPeers(m, it).length;
  const others = state.materials.filter((x) => x.id !== m.id && x.count > 0 && !x.deck);
  const links = (it.links || []).map((l, idx) => {
    const lm = !l.iid && find(l.mid);
    return lm ? `<span class="chip on" style="cursor:default">${esc(lm.name)} 問${esc(l.range)}
      <button class="x" data-act="del-link" data-m="${m.id}" data-id="${it.id}" data-idx="${idx}" aria-label="紐づけを外す">×</button></span>` : '';
  }).join('');
  return `<section class="card" data-itempanel="${it.id}">
    <div class="mute small">選択中</div>
    <label>項目名</label><input class="inp" data-i="name" data-m="${m.id}" data-id="${it.id}" value="${esc(it.name)}">
    ${m.count ? `<label>この教材の問題番号の範囲（任意）</label>
    <input class="inp" data-i="range" data-m="${m.id}" data-id="${it.id}" value="${esc(it.range)}" placeholder="例: 1-12, 15">` : ''}
    <div class="stat3"><div class="weak"><b>${c.weak}</b><span>未理解</span></div><div class="ok"><b>${c.ok}</b><span>理解</span></div><div class="auto"><b>${c.auto}</b><span>自動化</span></div></div>
    ${itemQGrid(m, it)}
    ${m.pdf && m.pdf.q ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="look" data-m="${m.id}" data-id="${it.id}">📖 この項目のページをPDFで開く</button></div>` : ''}
    ${wordQuick(m)}
    <details class="fold-edit" data-fold="link-${it.id}"><summary class="mute small">紐づけを編集（問題 ${total}問${peers ? `・項目 ${peers}` : ''}）</summary>
    <label>演習の問題を紐づける</label>
    ${links ? `<div class="chips" style="margin-bottom:8px">${links}</div>` : ''}
    ${others.length ? `<div class="field-row">
      <select id="link-mid">${others.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select>
      <input class="inp" id="link-range" placeholder="例: 1-12, 15"></div>
      <div class="row" style="margin-top:8px"><button class="btn sm" data-act="add-link" data-m="${m.id}" data-id="${it.id}">紐づけを追加</button></div>`
      : '<div class="mute small">問題数のある教材（演習PDFなど）を登録すると、ここから紐づけられます。</div>'}
    ${peerSection(m, it)}
    </details>
    <div class="row" style="margin-top:12px">
      <button class="btn primary" data-act="save-item" data-m="${m.id}" data-id="${it.id}">保存</button>
      <button class="btn" data-act="practice-item" data-m="${m.id}" data-id="${it.id}" ${total ? '' : 'disabled'}>この範囲を演習</button>
      <button class="btn danger" data-act="del-item" data-m="${m.id}" data-id="${it.id}">削除</button>
    </div></section>`;
}

function sameMapCard(m) {
  const rows = sameMapPairs(m);
  if (!rows.length) return '';
  return `<details class="card"><summary>同じ範囲マップの教材とまとめて紐づける</summary>
    <p class="mute small" style="margin:8px 0">同じ名前の項目どうしを、問題番号なしでまとめて紐づけます。</p>
    ${rows.map(({ b, pairs, linked, fresh }) => `<div class="same-row">
      <div><b>${esc(b.name)}</b><div class="mute small">同じ名前の項目 ${pairs.length}・紐づけ済み ${linked.length}</div></div>
      <div class="row">
        ${fresh.length ? `<button class="btn sm primary" data-act="peer-bulk" data-m="${m.id}" data-b="${b.id}">${fresh.length}件を紐づける</button>` : ''}
        ${linked.length ? `<button class="btn sm" data-act="peer-unbulk" data-m="${m.id}" data-b="${b.id}">まとめて外す</button>` : ''}
      </div></div>`).join('')}
  </details>`;
}

function peerSection(m, it) {
  const peers = itemPeers(m, it);
  const taken = new Set(peers.map((p) => p.it.id));
  const groups = state.materials.map((b) => {
    const opts = (b.chapters || []).flatMap((c) => c.items
      .filter((o) => o.id !== it.id && !taken.has(o.id))
      .map((o) => `<option value="${b.id}:${o.id}">${esc(c.name)} › ${esc(o.name)}</option>`));
    return opts.length ? `<optgroup label="${esc(b.name)}${b.id === m.id ? '（この教材）' : ''}">${opts.join('')}</optgroup>` : '';
  }).join('');
  const chips = peers.map((p) => `<span class="chip on" style="cursor:default">
      <button class="chip-link" data-act="open-item" data-m="${p.book.id}" data-id="${p.it.id}">📖 ${esc(p.book.name)} › ${esc(p.it.name)}</button>
      <button class="x" data-act="del-peer" data-m="${p.ownM}" data-id="${p.ownI}" data-idx="${p.idx}" aria-label="紐づけを外す">×</button></span>`).join('');
  const sugg = state.materials.filter((b) => b.id !== m.id).map((b) => ({ b, o: sameItemIn(m, it, b) }))
    .filter((x) => x.o && !taken.has(x.o.id))
    .map((x) => `<button class="chip" data-act="add-peer" data-m="${m.id}" data-id="${it.id}" data-to="${x.b.id}:${x.o.id}">＋ ${esc(x.b.name)} › ${esc(x.o.name)}</button>`).join('');
  return `<label>ほかの教材の項目と紐づける（問題番号なし）</label>
    ${chips ? `<div class="chips" style="margin-bottom:8px">${chips}</div>` : ''}
    ${sugg ? `<div class="mute small">同じ名前の項目（タップで紐づけ）</div><div class="chips" style="margin:4px 0 8px">${sugg}</div>` : ''}
    ${groups ? `<select id="peer-sel">${groups}</select>
      <div class="row" style="margin-top:8px"><button class="btn sm" data-act="add-peer" data-m="${m.id}" data-id="${it.id}">項目を紐づける</button></div>`
      : '<div class="mute small">ほかの教材に範囲マップの項目を作ると、ここから紐づけられます。</div>'}`;
}

function audioField(m) {
  const info = m?.audio;
  return `<label>音声（任意・リスニングなど）</label>
    ${info ? `<div class="row" style="margin-bottom:6px"><span class="badge s-new">${esc(info.name)}${info.dur ? ` ・ ${fmtSec(info.dur)}` : ''}</span>
      <button class="btn sm danger" type="button" data-act="audio-del" data-m="${m.id}">削除</button></div>` : ''}
    <input class="inp" type="file" name="audio" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac">
    <div class="mute small">${info ? '別のファイルを選ぶと置き換わります。' : ''}演習と本番モードで、画面の下にプレーヤーが出ます。演習では問題ごとに音声の頭の位置を登録できます。</div>`;
}

function pdfField(m, k) {
  const info = m?.pdf?.[k];
  return `<label>${PDF_KINDS[k]}（任意）</label>
    ${info ? `<div class="row" style="margin-bottom:6px"><span class="badge s-new">${esc(info.name)} ・ ${info.pages}ページ</span>
      <button class="btn sm danger" type="button" data-act="pdf-del" data-m="${m.id}" data-k="${k}">削除</button></div>` : ''}
    <input class="inp" type="file" name="pdf_${k}" accept="application/pdf">
    ${info ? '<div class="mute small">別のファイルを選ぶと置き換わります。</div>' : ''}
    ${info?.photo
    ? `<div class="photo-in"><span class="small">📷 写真を最後のページに足す</span><input class="inp" type="file" name="photoadd_${k}" accept="image/*" multiple></div>`
    : `<div class="photo-in"><span class="small">📷 ${info ? '写真から作り直す（今のPDFと置き換わります）' : '写真から作る'}</span><input class="inp" type="file" name="photo_${k}" accept="image/*" multiple></div>`}
    <div class="mute small">${k === 'q' ? 'ワークやプリントの写真をそのまま使えます。選んだ順に1枚1ページになり、まだ判定していない教材は問題数を写真の枚数に合わせます（1ページ＝1問）。' : '答えのページの写真をそのまま使えます。選んだ順に1枚1ページになります。'}${info ? '隠す枠はページ番号ごとに残るので、作り直すと前のページの枠がそのまま出ます。' : ''}</div>`;
}

function materialForm(m) {
  const isNew = !m;
  const body = `${isNew ? `<a class="card ai-entry" href="#/ai"><div><div class="mat-name">AIでまとめて作る</div>
      <div class="mute small">PDFや単語帳をAIに読ませて、教材・範囲マップ・問題の紐づけ・一問一答のカードを一度に作成</div></div><span class="ai-arrow">›</span></a>` : ''}
  <section class="card"><form data-form="material" ${m ? `data-m="${m.id}"` : 'data-isnew'}>
    <label>教材名</label><input class="inp" name="name" value="${esc(m?.name || '')}" placeholder="例: 宅建 過去問2023" required>
    <div class="field-row"><div><label>種類</label>
      <select name="kind" ${m?.deck ? 'disabled' : ''}>${(m?.deck ? [DECK_KIND] : m ? KINDS : [...KINDS, DECK_KIND]).map((k) => `<option ${m?.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
      <div data-nodeck ${m?.deck ? 'hidden' : ''}><label>問題数</label><input class="inp" name="count" type="number" min="0" max="3000" value="${m ? m.count : 50}" ${m?.deck ? 'readonly' : ''} required></div></div>
    <label class="check"><input type="checkbox" name="lang" value="on" ${m && matLang(m) ? 'checked' : ''}> 語学モード</label>
    <div data-langsel><label>言語（読み上げに使います）</label><select name="langCode">${LANGS.map((l) => `<option value="${l.code}" ${langOf(m).code === l.code ? 'selected' : ''}>${l.name}</option>`).join('')}</select></div>
    <div data-deckonly ${m?.deck ? '' : 'hidden'}><label>読み上げる側（一問一答）</label>
      <select name="tts"><option value="q" ${ttsSide(m || {}) === 'q' ? 'selected' : ''}>問いを読む</option><option value="a" ${ttsSide(m || {}) === 'a' ? 'selected' : ''}>答えを読む</option><option value="" ${ttsSide(m || {}) === '' ? 'selected' : ''}>読み上げない</option></select>
      <label>読み上げの速さ</label>
      <select name="ttsRate">${[['0.7', 'ゆっくり'], ['0.85', 'やや遅め'], ['1', 'ふつう']].map(([v, l]) => `<option value="${v}" ${String(m?.ttsRate || '1') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${m ? `<div class="row" style="margin-top:8px"><button class="btn sm" type="button" data-act="speak-try" data-m="${m.id}">試し聞き（保存した設定で）</button></div>` : ''}</div>
    <p class="mute small" style="margin-top:2px">オンにすると、この教材の演習・参考書の画面に「単語ストック」の入力欄が出ます。一問一答なら、読み上げ（▶︎）も使えます。教材のページに「単語ストック」への入口も出ます。</p>
    <div data-nodeck ${m?.deck ? 'hidden' : ''}>
    <p class="mute small">参考書で問題を管理しない場合は0にしてください。問題数は後から増やせます（減らしても記録は残ります）。</p>
    <label>もう解いた問題（任意）</label><input class="inp" name="solved" placeholder="例: 1-120, 135">
    <p class="mute small" style="margin-top:2px">このアプリを使う前に解いた問題の番号を入れると、その問題が最初から「理解」になります（まだ判定していない問題だけ）。復習が一度に来ないように、復習日は2週間に散らします。演習の記録や連続日数には数えません。</p>
    <label class="check"><input type="checkbox" name="timer" value="on" ${(m ? m.timer ?? m.kind !== '参考書' : true) ? 'checked' : ''}> 演習で1問ごとの時間を測る</label>
    <p class="mute small" style="margin-top:2px">問題がある教材だけで使えます。合計の勉強時間は記録しません。2回目からは目安時間と比べて色が変わります。</p>
    <label class="check"><input type="checkbox" name="rec" value="on" ${m?.rec ? 'checked' : ''}> 演習で自分の答えを録音する（スピーキング・面接など）</label>
    <p class="mute small" style="margin-top:2px">演習画面に録音ボタンが出ます。録音はこの端末にだけ保存され、つまずきノートの「録音を聞き返す」でまとめて振り返れます。</p>
    <label class="check"><input type="checkbox" name="redsheet" value="on" ${(m ? redOn(m) : kindDef(KINDS[0]).red) ? 'checked' : ''}> PDFで赤シートモードを使う（隠す枠をつくって、赤シートで消す）</label>
    <p class="mute small" style="margin-top:2px">オフにすると、PDFの画面から「隠す」「赤シート」のボタンと枠が出なくなります。つくった枠は消えずに残り、オンに戻すとまた使えます。新しい教材は、プリントだけ最初からオンです。写真から作ったときもオンになります。</p>
    <label class="check"><input type="checkbox" name="exam" value="on" ${(m ? examOn(m) : kindDef(KINDS[0]).exam) ? 'checked' : ''}> 本番モードを使う（制限時間つきで、通しで解く）</label>
    <p class="mute small" style="margin-top:2px">オンにすると、教材のページに「本番モードで解く」が出ます。新しい教材は、過去問だけ最初からオンです。</p>
    ${pdfField(m, 'q')}${pdfField(m, 'a')}${audioField(m)}
    <p class="mute small">PDF・音声はこの端末のブラウザ内にだけ保存され、外部には送信されません。設定の「まるごとバックアップ」で一緒に保存できます。</p>
    </div>
    <p class="mute small" data-deckonly ${m?.deck ? '' : 'hidden'}>一問一答は、カードの数が問題数になります。${m ? '「カードを追加」で増やせます。' : '追加したあと、カードを貼り付けます。'}</p>
    <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">${isNew ? '追加する' : '保存'}</button></div>
  </form></section>
  ${m && m.pdf && m.pdf.q ? `<section class="card"><form data-form="autopage" data-m="${m.id}">
    <div class="panel-title" style="font-size:15px">問題ページをまとめて割り当て</div>
    <p class="mute small" style="margin:4px 0 0">「1ページに何問」と開始ページから、各問題のページを自動で決めます。ずれた問題は演習中に登録し直せます。</p>
    <div class="field-row"><div><label>開始ページ</label><input class="inp" name="start" type="number" min="1" value="1"></div>
      <div><label>1ページあたりの問題数</label><input class="inp" name="per" type="number" min="1" value="1"></div></div>
    <div class="row" style="margin-top:12px"><button class="btn" type="submit">割り当てる</button></div>
  </form></section>` : ''}
  ${m ? `<button class="btn block" data-act="hide-one" data-m="${m.id}">${m.hidden ? 'ホームに表示する' : 'ホームから非表示にする'}</button>
  <button class="btn danger block" data-act="del-material" data-m="${m.id}">この教材を削除</button>
  ${wipePanel(m)}` : ''}`;
  render({ title: isNew ? '教材を追加' : '教材の設定', back: isNew ? '/mats' : `/m/${m.id}`, body });
}



/* ---------- まとめて消す（教材の設定のいちばん下） ---------- */
const WIPES = [
  { k: 'notes', label: '範囲マップの要点メモ', has: (m) => itemsOf(m).some((i) => (i.note || '').trim()) },
  { k: 'links', label: '範囲マップの紐づけ', has: (m) => itemsOf(m).some((i) => (i.links || []).length) },
  { k: 'map', label: '範囲マップ（章と項目まるごと）', has: (m) => (m.chapters || []).length },
  { k: 'memo', label: 'つまずきメモ（問題のメモ）', has: (m) => Object.values(m.questions).some((q) => (q.memo || '').trim()) },
  { k: 'judge', label: '判定と演習の記録（未着手に戻す）', has: (m) => Object.values(m.questions).some((q) => q.status !== 'new' || q.n) || itemsOf(m).some((i) => i.rv) },
  { k: 'title', label: '問題の一言タイトル', has: (m) => !m.deck && Object.values(m.questions).some((q) => (q.title || '').trim()) },
  { k: 'page', label: '問題・解答PDFのページ登録', has: (m) => Object.values(m.questions).some((q) => q.page || q.apage) },
  { k: 'at', label: '音声の頭の位置の登録', has: (m) => Object.values(m.questions).some((q) => q.at != null) },
  { k: 'pdf', label: '添付したPDF', has: (m) => !!(m.pdf && (m.pdf.q || m.pdf.a)) },
  { k: 'audio', label: '添付した音声', has: (m) => !!m.audio },
  { k: 'recs', label: '録音', has: (m) => recCount(m) > 0 },
];
function wipePanel(m) {
  const opts = WIPES.filter((w) => w.has(m));
  if (!opts.length) return '';
  return `<details class="card" style="margin-top:18px"><summary class="mute small">まとめて消す</summary>
    <p class="mute small" style="margin:8px 0">選んだものだけ消えます。元に戻せないので、心配なら先にバックアップしてください。</p>
    ${opts.map((w) => `<label class="row" style="gap:8px;margin:8px 0;font-weight:400"><input type="checkbox" class="wipe" value="${w.k}">${w.label}</label>`).join('')}
    <button class="btn danger block" style="margin-top:10px" data-act="wipe" data-m="${m.id}">選んだものを消す</button>
  </details>`;
}
async function wipe(m, keys) {
  const has = (k) => keys.includes(k);
  if (has('recs')) await removeRecs(m);
  if (has('map')) { m.chapters = []; ui.mats[m.id] && (ui.mats[m.id].item = null); }
  for (const it of itemsOf(m)) {
    if (has('notes')) { it.note = ''; delete it.noteBase; }
    if (has('links')) it.links = [];
    if (has('judge')) delete it.rv;
  }
  for (const [n, q] of Object.entries(m.questions)) {
    if (has('memo')) q.memo = '';
    if (has('title')) q.title = '';
    if (has('page')) { q.page = null; q.apage = null; }
    if (has('at')) q.at = null;
    if (has('judge')) { Object.assign(q, { status: 'new', streak: 0, due: null, last: null, n: 0 }); delete q.c1; delete q.c2; delete q.over; delete q.fsrs; }
    // 何も残っていない問題は記録ごと外す
    if (q.status === 'new' && !q.n && !q.memo && !q.title && !q.loc && !q.page && !q.apage && q.at == null && !(q.recs || []).length) delete m.questions[n];
  }
  if (has('pdf')) for (const k of ['q', 'a']) await removePdf(m, k).catch(() => {});
  if (has('audio')) await removeAudio(m).catch(() => {});
  save();
}

/* ---------- 教材の整理（表示・非表示） ---------- */
function manageView() {
  const rows = state.materials.map((m) => {
    const sub = m.deck ? `一問一答 ・ ${m.count}枚` : m.count ? `${esc(m.kind)} ・ ${m.count}問` : `${esc(m.kind)} ・ ${itemsOf(m).length}項目`;
    return `<div class="mg-row od-item ${m.hidden ? 'off' : ''}" data-id="${m.id}">
      <button type="button" class="od-grip" aria-label="${esc(m.name)}をつかんで動かす（↑↓キーでも動かせます）">⋮⋮</button>
      <div class="mg-main"><div class="mat-name">${esc(m.name)}</div><div class="mute small">${sub}</div></div>
      <button class="switch ${m.hidden ? '' : 'on'}" role="switch" aria-checked="${!m.hidden}" aria-label="${esc(m.name)}をホームに表示" data-act="toggle-hidden" data-m="${m.id}"><i></i></button>
    </div>`;
  }).join('');
  const readRows = rdReads().map((r) => `<div class="mg-row ${r.hidden ? 'off' : ''}">
      <div class="mg-main"><div class="mat-name">${esc(r.name)}</div><div class="mute small">読解 ・ ${readTotal(r)}問</div></div>
      <button class="switch ${r.hidden ? '' : 'on'}" role="switch" aria-checked="${!r.hidden}" aria-label="${esc(r.name)}を教材タブに表示" data-act="toggle-hidden-read" data-r="${r.id}"><i></i></button>
    </div>`).join('');
  const body = `
    <section class="card">
      <p class="mute small" style="margin:0 0 6px">オフにした教材は、ホーム・今日の復習・集計に出なくなります。記録やPDFは消えず、いつでも戻せます。⋮⋮をつかんで上下に動かすと、教材一覧の順番が変わります。</p>
      <div class="row" style="margin-bottom:6px"><button class="btn sm" data-act="show-all">すべて表示</button><button class="btn sm" data-act="hide-all">すべて非表示</button></div>
      ${rows ? `<div class="od-list" id="mg-list">${rows}</div>` : ''}${readRows}${rows || readRows ? '' : '<div class="mute small">教材がありません</div>'}
    </section>`;
  render({ title: '教材の整理', back: '/mats', body });
  orderDrag(document.getElementById('mg-list'), (ids) => { state.materials = sortByIds(state.materials, ids); save(); });
}

// ids の順に並べ直す（ids にないものは、元の順のまま後ろへ）。保存の形は変わらない（配列の順番だけ）
function sortByIds(arr, ids) {
  const pos = new Map(ids.map((id, i) => [id, i]));
  return arr.map((x, i) => ({ x, k: pos.has(x.id) ? pos.get(x.id) : ids.length + i })).sort((a, b) => a.k - b.k).map((o) => o.x);
}

/* つかんで並べ替える（教材の整理・計画のボタンの順番で使う。ポインター操作なのでマウスでも指でも同じ）
   .od-item の中の .od-grip（⋮⋮）をつかむと上下に動く。⋮⋮の上だけ画面スクロールを止める。↑↓キーでも動く。
   離したら done(新しい順の id の配列) を呼ぶ。 */
function orderDrag(list, done) {
  if (!list) return;
  const sc = list.closest('.sheet-box'); // 下から出る画面の中なら、その中をスクロールする
  const scrollTop = () => (sc ? sc.scrollTop : window.scrollY);
  const sync = () => done([...list.querySelectorAll(':scope > .od-item')].map((el) => el.dataset.id));
  list.querySelectorAll(':scope > .od-item > .od-grip').forEach((grip) => {
    const item = grip.parentElement;
    grip.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const other = e.key === 'ArrowUp' ? item.previousElementSibling : item.nextElementSibling;
      if (!other) return;
      if (e.key === 'ArrowUp') list.insertBefore(item, other); else list.insertBefore(other, item);
      sync(); grip.focus();
    });
    grip.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      item.classList.add('lift');
      let pointerY = e.clientY, startDoc = e.clientY + scrollTop(), raf = 0;
      const place = () => {
        item.style.transform = `translateY(${pointerY + scrollTop() - startDoc}px)`; // 真っすぐ上下だけ
        for (let guard = 0; guard < 60; guard++) { // 隣の項目の真ん中を越えたら、入れ替える
          const box = item.getBoundingClientRect(), mid = box.top + box.height / 2;
          const next = item.nextElementSibling, prev = item.previousElementSibling;
          let swap = null;
          if (next) { const nb = next.getBoundingClientRect(); if (mid > nb.top + nb.height / 2) swap = next; }
          if (!swap && prev) { const pb = prev.getBoundingClientRect(); if (mid < pb.top + pb.height / 2) swap = prev; }
          if (!swap) break;
          const before = item.offsetTop;
          if (swap === next) list.insertBefore(next, item); else list.insertBefore(prev, item.nextSibling); // つかんでいる項目は動かさず、隣を動かす
          startDoc += item.offsetTop - before;
          item.style.transform = `translateY(${pointerY + scrollTop() - startDoc}px)`;
        }
      };
      const scrollLoop = () => { // 上下の端に近づいたら、自動でスクロール
        const r = sc ? sc.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
        const edge = 90;
        const v = pointerY < r.top + edge ? -Math.ceil((r.top + edge - pointerY) / 6) : pointerY > r.bottom - edge ? Math.ceil((pointerY - (r.bottom - edge)) / 6) : 0;
        if (v) { (sc || window).scrollBy(0, v); place(); }
        raf = requestAnimationFrame(scrollLoop);
      };
      const move = (ev) => { pointerY = ev.clientY; place(); };
      const end = () => {
        cancelAnimationFrame(raf);
        grip.removeEventListener('pointermove', move);
        grip.removeEventListener('pointerup', end);
        grip.removeEventListener('pointercancel', end);
        item.classList.remove('lift'); item.style.transform = '';
        sync();
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', end);
      grip.addEventListener('pointercancel', end);
      raf = requestAnimationFrame(scrollLoop);
    });
  });
}

/* 計画の上のボタン（チップ）の順番を変える、下から出る画面。いちばん上が左はしのボタン */
function planOrderSheet() {
  const o = document.createElement('div');
  o.className = 'modal sheet';
  o.innerHTML = `<div class="modal-box sheet-box" role="dialog" aria-modal="true" aria-label="計画のボタンの順番">
    <div class="sheet-h"><b>計画のボタンの順番</b><button type="button" class="btn sm primary" data-r="done">完了</button></div>
    <p class="mute small" style="margin:0 0 4px">⋮⋮をつかんで上下に動かします。いちばん上が、左はしのボタンになります。</p>
    <div class="od-list" id="od-plans">${plans().map((x) => `<div class="mg-row od-item" data-id="${x.id}">
      <button type="button" class="od-grip" aria-label="${esc(x.name)}をつかんで動かす（↑↓キーでも動かせます）">⋮⋮</button>
      <div class="mg-main"><div class="mat-name">${esc(x.name)}</div><div class="mute small">試験 ${mdY(x.date)}</div></div>
    </div>`).join('')}</div></div>`;
  o.addEventListener('click', (e) => {
    if (e.target !== o && !e.target.closest('[data-r="done"]')) return;
    o.remove(); route();
  });
  document.body.appendChild(o);
  orderDrag(o.querySelector('#od-plans'), (ids) => { state.plans = sortByIds(plans(), ids); save(); });
  o.querySelector('[data-r="done"]').focus();
}

/* ---------- AIでまとめて作る ----------
   プロンプトをコピー → AIアプリにPDFと一緒に送る → 返ってきたJSONを貼り付けて、教材・範囲マップ・紐づけを一括作成。
   PDFはこのアプリからAIへは送らない（ユーザーが自分でAIアプリに添付する）。 */
const AI_PROMPT = `あなたは学習アプリ「Moon Orbit」のデータ作成を手伝います。
添付したPDF（参考書・テキスト、問題集・プリント・過去問など）を読み、下の形式のJSONだけを出力してください。説明文は不要です。

## 形式
\`\`\`json
{
  "materials": [
    {
      "key": "book",
      "name": "教材名（例: 宅建 テキスト）",
      "kind": "参考書",
      "count": 0,
      "chapters": [
        {
          "name": "章の名前",
          "items": [
            {
              "name": "項目（節・テーマ）の名前",
              "pages": "p.12-18",
              "links": [{ "material": "drill", "range": "1-5" }]
            }
          ]
        }
      ]
    },
    {
      "key": "drill",
      "name": "教材名（例: 数学 解法集）",
      "kind": "問題集",
      "count": 50,
      "chapters": [
        {
          "name": "章の名前（例: 第1章 数と式）",
          "items": [
            { "name": "項目の名前（例: 因数分解）", "range": "1-6", "pages": "p.8-15" }
          ]
        }
      ],
      "questions": [{ "n": 1, "title": "問題の短い見出し（20字以内）", "page": 1 }]
    }
  ]
}
\`\`\`

## 進め方（この順に決める）
- 添付した画像・PDFは、すべて読んでから決める（1枚目や目次だけで決めない）。
0. PDFと一緒に、教材の種類や数え方が書き添えてあれば（例「白紙再現シートです。1枚1問で」）、下のルールよりそれを優先する。
1. 教材の種類（kind）を決める。内容の分野（物理の解説など）ではなく、教材の形と使い方で決める。説明を読む本は「参考書」、番号付きの問題を解く冊子は「問題集」、試験の問題は「過去問」、授業などで配られたプリントの束は「プリント」。
   解説が多くても、番号付きの例題・問題が並ぶ本（チャート式などの例題集・問題集）は「問題集」。目次に問題番号がなくても、例題一覧・問題一覧や本文に番号付きの問題があれば、そこから数える。
   問題番号がなくても、1枚ずつ自分で取り組むプリント（白紙再現シート・暗記シート・穴埋めプリント・まとめテストなど）は「プリント」にして、1枚を1問と数える。解説が書いてあっても、プリントが1枚ずつ分かれていれば参考書にしない。
2. 1問の単位を決める（下の「問題の数え方」）。
3. 目次や大見出しをもとに chapters（章）を作る。
4. items（項目）を作る。項目は、1回の勉強で扱える大きさにまとめる（目安: 参考書なら数ページ〜十数ページ、問題なら数問〜十数問）。ページの中の小見出しや、用語・公式1つごとに項目を分けない。
5. count・questions・range・pages を書く。
6. 出力する前に確かめる: count が問題の数と合っているか。range の番号がすべて 1〜count の中にあるか。すべての問題がどれかの項目に入っているか。

## 問題の数え方
- 問題番号は 1 から順に、通し番号で数える（例題・練習問題なども通し番号にする）。count はその数。
- 番号の付いた問題1つを1問と数える。その中の小問（(1)(2)、①②、ア・イ、a・b、[ア][イ] などの解答欄）は、別の問題として数えず、親の1問に含める。例: 問1に(1)〜(3)、問2に(1)(2)があれば、2問。
- 「第1問」の中に「問1」「問2」…がある2段の形（共通テストなどの大問と設問）では、設問（問1・問2…）を1問と数え、大問は chapters か items にする。例: 第1問に問1〜問5、第2問に問1〜問4があれば、9問（通し番号 1〜9）。このとき title には「第2問 問3」のように元の番号を入れる。設問の中の (1)(2)・[ア][イ] は数えない。
- 1ページ（1枚のプリント）をまとめて1問として数える教材では、プリントの枚数を count にする。1枚の中の小問の番号（例「1-50」）は、range にも count にも使わない。項目の range は書かない。
- 迷ったときは、細かく分けない。

## 書き方
- 添付したPDF1つにつき、materials を1つ作る。ただし、1冊の中で問題番号が1から振り直されている部分（例: 数学IIの例題1〜262と、数学Bの例題1〜94。上巻と下巻）は、それぞれ別の materials に分け、番号は本の番号のまま使う。教材名には「数学II」「数学B」のように区別できる言葉を入れる。共通テストの大問ごとに「問1」から始まるような、1回の試験の中の振り直しは分けない。
- 「まとめて1つの教材に」と書き添えてある場合は、複数の本（例: 数学Aと数学B）を1つの materials にまとめ、問題番号は全体の通し番号にして、すべての章に "book" で本の名前（20字以内。例: "数学A"）を入れる。同じ本の章は続けて並べる。まとめるように書かれていなければ "book" は書かない。
- kind は「参考書」「過去問」「問題集」「プリント」のどれか。
- 番号付きの問題が1問もなく、読んで理解するための本（教科書・参考書・解説書）だけ、count を 0 にして、chapters と items だけを作る。1枚ずつのプリントの束は、ここに当てはめない。
- 参考書でも、番号付きの問題（例題・解法・演習など）がある本は count を問題の数にして、items の range に問題番号を書く。
- 問題のある教材でも、目次や見出しがあれば chapters と items を作る。項目の range には、その教材の中の問題番号（例「1-6」「5,8」）を書く。
- 例題一覧・問題一覧があれば、count はそこに書かれた最後の番号にし、questions の title は一覧の見出しを写す。一覧の番号に節の番号（❶❷・①② などの丸数字）が付いていれば、それは目次の節の番号。各節の問題番号の範囲を、その節の項目の range に書く（例: ❶が例題1、❷が例題8から始まっていれば、節1の range は「1-7」）。
- pages は参考書のページ範囲。わからなければ省略する。
- questions には、見出しが分かる問題をすべて書く。目次・問題の見出し・問題文のどれかから内容が分かる問題は、1問も省略しない。title は内容が分かる短い見出し（20字以内）、page はその問題があるPDFのページ。見出しがどうしても分からない問題だけ省く。
- 過去問で、試験時間（制限時間）がPDFに書いてあれば、その教材に "time" を分の数字で入れる（例 "time": 80）。書いてなければ省略する。問題ごとの時間は推測で書かない。
- links は「参考書の項目」と「別の問題の教材の問題番号」の対応。参考書と問題の教材を別々に添付したときだけ書く。material には問題側の key、range には「1-5」「3,7,10」のような番号を書く。対応がはっきりしないときは書かない。
- 推測で内容を作らない。PDFに書かれていることだけを使う。読み取れない問題の数や見出しを、推測で埋めない。
- 数式は、$ で囲んだLaTeX形式で書く（例: $\\int_0^1 x^2\\,dx$、$\\frac{a}{b}$）。数式の中を普通の文字（∫ や x² など）にしない。JSONの文字列の中では、バックスラッシュ（\\）を2つ重ねて書く（例: "$\\\\frac{a}{b}$"）。
- 出力はJSONのコードブロック1つだけにする。`;

const AI_DECK_PROMPT = `あなたは学習アプリ「Moon Orbit」の一問一答カード作成を手伝います。
添付した画像・PDF（単語帳・用語集・一問一答集・ノートなど）を読み、下の形式のJSONだけを出力してください。説明文は不要です。

## 形式
\`\`\`json
{
  "materials": [
    {
      "name": "教材名（例: 英単語 Part1）",
      "kind": "一問一答",
      "cards": [
        { "q": "問い（単語・用語・短い問題）", "a": "答え" }
      ]
    }
  ]
}
\`\`\`

## ルール
- 1つの単語帳・用語集・章につき、materials を1つ作る。kind は必ず「一問一答」にする。
- cards は1問1枚。q は問い、a は答え。目次・章・ページ・問題番号などは作らない。
- 画面に書かれているものだけを写す。答えが載っていないときは a を空にする（推測で埋めない）。
- 読み取れない文字は、勝手に直さず「？」にする。
- 答えが複数あるときは、1つの a の中に「、」で並べる。
- 文章は意味を変えずにそのまま写す。短くまとめたり言い換えたりしない。
- 1つの教材に入れるのは3000枚まで。
- 数式は、$ で囲んだLaTeX形式で書く（例: $\\int_0^1 x^2\\,dx$、$\\frac{a}{b}$）。数式の中を普通の文字（∫ や x² など）にしない。JSONの文字列の中では、バックスラッシュ（\\）を2つ重ねて書く（例: "$\\\\frac{a}{b}$"）。
- 出力はJSONのコードブロック1つだけにする。`;

/* AIの返答からJSONを取り出す。
   AIがよくやる崩れ（コメント・最後のカンマ・全角の引用符・途中で切れた貼り付け）は、できるだけ直して読む。
   途中で切れていて、読めたところまでで閉じたときは extractJson.cut = true にする */
function looseJson(src) {
  let out = '', inStr = false, esc = false, curly = false;
  const stack = [];
  let last = null; // 最後に閉じた { } / [ ] の位置と、そのときの入れ子
  const dropComma = () => { out = out.replace(/,\s*$/, ''); };
  for (let k = 0; k < src.length; k++) {
    let c = src[k];
    if (inStr) {
      if (esc) { esc = false; out += c; continue; }
      if (c === '\\') { esc = true; out += c; continue; }
      if (c === '"' || (curly && c === '”')) { inStr = false; out += '"'; continue; }
      if (c === '\n') { out += '\\n'; continue; }
      if (c === '\r' || c === '\t') { out += c === '\t' ? '\\t' : ''; continue; }
      out += c; continue;
    }
    if (c === '/' && src[k + 1] === '/') { while (k < src.length && src[k] !== '\n') k++; out += '\n'; continue; }
    if (c === '/' && src[k + 1] === '*') { const e = src.indexOf('*/', k + 2); k = e < 0 ? src.length : e + 1; continue; }
    if (c === '“' || c === '”' || c === '"') { inStr = true; curly = c !== '"'; out += '"'; continue; }
    if (c === ' ' || c === '　') c = ' ';
    if (c === '，') c = ','; if (c === '：') c = ':';
    if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    if (c === '}' || c === ']') { dropComma(); stack.pop(); out += c; last = { len: out.length, stack: stack.slice() }; continue; }
    out += c;
  }
  if (!stack.length && !inStr) return { s: out, cut: false };
  if (!last || !last.stack.length) return { s: out, cut: false };
  let s = out.slice(0, last.len).replace(/,\s*$/, '');
  return { s: s + last.stack.reverse().join(''), cut: true };
}
function extractJson(text) {
  extractJson.cut = false;
  const s = String(text || '').replace(/^﻿/, '').replace(/[​-‍⁠]/g, '').trim();
  const bodies = [...s.matchAll(/```[a-zA-Z]*\s*([\s\S]*?)```/g)].map((m) => m[1]);
  bodies.push(s.replace(/^```[a-zA-Z]*\s*$/gm, '')); // コードブロックの閉じ忘れ・切れた貼り付けも読む
  for (const body of bodies) {
    const i = body.indexOf('{');
    if (i < 0) continue;
    const j = body.lastIndexOf('}');
    if (j > i) { try { return JSON.parse(body.slice(i, j + 1)); } catch (e) { /* 下で直して読む */ } }
    try {
      const r = looseJson(body.slice(i));
      const v = JSON.parse(r.s);
      extractJson.cut = r.cut;
      return v;
    } catch (e) { /* 次の候補へ */ }
  }
  return null;
}
const clip = (v, n) => String(v ?? '').trim().slice(0, n);

/* AIの出力を検証して、作成予定のデータにする（まだ state には入れない） */
const aiNote = (it) => [it.pages ? `📖 ${clip(it.pages, 60)}` : '', clip(it.note, 2000)].filter(Boolean).join('\n');

function parseAi(text) {
  const j = extractJson(text);
  if (!j || !Array.isArray(j.materials) || !j.materials.length) return { error: 'JSONを読み取れませんでした。AIの返答をそのまま全部貼り付けてください。' };
  const reads = readsFromJson(j.materials); // kind が「読解」のものは、教科書のページと対応する文章問題として別に作る
  const mats = j.materials.filter((x) => !rdIsRead(x)).slice(0, 20).map((x, i) => {
    if (clip(x.kind, 20) === DECK_KIND || (Array.isArray(x.cards) && !Array.isArray(x.chapters))) {
      const dm = createDeck(clip(x.name, 80) || `一問一答${i + 1}`);
      const rows = (Array.isArray(x.cards) ? x.cards : []).slice(0, 3000).map((c) => ({ q: clip(c && c.q, 300), a: clip(c && c.a, 300) })).filter((c) => c.q);
      if (!rows.length) return null; // カードが1枚もない一問一答は作らない
      pushCards(dm, rows);
      return { key: clip(x.key, 40) || dm.name, m: dm };
    }
    let count = Math.max(0, Math.min(3000, parseInt(x.count, 10) || 0));
    // count が0でも項目に問題番号の範囲があれば、いちばん大きい番号を問題数にする
    if (!count) {
      const ranges = (Array.isArray(x.chapters) ? x.chapters : []).flatMap((c) => (Array.isArray(c.items) ? c.items : []).map((it) => it.range));
      count = Math.min(3000, Math.max(0, ...ranges.map((r) => Math.max(0, ...parseRange(r, 3000)))));
    }
    const rawKind = clip(x.kind, 20);
    const kind = KINDS.includes(rawKind) ? rawKind
      : /プリント|確認|小テスト/.test(rawKind) ? 'プリント'
      : /過去/.test(rawKind) ? '過去問'
      : /参考|テキスト|教科書/.test(rawKind) ? '参考書'
      : (count ? '問題集' : '参考書');
    const name = clip(x.name, 80) || `教材${i + 1}`;
    const chapters = (Array.isArray(x.chapters) ? x.chapters : []).slice(0, 200).map((c) => ({
      id: uid(), name: clip(c.name, 80) || '未分類', book: clip(c.book, 20),
      items: (Array.isArray(c.items) ? c.items : []).slice(0, 300).map((it) => ({
        id: uid(), name: clip(it.name, 120) || '項目',
        range: count ? clip(it.range, 200) : '',
        note: aiNote(it), noteBase: aiNote(it),
        links: [], _links: Array.isArray(it.links) ? it.links.slice(0, 20) : [],
      })),
    }));
    const questions = {};
    for (const q of (Array.isArray(x.questions) ? x.questions : [])) {
      const n = parseInt(q.n, 10);
      if (!(n >= 1 && n <= count)) continue;
      const p = { ...blankQ() };
      if (q.title) p.title = clip(q.title, 60);
      if (parseInt(q.page, 10) > 0) p.page = parseInt(q.page, 10);
      questions[n] = p;
    }
    const examMin = parseInt(x.time, 10);
    const mat = { id: uid(), name, kind, count, questions, chapters, redSheet: kindDef(kind).red, exam: kindDef(kind).exam };
    if (examMin >= 1 && examMin <= 600) mat.examMin = examMin;
    return { key: clip(x.key, 40) || name, m: mat };
  }).filter(Boolean);
  if (!mats.length && !reads.length) return { error: 'カードを読み取れませんでした。AIの返答に、問い（q）と答え（a）の組が入っているか確認してください。' };
  // links: key か教材名で問題側を探し、範囲が有効なものだけ残す
  let linkN = 0;
  for (const { m } of mats) for (const it of itemsOf(m)) {
    for (const l of it._links) {
      const t = mats.find((x) => x.key === l.material || x.m.name === l.material);
      const range = clip(l.range, 200);
      if (t && t.m.count && parseRange(range, t.m.count).length) { it.links.push({ mid: t.m.id, range }); linkN++; }
    }
    delete it._links;
  }
  return { mats: mats.map((x) => x.m), linkN, reads };
}


/* 既存の教材をAIの結果で上書きする。判定の記録・自分のノート・PDFは残す */
function overwriteMaterial(ex, m) {
  ex.name = m.name; ex.kind = m.kind; ex.count = m.count;
  if (m.examMin) ex.examMin = m.examMin;
  const old = ex.chapters || [];
  ex.chapters = m.chapters.map((c) => {
    const oc = old.find((x) => x.name === c.name);
    return {
      ...c, id: oc ? oc.id : c.id,
      items: c.items.map((it) => {
        const oi = oc && oc.items.find((x) => x.name === it.name);
        if (!oi) return it;
        return { ...it, id: oi.id, note: noted(oi) ? oi.note : it.note, links: it.links.length ? it.links : (oi.links || []), ...(oi.rv ? { rv: oi.rv } : {}), ...(oi.rvOn ? { rvOn: true } : {}), ...(oi.pdfPage ? { pdfPage: oi.pdfPage } : {}) };
      }),
    };
  });
  for (const [n, q] of Object.entries(m.questions)) {
    const cur = getQ(ex, +n);
    ex.questions[n] = { ...cur, title: q.title || cur.title, page: q.page ?? cur.page };
  }
  return ex;
}

function aiView() {
  const r = ui.ai.result;
  const preview = r && r.mats ? `<section class="card"><form data-form="ai-create">
      <div class="panel-title" style="font-size:15px">④ この内容で作成</div>
      <p class="mute small" style="margin:4px 0 6px">紐づけ ${r.linkN}件。PDFもここで選んでおくと、作成と同時に添付されます（あとから教材の設定でも添付できます）。</p>
      ${state.materials.some((x) => !x.deck) ? '<p class="mute small" style="margin:0 0 6px">同じ名前の教材があると「上書き」が選ばれます。上書きすると教材名・問題数・範囲マップが新しくなり、判定の記録・自分で書いた要点メモ・添付済みのPDFは残ります。</p>' : ''}
      ${readsPreview(r.reads || [])}
      ${r.mats.map((m, i) => {
        const items = itemsOf(m).length;
        const same = state.materials.find((x) => !x.deck && x.name.trim() === m.name.trim());
        const target = `<label>入れ方</label><select name="aitarget_${i}">
            <option value="">新しい教材として追加</option>
            ${state.materials.filter((x) => !x.deck).map((x) => `<option value="${x.id}" ${same && same.id === x.id ? 'selected' : ''}>上書き：${esc(x.name)}</option>`).join('')}
          </select>`;
        return `<div class="ai-mat"><div class="mat-name">${esc(m.name)}</div>
          <div class="mute small">${m.deck ? `一問一答 ・ ${m.count}枚` : `${esc(m.kind)}${m.count ? ` ・ ${m.count}問` : ''}`}${m.chapters.length ? ` ・ ${m.chapters.length}章 ${items}項目` : ''}</div>
          ${m.chapters.length ? `<details><summary class="mute small">範囲マップを見る</summary><div class="ai-toc">${m.chapters.map((c) => `<b>${esc(c.name)}</b>${c.items.map((it) => `<div>・${esc(it.name)}${it.links.length ? ' <span class="badge s-ok">紐づけあり</span>' : ''}</div>`).join('')}`).join('')}</div></details>` : ''}
          ${m.deck ? `<details><summary class="mute small">カードを見る</summary><div class="ai-toc">${m.cards.slice(0, 30).map((c) => `<div>・${mathHtml(c.q)} → ${mathHtml(c.a) || '（空）'}</div>`).join('')}${m.cards.length > 30 ? `<div class="mute">ほか${m.cards.length - 30}枚</div>` : ''}</div></details>` : state.materials.some((x) => !x.deck) ? target : ''}
          ${m.deck || !m.count ? '' : `<label>もう解いた問題（任意）</label><input class="inp" name="aisolved_${i}" placeholder="例: 1-120, 135">
            <p class="mute small" style="margin:2px 0 0">このアプリを使う前に解いた問題は、最初から「理解」になります（まだ判定していない問題だけ。復習日は2週間に散らします）。</p>`}
          ${m.deck ? '' : m.count ? `<label>問題PDF（任意）</label><input class="inp" type="file" name="aipdf_${i}_q" accept="application/pdf">
            <label>解答PDF（任意）</label><input class="inp" type="file" name="aipdf_${i}_a" accept="application/pdf">`
          : `<label>参考書のPDF（任意・表示用）</label><input class="inp" type="file" name="aipdf_${i}_q" accept="application/pdf">`}
        </div>`;
      }).join('')}
      <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">${r.mats.length + (r.reads || []).length}件の教材を作成</button></div>
    </form></section>` : r && r.error ? `<div class="warn">${esc(r.error)}</div>` : '';
  const body = `
    <section class="card">
      <div class="panel-title" style="font-size:15px">① プロンプトをコピー</div>
      <p class="mute small" style="margin:4px 0 10px">ChatGPT・Claude・GeminiなどのAIアプリで使います。</p>
      <div class="row"><button class="btn primary" data-act="ai-copy">プロンプトをコピー</button>
        <button class="btn" data-act="ai-copy-deck">一問一答用をコピー</button></div>
      <p class="mute small" style="margin:8px 0 0">参考書・問題集のPDFは左、単語帳・用語集は右のプロンプトを使います。混ぜずに、別々にAIへ送ってください。</p>
      <details style="margin-top:10px"><summary class="mute small">プロンプトの中身を見る</summary>
        <textarea id="ai-prompt" class="ai-prompt" readonly>${esc(AI_PROMPT)}</textarea>
        <div class="mute small" style="margin:8px 0 4px">一問一答用</div>
        <textarea id="ai-prompt-deck" class="ai-prompt" readonly>${esc(AI_DECK_PROMPT)}</textarea></details>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">② AIに送る</div>
      <p class="mute small" style="margin:4px 0 0">AIアプリで、PDFや写真を添付して、コピーしたプロンプトを貼り付けて送信します。</p>
      <ul class="mute small" style="margin:6px 0 0;padding-left:1.2em"><li>参考書・問題集は、全ページでなくて大丈夫です。<b>目次</b>と、問題番号が分かるページ（例題一覧など）を送ります。</li><li>プリントは、1枚を1問と数えるので、全部の枚数を送ります。</li><li>参考書と問題集の目次を一緒に送ると、項目と問題番号の紐づけまで作られます。</li></ul><p class="mute small" style="margin:0"></p>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">③ AIの返答を貼り付け</div>
      <textarea id="ai-input" style="margin-top:8px;min-height:140px" placeholder="AIの返答をそのまま全部貼り付け">${esc(ui.ai.text)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn" data-act="ai-parse">読み取る</button></div>
      <p class="mute small" style="margin:8px 0 0">AIの読み取りは間違うことがあります。作成後に範囲マップや問題数を確認してください。</p>
    </section>
    ${preview}`;
  render({ title: 'AIでまとめて作る', back: '/new', body });
}

/* ---------- 一問一答 ----------
   カードは教材（m.deck = true）の m.cards = [{ q, a }] に入れる。カードi番目 = 問(i+1)で、
   判定・復習間隔・つまずきノート・今日の復習は、ふつうの問題と同じ仕組みをそのまま使う。
   テストは「1画面にまとめて並べ、答える前に色を付ける → 答えを見て色を付け直す」の2段階。
   最初の色（答える前の自信）と、答えを見たあとの色（合っていたか）の両方を問題ごとに残す。 */
const DK = {
  g: { name: '分かる' },
  y: { name: '曖昧' },
  r: { name: '分からない' },
};
const DK_CYCLE = ['', 'g', 'y', 'r'];
const DK_SIZES = [10, 15, 20];
// 一問一答のバー: 最後のテストで付けた色（分かる・曖昧・分からない）の数。まだテストしていないカードは「未テスト」
function deckBar(m) {
  const c = { g: 0, y: 0, r: 0, none: 0 };
  for (const n of allNums(m)) c[getQ(m, n).c2 || 'none']++;
  const w = (k) => (m.count ? (c[k] / m.count) * 100 : 0);
  return `<div class="bar"><i class="dkb-g" style="width:${w('g')}%"></i><i class="dkb-y" style="width:${w('y')}%"></i><i class="dkb-r" style="width:${w('r')}%"></i></div>
    <div class="legend small">${['g', 'y', 'r'].map((k) => `<span><i class="dk-dot c-${k}"></i>${DK[k].name} ${c[k]}</span>`).join('')}<span><i class="dot new"></i>未テスト ${c.none}</span></div>`;
}
const dkCard = (m, n) => (m.cards || [])[n - 1] || { q: '', a: '' };

/* ---- 読み上げ（英単語など）: ブラウザ内蔵の音声合成を使う。APIもネット接続も要らない ----
   m.tts = 'q'（問いが英語）| 'a'（答えが英語）| ''（読み上げない）、m.ttsRate = 速さ */
const SPEECH = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
// 語学モード（教材ごと）: 単語入力欄・読み上げを、その教材で出すか。教材の設定で切り替える。
// まだ選んでいなくても、読み上げを設定した教材はオンとして扱う
const matLang = (m) => !!m && (typeof m.lang === 'boolean' ? m.lang : !!m.tts);
// 語学の言語。読み上げの音声と、単語ストックのプロンプトに使う。教材ごとに m.langCode で持つ（なければ英語）
const LANGS = [
  { code: 'en-US', name: '英語', ex: 'resilient', sample: 'Moon Orbit is ready. Let us study English.', out: 'photosynthesis｜光合成\nrun out of｜〜を使い果たす\nresilient｜（形）回復力のある、立ち直りの早い', extra: '' },
  { code: 'zh-CN', name: '中国語', ex: '谢谢', sample: '你好，我们开始学习吧。', out: '谢谢｜xièxie、ありがとう\n图书馆｜túshūguǎn、図書館\n方便｜fāngbiàn、（形）便利な、都合がよい', extra: '- 意味の前に、ピンイン（声調記号つき）を書き、「、」で区切る。簡体字・繁体字は、書かれたままにする。' },
  { code: 'ko-KR', name: '韓国語', ex: '감사합니다', sample: '안녕하세요. 공부를 시작해요.', out: '감사합니다｜ありがとうございます\n도서관｜図書館\n편리하다｜（形）便利だ', extra: '' },
  { code: 'fr-FR', name: 'フランス語', ex: 'bonjour', sample: 'Bonjour, commençons à étudier.', out: 'bonjour｜こんにちは\nbibliothèque｜（女）図書館\ncommode｜（形）便利な', extra: '- 名詞には、性（男）（女）を先頭につける。' },
  { code: 'de-DE', name: 'ドイツ語', ex: 'Danke', sample: 'Hallo, wir fangen an zu lernen.', out: 'Danke｜ありがとう\nBibliothek｜（女）図書館\nbequem｜（形）快適な、便利な', extra: '- 名詞には、性（男）（女）（中）を先頭につける。' },
  { code: 'es-ES', name: 'スペイン語', ex: 'gracias', sample: 'Hola, empecemos a estudiar.', out: 'gracias｜ありがとう\nbiblioteca｜（女）図書館\ncómodo｜（形）快適な、便利な', extra: '' },
  { code: 'it-IT', name: 'イタリア語', ex: 'grazie', sample: 'Ciao, iniziamo a studiare.', out: 'grazie｜ありがとう\nbiblioteca｜（女）図書館\ncomodo｜（形）快適な、便利な', extra: '' },
  { code: 'ja-JP', name: '日本語', ex: '拙い', sample: 'こんにちは。勉強を始めましょう。', out: '拙い｜つたない、下手である\n慮る｜おもんぱかる、よく考える', extra: '- 意味の前に、読み（ひらがな）を書き、「、」で区切る。' },
];
const langOf = (m) => LANGS.find((l) => l.code === (m && m.langCode)) || LANGS[0];
// 読み上げる側: 語学モードの一問一答は、選ぶまでは「問い」を読む（'' を選んだときだけ読み上げない）
const ttsSide = (m) => (m.tts === undefined ? 'q' : m.tts);
const speechOn = (m, side) => SPEECH && matLang(m) && ttsSide(m) === side;
function speakStop() { if (SPEECH) { try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } } }
function speakText(m, text, queue) {
  if (!SPEECH || !String(text || '').trim()) return;
  const u = new SpeechSynthesisUtterance(String(text));
  const code = langOf(m).code;
  u.lang = code;
  u.rate = Number(m.ttsRate) || 1;
  const vs = speechSynthesis.getVoices();
  const v = vs.find((x) => x.lang.replace('_', '-').toLowerCase() === code.toLowerCase()) || vs.find((x) => x.lang.slice(0, 2).toLowerCase() === code.slice(0, 2));
  if (v) u.voice = v;
  if (!queue) speakStop();
  speechSynthesis.speak(u);
}
// 読み上げボタン（行を押すと色が変わるので、ボタンは別のタップ先にする）
const spkBtn = (m, n, side) => (speechOn(m, side) && String(dkCard(m, n)[side] || '').trim()
  ? `<button class="spk" type="button" data-act="speak" data-n="${n}" data-side="${side}" aria-label="読み上げる">▶︎</button>` : '');

let dk = null; // { mid, phase: 'setup'|'ask'|'ans'|'sum', ids, size, bi, order, c1, c2, res, judged, rounds }
ui.dk = { scope: 'next', size: 15, order: 'random' };

const CARD_PROMPT = `あなたは学習アプリ「Moon Orbit」の一問一答カード作成を手伝います。
添付した画像（単語帳・用語集・問題集・ノートのスクショなど）を読み取り、1問を1つのカードとして、次のJSONだけを出力してください。説明文は不要です。

{"cards":[{"q":"問い","a":"答え"}]}

## 守ること
- 画面に書かれているものだけを写す。答えが載っていない問題は、推測で埋めずに a を空文字 "" にする。
- 説明文・見出し・番号は出力しない。コードブロック（\`\`\`）で囲んでもよい。
- 読み取れない文字は、勝手に直さず「？」にする。
- 答えが複数あるときは、1つの a の中に「、」で並べる。
- 日本語の文章は、意味を変えずにそのまま写す。短くまとめたり言い換えたりしない。
- 文字列の中に半角のダブルクォート（"）は使わない。
- 数式は、$ で囲んだLaTeX形式で書く（例: $\\int_0^1 x^2\\,dx$、$\\frac{a}{b}$）。数式の中を普通の文字（∫ や x² など）にしない。JSONの文字列の中では、バックスラッシュ（\\）を2つ重ねて書く（例: "$\\\\frac{a}{b}$"）。

## 出力例
{"cards":[{"q":"photosynthesis","a":"光合成"},{"q":"抵当権の順位は何で決まるか","a":"登記の前後"},{"q":"鎌倉幕府を開いた人物","a":""}]}`;

function parseCards(text) {
  const rows = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    let line = raw.replace(/^[\s　]*(?:[・●○]|[-*](?=[\s　])|\d+[.)．）])[\s　]*/, '').trim();
    if (!line) continue;
    if (/^```/.test(line)) continue;
    const mm = line.match(/^(.*?)[｜|\t]\s*(.*)$/);
    rows.push({ q: clip(mm ? mm[1] : line, 300), a: clip(mm ? mm[2] : '', 300), noSep: !mm });
  }
  return rows.filter((r) => r.q);
}

function createDeck(name) {
  return { id: uid(), name, kind: DECK_KIND, count: 0, timer: false, rec: false, questions: {}, chapters: [], deck: true, cards: [] };
}
function addCards(m, rows) { pushCards(m, rows); save(); }
function pushCards(m, rows) {
  for (const r of rows) {
    m.cards.push({ q: r.q, a: r.a });
    const n = m.cards.length;
    m.questions[n] = { ...getQ(m, n), title: clip(r.q, 120) };
  }
  m.count = m.cards.length;
}

/* ---- カードの編集（教材のページの折りたたみ） ---- */
function deckEditor(m) {
  if (!m.cards.length) return '';
  return `<details class="card fold" data-fold="cards-edit"><summary>カードを編集（${m.cards.length}枚）</summary>
    <p class="mute small" style="margin:0 0 8px">直すとその場で保存されます。判定の記録が番号でひもづいているため、カードは削除せず、問いと答えの書き換えだけできます。</p>
    <div class="dk-prev">${m.cards.map((c, i) => `<div class="dk-prow"><span class="mute small">問${i + 1}</span>
      <input class="inp" data-ck="q" data-ci="${i}" data-m="${m.id}" value="${esc(c.q)}" aria-label="問${i + 1}の問い">
      <input class="inp" data-ck="a" data-ci="${i}" data-m="${m.id}" value="${esc(c.a)}" placeholder="答え" aria-label="問${i + 1}の答え"></div>`).join('')}</div></details>`;
}

/* ---- テストの準備 ---- */
function deckScope(m, scope) {
  const all = allNums(m);
  if (scope === 'due') return dueList([m.id]).map((x) => x.n);
  if (scope === 'next') return all.filter((n) => { const q = getQ(m, n); return q.status === 'new' || isDueQ(m, q); }); // まだ出ていない問題と、復習日が来た問題だけ（テストの外で残った短期ステップのカードは、1分後から）
  if (scope === 'new') return all.filter((n) => getQ(m, n).status === 'new');
  if (scope === 'weak') return all.filter((n) => getQ(m, n).status === 'weak');
  if (scope === 'ok') return all.filter((n) => getQ(m, n).status === 'ok');
  if (scope === 'auto') return all.filter((n) => getQ(m, n).status === 'auto');
  return all;
}
const shuffle = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };

function dkStart(m, ids, size, firstN = 0) {
  // 並び順: 'random' がデフォルト。'seq' はカード番号順（初めて通しで読むとき用）。
  // 判定・FSRS・卒業の決まりは順番に依存しないため、ここでは出る順番だけを変える。
  const orderMode = ui.dk.order === 'seq' ? 'seq' : 'random';
  dk = { mid: m.id, phase: 'ask', orderMode, ids: orderMode === 'seq' ? [...ids].sort((a, b) => a - b) : firstN ? [...shuffle(ids.slice(0, firstN)), ...shuffle(ids.slice(firstN))] : shuffle(ids), size, bi: 0, pos: 0, order: [], c1: {}, c2: {}, res: {}, judged: new Set(), pend: new Map(), back: new Map() };
  dkBatch();
}
function dkBatch() {
  const start = dk.pos; // この画面の先頭が dk.ids の何番目か（短期ステップのカードを戻すと、画面ごとの数がそろわないことがあるため、番号から計算しない）
  // 前の画面で、もう一度出すことになったカード（短期ステップ中）を、この画面の先頭に差し込む（dk.ids には同じカードが2回入ることがある）
  const ready = srsTake(dk.pend, dk.back).map((x) => x.n);
  if (ready.length) dk.ids.splice(start, 0, ...ready);
  dk.order = dk.orderMode === 'seq' ? dk.ids.slice(start, start + dk.size) : shuffle(dk.ids.slice(start, start + dk.size));
  dk.c1 = {}; dk.c2 = {}; dk.phase = 'ask';
  dk.t0 = Date.now(); // この画面の時間（1枚あたりの時間を測る）
}
// この画面のカードが、答え合わせの色のとおりに記録したら次の画面にもう一度出るか（dkCommit と同じ決まりで見積もる）
function dkWillReturn(m, n) {
  const c2 = dk.c2[n];
  if (!SRS || !SRS.isReady() || !c2) return false;
  if ((dk.back.get(`${m.id}:${n}`) || 0) >= SRS.SESSION_RETURN_MAX) return false;
  if (c2 !== 'g') return true; // 不正解（Again）は、かならず短期ステップに入る
  const q = getQ(m, n);
  if (q.status === 'auto') return false; // 卒業のまま（復習日なし）
  const early = q.status === 'ok' && q.due && q.due > today(); // 復習日の前の解き直し（記録は動かさない）
  if ((dk.judged.has(n) || early) && !SRS.inSteps(q)) return false;
  const p = SRS.preview(q, SRS.toRating({ correct: true, confidence: dk.c1[n] }), new Date());
  return !!p && (p.state === SRS.State.Learning || p.state === SRS.State.Relearning);
}
// この画面のあとに出るカードの数（まだ出していないカード ＋ もう一度出すカード）
function dkLeft() {
  const now = Date.now();
  const m = find(dk.mid);
  const again = dk.phase === 'ans' && m ? dk.order.filter((n) => dkWillReturn(m, n)).length : 0;
  return Math.max(0, dk.ids.length - (dk.pos + dk.order.length)) + [...dk.pend.values()].filter((x) => x.at <= now).length + again;
}

function deckSetup(m) {
  const u = ui.dk;
  const opts = [['next', '続き'], ['due', '今日の復習'], ['new', '未着手'], ['weak', '未理解'], ['ok', '理解'], ['auto', '自動化'], ['all', '全部']];
  const chip = ([k, label]) => `<button class="chip ${u.scope === k ? 'on' : ''}" data-act="dk-scope" data-v="${k}">${label} ${deckScope(m, k).length}</button>`;
  const n = deckScope(m, u.scope).length;
  const c = counts(m, allNums(m));
  const body = `
    ${m.count ? `<section class="card">${m.deck ? deckBar(m) : `${bar(c, m.count)}${legend(c)}`}</section>` : ''}
    <section class="card">
      <div class="panel-title" style="font-size:15px">範囲</div>
      <div class="chips" style="margin-top:8px">${opts.map(chip).join('')}</div>
      <div class="panel-title" style="font-size:15px;margin-top:14px">並び順</div>
      <div class="chips" style="margin-top:8px">${[['random', 'ランダム'], ['seq', '順番']].map(([k, label]) => `<button class="chip ${(u.order || 'random') === k ? 'on' : ''}" data-act="dk-order" data-v="${k}">${label}</button>`).join('')}</div>
      <div class="panel-title" style="font-size:15px;margin-top:14px">1画面の数</div>
      <div class="chips" style="margin-top:8px">${DK_SIZES.map((s) => `<button class="chip ${u.size === s ? 'on' : ''}" data-act="dk-size" data-v="${s}">${s}問</button>`).join('')}</div>
      <p class="mute small" style="margin:10px 0 0">${u.scope === 'next' ? '「続き」は、まだ出ていない問題と、復習日が来た問題だけです。間違えたカードは、次の画面にもう一度出ます（初めてのカードは「曖昧」「分からない」で合っていたときも）。そのあとは、復習日まで出ません。' : u.scope === 'all' ? '「全部」は、解いたことのある問題もすべて出します。' : u.scope === 'ok' ? '「理解」は、いま理解になっているカードです。復習日の前にやり直しても、連続回数は進みません（間違えたときだけ未理解に戻ります）。' : u.scope === 'auto' ? '「自動化」は、卒業したカードです。もう一度できても卒業のままで、間違えたときだけ未理解に戻ります。' : ''}長い文章の問いは10問がおすすめです。${(u.order || 'random') === 'seq' ? '「順番」はカード番号順です。初めて通しで読むときに使います。間違えたカードが次の画面に戻るときだけ、そのカードが先頭に出ます。' : ''}${n ? `${n}問を${Math.ceil(n / u.size)}画面に分けます。` : ''}</p>
      <div class="row" style="margin-top:12px"><button class="btn primary" data-act="dk-go" ${n ? '' : 'disabled'}>${n ? `${n}問でテストを始める` : u.scope === 'next' ? '今日の分はおしまいです' : '対象のカードがありません'}</button></div>
    </section>
    <section class="card"><div class="panel-title" style="font-size:15px">進め方</div>
      <ol class="small mute" style="margin:6px 0 0;padding-left:18px">
        <li>問いだけが並ぶ。答えを頭の中で言ってから、右のボタンで色を付ける（押すたびに 分かる → 曖昧 → 分からない → 未）</li>
        <li>全部付けたら「答えを見る」。答えが出るので、合っていたかで色を付け直す</li>
        <li>最後に色ごとに振り返る。最初に「分かる」にしたのに外れたものは「過信」として別に出る</li>
        <li>復習日が来てから「分かる」を3回連続で付けたカードは卒業。もう復習に出ません（「自動化」や「全部」を選ぶと、また出せます）。復習日の前にやり直して「分かる」を付けても、連続回数は進みません。短期記憶のまま卒業しないための決まりです（間違えたときは、いつでも未理解に戻ります）</li>
      </ol></section>`;
  render({ title: m.name, back: `/m/${m.id}`, body });
}

/* ---- テスト画面（答える前 / 答えを見たあと） ---- */
const dkBtn = (c) => `<span class="dk-c ${c ? 'c-' + c : ''}" aria-hidden="true"></span>`;
const dkRowAttr = (n, c) => `class="dk-row" data-act="dk-cycle" data-n="${n}" role="button" tabindex="0" aria-label="${c ? DK[c].name : '未'}"`;
// 「答えを見る」ボタンの状態（あと何問か・次に進む名前）
function dkNextInfo() {
  const asking = dk.phase === 'ask';
  const cs = asking ? dk.c1 : dk.c2;
  const left = dk.order.filter((n) => !cs[n]).length;
  const more = dkLeft();
  const last = !more;
  if (!asking) dk.last = last; // ボタンに出した内容（結果を見る／次へ）のとおりに進めるため、描いたときの判断を控える
  const next = asking ? '答えを見る' : (last ? '結果を見る' : `次の${Math.min(dk.size, more)}問へ`);
  return { left, label: left ? `あと${left}問に色を付ける` : next };
}
const dkLegend = () => `<div class="dk-legend small">${['g', 'y', 'r'].map((c) => `<span><i class="dk-dot c-${c}"></i>${DK[c].name}</span>`).join('')}</div>`;
function deckRun(m) {
  const asking = dk.phase === 'ask';
  const cs = asking ? dk.c1 : dk.c2;
  const info = dkNextInfo();
  const total = dk.bi + 1 + Math.ceil(Math.max(0, dk.ids.length - (dk.pos + dk.order.length)) / dk.size); // 戻すカードがなければ、これまでどおり ceil(全体 / 1画面の数)
  const rows = dk.order.map((n) => {
    const c = dkCard(m, n);
    return asking
      ? `<div ${dkRowAttr(n, cs[n])}>${spkBtn(m, n, 'q')}<div class="dk-q">${mathHtml(c.q)}</div>${dkBtn(cs[n])}</div>`
      : `<div ${dkRowAttr(n, cs[n])}>${spkBtn(m, n, 'a') || spkBtn(m, n, 'q')}<i class="dk-dot c-${dk.c1[n]}" title="答える前: ${DK[dk.c1[n]].name}"></i>
          <div class="dk-q"><div class="dk-a">${c.a ? mathHtml(c.a) : '<span class="mute">（答えが空です）</span>'}</div><div class="dk-sub">${mathHtml(c.q)}</div></div>${dkBtn(cs[n])}</div>`;
  }).join('');
  const speakAll = speechOn(m, 'q') || (speechOn(m, 'a') && !asking)
    ? `<div class="row" style="justify-content:center"><button class="chip" data-act="dk-speak-all">▶︎ 全部読み上げる</button></div>` : '';
  const body = `
    <div class="progress"><i style="width:${(dk.bi / total) * 100}%"></i></div>
    <div class="mute small" style="text-align:center">${asking ? '答える前に、自信で色を付ける' : '答えを見て、合っていたかで色を付け直す'}（${dk.bi + 1}/${total}）</div>
    ${dkLegend()}
    ${speakAll}
    <section class="card dk-list">${rows}</section>
    <div class="dk-foot"><button class="btn primary block" data-act="dk-next" ${info.left ? 'disabled' : ''}>${info.label}</button></div>`;
  render({ title: asking ? '答える前に' : '答え合わせ', body, actions: '<button class="icon-btn" data-act="dk-exit" aria-label="終了">×</button>' });
}

// 1画面ぶんの判定を、ふつうの判定（未理解／理解）として記録する
function dkCommit(m) {
  // 1枚にかかった時間 = この画面の時間 ÷ 枚数（直近30回。1分をこえた時は、数えるときに外す）
  if (dk.t0 && dk.order.length) m.spc = [...(m.spc || []), Math.round(((Date.now() - dk.t0) / 1000 / dk.order.length) * 10) / 10].slice(-30);
  for (const n of dk.order) {
    const c1 = dk.c1[n], c2 = dk.c2[n];
    const pass = c2 === 'g';
    // FSRS の評価: 答える前の自信（c1）× 答えを見て合っていたか（c2 が「分かる」なら正解。自己採点）。
    // 一問一答のテストは1問ずつの回答時間を測らないので、Easy は使わない
    const rating = SRS ? SRS.toRating({ correct: pass, confidence: c1 }) : undefined;
    if (!dk.judged.has(n)) { judge(m, n, pass ? 'ok' : 'weak', undefined, { rating, fast: c1 === 'g' && pass }); dk.judged.add(n); }
    else if (!pass) judge(m, n, 'weak', undefined, { rating, fast: false }); // 同じテストの中の再テストでは、できても連続回数は進めない。できなければ落とす
    else srsStep(m, n, rating); // できたとき: 連続回数は進めないが、短期ステップの途中なら FSRS だけ次へ進める
    srsHold(dk.pend, dk.back, m, n, true); // 短期ステップ中なら、次の画面に戻す
    const q = getQ(m, n);
    setQ(m, n, { c1, c2, over: (q.over || 0) + (c1 === 'g' && !pass ? 1 : 0) });
    dk.res[n] = { c1, c2 };
  }
}

// 未理解／理解／自動化は変えずに、短期ステップ中のカードの FSRS の状態だけを進める
function srsStep(m, n, rating) {
  const q = getQ(m, n);
  if (!SRS || !SRS.inSteps(q)) return; // 1日以上先のカードを同じ日に解き直しても、復習日は動かさない
  const sr = srsReview(q, rating);
  if (sr) setQ(m, n, { fsrs: sr.fsrs, due: m.deck && q.status === 'auto' ? null : sr.due });
}

/* ---- 結果（色ごと） ---- */
function dkSum(m) {
  const ns = [...new Set(dk.ids)]; // 短期ステップで戻したカードは、1問として数える
  const by = (c) => ns.filter((n) => dk.res[n] && dk.res[n].c2 === c);
  const over = ns.filter((n) => dk.res[n] && dk.res[n].c1 === 'g' && dk.res[n].c2 !== 'g');
  const row = (n, tag) => { const c = dkCard(m, n); return `<div class="dk-srow" data-act="dk-peek">
      <div class="dk-q">${mathHtml(c.q)}</div><div class="dk-a dk-hide">${c.a ? mathHtml(c.a) : '<span class="mute">（答えが空です）</span>'}</div>${tag || ''}</div>`; };
  const sec = (c) => { const l = by(c); return l.length ? `<section class="card"><div class="dk-sh"><span><i class="dk-dot c-${c}"></i><b>${DK[c].name}</b> ${l.length}問</span>
      ${c === 'g' ? '' : `<button class="btn sm" data-act="dk-retest" data-c="${c}">この色だけテスト</button>`}</div>${l.map((n) => row(n)).join('')}</section>` : ''; };
  const hide = ui.dk.hide !== false;
  const body = `
    <section class="card empty" style="padding-bottom:14px"><h2>${ns.length}問おつかれさま</h2>
      <div class="chips" style="justify-content:center">${['g', 'y', 'r'].map((c) => `<span class="chip"><i class="dk-dot c-${c}"></i>${DK[c].name} ${by(c).length}</span>`).join('')}</div>
      <p class="mute small" style="margin:10px 0 0">「分かる」は理解、「曖昧」と「分からない」は未理解として記録しました。</p></section>
    ${over.length ? `<section class="card dk-over"><div class="dk-sh"><span><b>過信</b> ${over.length}問</span>
      <button class="btn sm" data-act="dk-retest" data-c="over">過信だけテスト</button></div>
      <p class="mute small" style="margin:0 0 6px">答える前は「分かる」にしたのに、答えを見たら合っていなかった問題。「分かる気がする」が一番あてにならないところです。</p>
      ${over.map((n) => row(n, `<span class="mute small">「${DK[dk.res[n].c2].name}」に</span>`)).join('')}</section>` : ''}
    <div class="row"><button class="chip ${hide ? 'on' : ''}" data-act="dk-hide">答えを隠して見る</button>
      <span class="mute small">${hide ? '行をタップすると答えが出ます' : '答えを全部出しています'}</span></div>
    <div class="dk-sum ${hide ? 'hide-a' : ''}">${sec('r')}${sec('y')}${sec('g')}</div>
    <div class="row grow"><button class="btn" data-act="dk-again">全部もう一度</button><a class="btn primary" href="#/m/${m.id}" data-act="dk-exit">おわる</a></div>`;
  render({ title: 'テストの結果', body, actions: '<button class="icon-btn" data-act="dk-exit" aria-label="終了">×</button>' });
}

function deckView(mid) {
  const m = find(mid);
  if (!m || !m.deck) return go('/');
  if (!dk || dk.mid !== mid) dk = null;
  if (!dk) return deckSetup(m);
  if (dk.phase === 'sum') return dkSum(m);
  deckRun(m);
}

/* ---------- 見出しだけ追加 ----------
   例題一覧や目次の写真をAIに送り、問題番号ごとの見出しだけを返してもらって、今の教材に足す。
   問題数・範囲マップ・判定の記録には触らない。章ごとに何回に分けて足してもよい。 */
ui.tt = { mid: null, text: '', rows: null, out: 0 };
const titlesPrompt = (m) => `あなたは学習アプリ「Moon Orbit」の、問題の見出しづくりを手伝います。
添付した画像・PDF（例題一覧・目次・問題のページなど）を読み、問題番号ごとの見出しを、次の形のJSONだけで出力してください。説明文は不要です。

{"questions":[{"n":1,"title":"二項展開式"},{"n":2,"title":"二項展開式とその係数"}]}

## 教材
- 名前: ${m.name}
- 問題数: ${m.count}問（番号は 1〜${m.count}）

## 守ること
- n は、本に書かれている問題番号をそのまま使う。
- title は、本に書かれている見出しを写す（20字以内）。見出しが書かれていなければ、問題の内容が分かる短い言葉にする。
- 見出しの中の「(1)」「(2)」はそのまま残す。「基本」「重要」などのラベルや難易度は入れない。
- 画像に写っている問題は、1問も省略しない。写っていない問題は書かない（推測で埋めない）。
- 1〜${m.count} の範囲にない番号は書かない。
- JSON以外の文字（説明・見出し）は出力しない。コードブロック（\`\`\`）で囲んでもよい。
- 文字列の中に半角のダブルクォート（"）は使わない。`;
// AIの返事を [{ n, title }] にする。JSON を優先し、「63｜確率変数の期待値」「例題63 確率変数の期待値」の行でも読める
function parseTitles(text, count) {
  const t = String(text || '');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fence ? fence[1] : t).trim();
  let data = null;
  if (body.startsWith('[')) { try { data = JSON.parse(body.slice(0, body.lastIndexOf(']') + 1)); } catch (e) { data = null; } }
  if (!data) data = extractJson(t);
  let list = Array.isArray(data) ? data : data && (data.questions || data.titles || data.items);
  if (Array.isArray(list)) {
    list = list.map((x) => ({ n: parseInt(x && (x.n ?? x.no ?? x.number), 10), title: clip(x && (x.title ?? x.t ?? x.name), 60) }));
  } else {
    list = [];
    for (const line of t.split(/\r?\n/)) {
      const mm = line.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).match(/^\s*(?:問題|問|例題|No\.?)?\s*(\d{1,4})\s*[｜|:：.．、)）\]\s]\s*(.+?)\s*$/);
      if (mm) list.push({ n: +mm[1], title: clip(mm[2], 60) });
    }
  }
  const by = new Map(); let out = 0;
  for (const r of list) {
    if (!r.title) continue;
    if (!(r.n >= 1 && r.n <= count)) { out++; continue; }
    by.set(r.n, r.title);
  }
  return { rows: [...by.entries()].sort((a, b) => a[0] - b[0]).map(([n, title]) => ({ n, title })), out };
}
function titlesView(m) {
  const u = ui.tt;
  if (u.mid !== m.id) { ui.tt = { mid: m.id, text: '', rows: null, out: 0 }; return titlesView(m); }
  const have = allNums(m).filter((n) => (getQ(m, n).title || '').trim()).length;
  const rows = u.rows;
  const preview = rows ? (rows.length ? `<section class="card"><form data-form="titles-apply" data-m="${m.id}">
      <div class="panel-title" style="font-size:15px">③ 確認して入れる</div>
      <p class="mute small" style="margin:4px 0 8px">${rows.length}問（問${dispNum(m, rows[0].n)}〜${dispNum(m, rows[rows.length - 1].n)}）。読み取り間違いはここで直せます。いらない行は「外す」にチェックしてください。${u.out ? `<br>問題数（${m.count}問）の範囲にない番号が${u.out}件あったので、外しました。` : ''}</p>
      <div class="dk-prev">${rows.map((r) => { const old = (getQ(m, r.n).title || '').trim(); return `<div class="dk-prow">
        <div class="small"><b>問${dispNum(m, r.n)}</b>${old && old !== r.title ? ` <span class="mute">今: ${esc(old)}</span>` : ''}</div>
        <input class="inp" name="t_${r.n}" value="${esc(r.title)}" maxlength="60" aria-label="問${dispNum(m, r.n)}の見出し">
        <label class="check dk-skip"><input type="checkbox" name="x_${r.n}" value="1"> 外す</label></div>`; }).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">見出しを入れる</button></div>
    </form></section>` : '<div class="warn">読み取れませんでした。AIが出したJSONを、そのまま貼り付けてください（「63｜確率変数の期待値」の行でも読めます）。</div>') : '';
  const body = `
    <p class="mute small" style="margin:0 0 10px">${esc(m.name)}（${m.count}問）の、問題ごとの見出しだけを入れます。問題数・範囲マップ・判定の記録はそのままです。いま見出しがあるのは ${have}/${m.count}問。</p>
    <section class="card">
      <div class="panel-title" style="font-size:15px">① プロンプトをコピーしてAIに送る</div>
      <p class="mute small" style="margin:4px 0 10px">例題一覧・目次の写真やPDFと一緒に、ChatGPT・Claude・GeminiなどのAIアプリに送ります。問題が多いときは、章ごとに何回かに分けて送ってください（入れた見出しは、毎回足されていきます）。</p>
      <div class="row"><button class="btn primary" data-act="tt-copy">プロンプトをコピー</button></div>
      <details style="margin-top:10px"><summary class="mute small">プロンプトの中身を見る</summary>
        <textarea id="tt-prompt" class="ai-prompt" readonly>${esc(titlesPrompt(m))}</textarea></details>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">② AIの返答（JSON）を貼り付け</div>
      <textarea id="tt-input" style="margin-top:8px;min-height:140px" placeholder='{"questions":[{"n":1,"title":"見出し"}]}'>${esc(u.text)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn" data-act="tt-parse">読み取る</button></div>
    </section>
    ${preview}`;
  render({ title: '見出しを入れる', back: `/m/${m.id}`, body });
}

/* ---------- 単語ストック ----------
   勉強中に出会った単語を1つずつ入れておき、まとめてAIに送って「単語｜意味」にし、一問一答に入れる。
   単語は state.words（[{ id, w }]）に持つ。バックアップにもそのまま入る。 */
const words = () => (state.words = Array.isArray(state.words) ? state.words : []);
// 単語ストックは言語ごとに分ける（lang のない昔の単語は英語として扱う）
const wordsIn = (code) => words().filter((x) => (x.lang || 'en-US') === code);
const wordCount = (m) => wordsIn(langOf(m).code).length;
// 追加先の初期値: 同じ言語の、いちばん最後に作った一問一答（なければ新規）
// 追加先に選べる教材: 単語モードは同じ言語の一問一答だけ（言語が混ざらないように）、スクショ・用語集モードはすべての一問一答
const wdMode = () => ui.wd.mode || (wordsIn(wordLang().code).length ? 'words' : 'shot');
const wdDecks = () => state.materials.filter((m) => m.deck && (wdMode() === 'shot' || langOf(m).code === wordLang().code));
// 追加先の初期値: 教材ページから来たときはその教材、なければ最後に作った教材（なければ新規）
const defaultDest = () => { const ds = wdDecks(); const t = ui.wd.to && ds.find((m) => m.id === ui.wd.to); return t ? t.id : ds.length ? ds[ds.length - 1].id : ''; };
ui.wd = { text: '', rows: null };
const wordLang = () => LANGS.find((l) => l.code === state.wordLang) || LANGS.find((l) => l.code === (state.materials.find(matLang) || {}).langCode) || LANGS[0];
// プロンプトの出力例（JSON）。LANGS の out（単語｜意味の行）から作る
const wordExample = (L) => JSON.stringify({ cards: L.out.split('\n').map((l) => { const [q, a] = l.split('｜'); return { q, a }; }) });
const wordPromptFull = () => {
  const L = wordLang();
  return `あなたは語学学習アプリ「Moon Orbit」の単語帳づくりを手伝います。
下の「単語」の${L.name}の単語・表現それぞれに日本語の意味を付けて、次のJSONだけを出力してください。説明文は不要です。

{"cards":[{"q":"単語","a":"日本語の意味"}]}

## 守ること
- 「単語」に書かれたものだけを、書かれた順に cards に入れる。勝手に増やしたり、減らしたりしない。
- q は、単語をそのまま書く。a は、よく使われる意味を1〜3個、「、」で並べる。品詞が分かりにくいときだけ（動）（名）（形）のように先頭につける。
${L.extra ? L.extra.replace('意味の前に', 'a の先頭に') + '\n' : ''}- つづりが間違っていそうなときは、q はそのままにして、a の先頭に「？」をつける。
- 意味が分からないものは、推測せず a を空文字 "" にする。
- JSON以外の文字（説明・見出し・番号）は出力しない。コードブロック（\`\`\`）で囲んでもよい。
- 文字列の中に半角のダブルクォート（"）は使わない。

## 出力例
${wordExample(L)}

## 単語
${wordsIn(L.code).map((x) => x.w).join('\n')}`;
};
// AIの返事を、カードの行（{ q, a }）にする。JSON（{"cards":[...]}）を優先し、「単語｜意味」の行でも読める
function parseWordReply(text) {
  const t = String(text || '');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fence ? fence[1] : t).trim();
  let data = null;
  if (body.startsWith('[')) { try { data = JSON.parse(body.slice(0, body.lastIndexOf(']') + 1)); } catch (e) { data = null; } } // {} を持たない配列だけの返事
  if (!data) data = extractJson(t);
  const arr = Array.isArray(data) ? data : data && (data.cards || data.words || data.items);
  if (Array.isArray(arr)) {
    return arr.map((x) => (typeof x === 'string' ? { q: clip(x, 300), a: '' } : { q: clip(x && (x.q ?? x.word ?? x.w), 300), a: clip(x && (x.a ?? x.meaning ?? x.m), 300) })).filter((r) => r.q);
  }
  return parseCards(t);
}

function wordListHtml() {
  const w = wordsIn(wordLang().code);
  return w.length ? w.map((x) => `<span class="chip">${esc(x.w)}<button class="x" type="button" data-act="word-del" data-id="${x.id}" aria-label="${esc(x.w)}を外す">×</button></span>`).join('')
    : '<span class="mute small">まだ入っていません</span>';
}
// 演習・参考書・過去問の画面に置く、単語ストックへの入口（その場で1つずつ入れる）
const wordQuick = (m) => !matLang(m) ? '' : `<section class="card wq-card"><div class="mute small">単語ストック <span class="wq-n" data-code="${langOf(m).code}">${wordCount(m) ? `${wordCount(m)}語 ・ ` : ''}</span><a href="#/words/${langOf(m).code}">開く</a></div>
  <form data-form="word-add" data-code="${langOf(m).code}" class="row" style="flex-wrap:nowrap;margin-top:6px">
    <input class="inp" name="w" placeholder="分からない単語を入れて追加" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" style="flex:1;min-width:0">
    <button class="btn sm primary" type="submit">追加</button></form></section>`;
function wordsView() {
  const u = ui.wd, rows = u.rows, mode = wdMode(), isWords = mode === 'words';
  const decks = wdDecks();
  const preview = rows ? (rows.length ? `<section class="card"><form data-form="words-create">
      <div class="panel-title" style="font-size:15px">${isWords ? '④' : '③'} 追加先を選んで追加</div>
      <p class="mute small" style="margin:4px 0 8px">${rows.length}枚。読み取り間違いはここで直せます。いらない行は「外す」にチェックしてください。追加先にすでにあるものは、最初から「外す」になっています。</p>
      <label>追加先</label>
      <select name="dest" data-wdest>${decks.map((m) => `<option value="${m.id}" ${u.dest === m.id ? 'selected' : ''}>${esc(m.name)}（${m.count}枚）</option>`).join('')}<option value="" ${u.dest === '' || !decks.length ? 'selected' : ''}>＋ 新しい一問一答の教材を作る</option></select>
      <div data-wnew ${decks.length && u.dest !== '' ? 'hidden' : ''}><label>新しい教材の名前</label><input class="inp" name="newname" value="${esc(u.newname || (isWords ? wordLang().name + 'の単語' : '一問一答'))}"></div>
      <div class="dk-prev" style="margin-top:8px">${rows.map((r, i) => `<div class="dk-prow">
        <input class="inp" name="cq_${i}" value="${esc(r.q)}" aria-label="問い ${i + 1}">
        <input class="inp" name="ca_${i}" value="${esc(r.a)}" placeholder="答え（空でも追加できます）" aria-label="答え ${i + 1}">
        <label class="check dk-skip"><input type="checkbox" name="cx_${i}" value="1" ${r.dup ? 'checked' : ''}> 外す${r.dup ? '（追加先にあります）' : ''}</label></div>`).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">追加する</button></div>
    </form></section>` : '<div class="warn">読み取れませんでした。AIが出したJSONを、そのまま貼り付けてください（「問い｜答え」の行でも読めます）。</div>') : '';
  let n = 0;
  const step = (t) => `${'①②③④'[n++]} ${t}`;
  const body = `
    <div class="chips"><button class="chip ${isWords ? 'on' : ''}" data-act="wd-mode" data-v="words">拾った単語に意味をつける</button>
      <button class="chip ${isWords ? '' : 'on'}" data-act="wd-mode" data-v="shot">スクショ・用語集から作る</button></div>
    ${isWords ? `<section class="card">
      <div class="panel-title" style="font-size:15px">${step('単語を入れる')}</div>
      <p class="mute small" style="margin:4px 0 8px">勉強していて出会った単語を、1つずつ入れて「追加」。入れるたびに空欄に戻ります。意味はAIがつけます。</p>
      <label style="margin-top:0">言語</label>
      <select data-wlang>${LANGS.map((l) => `<option value="${l.code}" ${wordLang().code === l.code ? 'selected' : ''}>${l.name}</option>`).join('')}</select>
      <form data-form="word-add" class="row" style="flex-wrap:nowrap">
        <input class="inp" id="word-in" name="w" placeholder="例: ${esc(wordLang().ex)}" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" style="flex:1;min-width:0">
        <button class="btn primary" type="submit">追加</button></form>
      <div class="chips" id="word-list" style="margin-top:10px">${wordListHtml()}</div>
      <p class="mute small" style="margin:8px 0 0" id="word-count">${wordsIn(wordLang().code).length ? `${wordsIn(wordLang().code).length}語` : ''}</p>
    </section>` : ''}
    <section class="card">
      <div class="panel-title" style="font-size:15px">${step('プロンプトをコピーしてAIに送る')}</div>
      <p class="mute small" style="margin:4px 0 10px">${isWords ? '入れた単語がプロンプトの中に入ります。' : '単語帳・用語集・問題集のスクショ（文字を選べるPDFなら文字そのまま）を、一緒に送ります。1回に20〜40問くらいが読み取りやすいです。'}ChatGPT・Claude・GeminiなどのAIアプリに貼り付けて送ってください。返事はJSONで返ってきます。</p>
      <div class="row"><button class="btn primary" id="word-copy-btn" data-act="word-copy" ${isWords && !wordsIn(wordLang().code).length ? 'disabled' : ''}>プロンプトをコピー</button></div>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">${step('AIの返答（JSON）を貼り付け')}</div>
      <p class="mute small" style="margin:4px 0 0">AIが出したJSONを、そのまま貼り付けます。読み取って、次の画面で確認してから追加します。</p>
      <textarea id="word-input" style="margin-top:8px;min-height:140px" placeholder='{"cards":[{"q":"問い","a":"答え"}]}'>${esc(u.text)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn" data-act="word-parse">読み取る</button></div>
      <p class="mute small" style="margin:8px 0 0">AIの読み取りは間違うことがあります。追加する前に確認してください。</p>
    </section>
    ${preview}`;
  render({ title: 'カードを追加', back: u.to ? `/m/${u.to}` : '/mats', body });
}
// 追加先にすでにある単語は、最初から「外す」にしておく
function markWordDups() {
  const m = find(ui.wd.dest);
  const have = new Set(m && m.deck ? m.cards.map((c) => normName(c.q)) : []);
  (ui.wd.rows || []).forEach((r) => { r.dup = have.has(normName(r.q)); });
}
function addWords(text, code) {
  const have = new Set(wordsIn(code).map((x) => normName(x.w)));
  let n = 0;
  for (const raw of String(text || '').split(/[\r\n、,;；]+/)) {
    const w = clip(raw, 80);
    if (!w || have.has(normName(w))) continue;
    have.add(normName(w)); words().push({ id: uid(), w, lang: code }); n++;
  }
  if (n) save();
  return n;
}

/* ---------- 過去問の本番モード ----------
   試験全体の制限時間でカウントダウンし、途中で止めない。
   問題（＝ページ）を開いている間の時間をその問題に足していく（戻って見直した分も足す）。
   終わったら、問題ごとの時間と並べて判定する。 */
let exam = null; // { mid, phase: 'run'|'review', limit, start, cur, curStart, times, picks, timeUp }
function examFlush() {
  if (!exam || exam.phase !== 'run' || !exam.curStart) return;
  const now = Math.min(Date.now(), exam.start + exam.limit * 1000);
  exam.times[exam.cur] = (exam.times[exam.cur] || 0) + Math.max(0, now - exam.curStart) / 1000;
  exam.curStart = now;
}
const examLeft = () => exam.limit - (Date.now() - exam.start) / 1000;
function examView(mid) {
  const m = find(mid);
  if (!m || !m.count) return go('/');
  if (!examOn(m) && !(exam && exam.mid === mid)) return go(`/m/${m.id}`); // 本番モードをオフにした教材は開かない
  if (exam && exam.mid === mid && exam.phase === 'review') return examReview(m);
  if (exam && exam.mid === mid && exam.phase === 'run') return examRun(m);
  const done = Object.values(m.questions).filter((q) => q.tl).length;
  render({
    title: '本番モード', back: `/m/${m.id}`,
    body: `<section class="card"><form data-form="exam-start" data-m="${m.id}">
      <div class="panel-title" style="font-size:15px">${esc(m.name)}</div>
      <p class="mute small" style="margin:4px 0 0">試験全体の制限時間でカウントダウンします。本番と同じで、途中で止められません。問題を開いている間の時間が、その問題の時間として記録されます。</p>
      <label>制限時間（分）</label><input class="inp" name="min" type="number" min="1" max="600" value="${m.examMin || ''}" placeholder="例: 80" required>
      ${m.audio ? `<label class="check"><input type="checkbox" name="play" value="on" checked> スタートと同時に音声を流す</label>
      <p class="mute small" style="margin-top:2px">音声は問題を切り替えても止まらずに流れ続けます。下のプレーヤーで音量を確かめてからスタートしてください。</p>` : ''}
      <p class="mute small" style="margin-top:4px">全${m.count}問${done ? `・時間の記録がある問題 ${done}問` : ''}。終わったら、問題ごとに使った時間を見ながら判定します。</p>
      <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">スタート</button></div>
    </form></section>`,
  });
}
function examStart(m, min, play) {
  m.examMin = min; save();
  if (play && m.audio) { au.el.currentTime = 0; playAudio(); } // ボタンを押した流れで再生する（iPhoneの自動再生の制限のため）
  const now = Date.now();
  exam = { mid: m.id, phase: 'run', limit: min * 60, start: now, cur: 1, curStart: now, times: {}, picks: {}, timeUp: false };
  route();
}
function examGo(n) {
  if (!exam || exam.phase !== 'run') return;
  examFlush();
  exam.cur = n; exam.curStart = Date.now();
  window.scrollTo(0, 0);
  route();
}
function examFinish(timeUp) {
  if (!exam || exam.phase !== 'run') return;
  examFlush();
  if (au.el) au.el.pause();
  exam.phase = 'review'; exam.timeUp = !!timeUp; exam.used = Math.min(exam.limit, (Date.now() - exam.start) / 1000);
  if (timeUp) toast('時間切れ！おつかれさま');
  if (location.hash === `#/exam/${exam.mid}`) route(); else go(`/exam/${exam.mid}`);
}
function examRun(m) {
  const n = exam.cur;
  const q = getQ(m, n);
  const hasQ = !!(m.pdf && m.pdf.q);
  const nav = allNums(m).map((k) => `<button class="cell ${k === n ? 'sel' : ''} ${exam.times[k] ? 's-ok' : 's-new'}" data-act="exam-go" data-n="${k}">${dispNum(m, k)}</button>`).join('');
  render({
    title: '本番モード',
    actions: '<button class="icon-btn" data-act="exam-quit" aria-label="中断">×</button>',
    body: `<div class="timer exam-clock" id="exam-clock"><span class="tm-main"></span><span class="tm-sub"></span><i class="tm-bar"><b></b></i></div>
      <section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">
        <div><div class="mute small">${esc(m.name)}</div><div class="panel-title" style="margin:0">問${dispNum(m, n)} ${q.title ? esc(q.title) : ''}</div></div>
        <span class="mute small" id="exam-q"></span></div></section>
      ${hasQ ? viewerHtml('q', '問題PDF', true, m) : '<section class="card q-card"><div class="q-num">問' + dispNum(m, n) + '</div><div class="mute small">紙やKindleで解いてください</div></section>'}
      ${m.rec ? `<section class="card" id="rec-card">${recCardInner(m, n)}</section>` : ''}
      <div class="row grow"><button class="btn" data-act="exam-go" data-n="${n - 1}" ${n > 1 ? '' : 'disabled'}>‹ 前の問題</button><button class="btn" data-act="exam-go" data-n="${n + 1}" ${n < m.count ? '' : 'disabled'}>次の問題 ›</button></div>
      <details class="card fold"><summary class="mute small">問題を選ぶ（色付き＝開いた問題）</summary><div class="grid" style="margin-top:8px">${nav}</div></details>
      <button class="btn primary block" data-act="exam-end">解き終わった（振り返りへ）</button>`,
  });
  if (hasQ) mountViewer('q', $app.querySelector('[data-v="q"]'), m, q.page || 1);
  drawExam();
}
function drawExam() {
  if (!exam || exam.phase !== 'run') return;
  const left = examLeft();
  if (left <= 0) return examFinish(true);
  const el = document.getElementById('exam-clock');
  if (!el) return;
  const r = left / exam.limit;
  el.className = 'timer exam-clock has-goal ' + (r <= 0.1 ? 'over' : r <= 0.25 ? 'near' : 'run');
  el.querySelector('.tm-main').textContent = fmtSec(left);
  el.querySelector('.tm-sub').textContent = `残り ／ ${exam.limit / 60}分`;
  el.querySelector('.tm-bar b').style.width = `${(1 - r) * 100}%`;
  const qEl = document.getElementById('exam-q');
  if (qEl) {
    const m = find(exam.mid);
    const cur = (exam.times[exam.cur] || 0) + (Date.now() - exam.curStart) / 1000;
    const g = m && goalOf(getQ(m, exam.cur));
    qEl.textContent = theme.timerHide === 'on' ? (g && cur > g ? '目安超え' : '') : `この問題 ${fmtSec(cur)}${g ? ` ／ 目安 ${fmtSec(g)}` : ''}`;
  }
}
setInterval(drawExam, 1000);
function examReview(m) {
  const hide = theme.timerHide === 'on';
  const nums = allNums(m);
  const max = Math.max(1, ...nums.map((n) => exam.times[n] || 0));
  const since = new Date(exam.start).toISOString();
  const rows = nums.map((n) => {
    const q = getQ(m, n);
    const t = exam.times[n] || 0;
    const g = goalOf(q);
    const over = g && t > g;
    const pick = exam.picks[n];
    const btn = (s) => `<button class="${pick === s ? 'on' : ''}" data-act="exam-pick" data-n="${n}" data-s="${s}">${STATUS[s]}</button>`;
    return `<div class="ex-row">
      <div class="row" style="justify-content:space-between;flex-wrap:nowrap"><b>問${dispNum(m, n)}${q.title ? ` <span class="mute small">${esc(q.title)}</span>` : ''}</b>
        <span class="small ${over ? 'ex-over' : 'mute'}">${!t ? '開いてない' : hide ? (g ? (over ? '目安より長い' : '目安以内') : '記録') : `${fmtSec(t)}${g ? ` ／ 目安 ${fmtSec(g)}` : ''}`}</span></div>
      ${hide ? '' : `<i class="ex-bar ${over ? 'over' : ''}"><b style="width:${(t / max) * 100}%"></b></i>`}
      ${recList(m, n, since)}
      <div class="seg ex-seg">${btn('weak')}${btn('ok')}${btn('auto')}</div></div>`;
  }).join('');
  render({
    title: '本番モードの振り返り',
    actions: '<button class="icon-btn" data-act="exam-quit" aria-label="閉じる">×</button>',
    body: `<section class="card"><div class="panel-title" style="font-size:15px">${exam.timeUp ? '時間切れ' : '解き終わり'}</div>
      <p class="mute small" style="margin:4px 0 0">${hide ? '' : `使った時間 ${fmtSec(exam.used)} ／ ${exam.limit / 60}分。色の濃いバーは、目安時間より長くかかった問題です。`}判定した問題だけ、いつもの復習スケジュールに入ります。</p></section>
      ${wordQuick(m)}
      <section class="card">${rows}</section>
      <button class="btn primary block" data-act="exam-save">時間と判定を記録する</button>`,
  });
}

/* ---------- practice ---------- */
function startPractice(queue, back) {
  if (!queue.length) return toast('対象の問題がありません');
  session = { sid: uid(), queue, i: 0, sel: null, showAns: false, lastPage: {}, stats: { weak: 0, ok: 0, auto: 0, skip: 0 }, back, pend: new Map(), back2: new Map() };
  if (location.hash === '#/practice') { window.scrollTo(0, 0); route(); } else go('/practice'); // 「次の教材へ」は同じ画面から始まる
}

function practice() {
  if (!session) return go('/');
  if (session.i >= session.queue.length) return practiceDone();
  const { mid, n } = session.queue[session.i];
  const m = find(mid);
  if (!m) { session = null; return go('/'); }
  const q = getQ(m, n);
  const hasQ = !!(m.pdf && m.pdf.q);
  const hasA = !!(m.pdf && m.pdf.a);
  session.sel = null;
  if (!session.timer || session.timer.i !== session.i) {
    session.timer = { i: session.i, start: Date.now(), acc: 0, pausedAt: null, goal: goalOf(q) };
  }
  const label = (s) => {
    const r = schedule(q, s);
    const days = srsDays(m, q, s); // 一問一答は FSRS で見積もる（短期ステップで今日のうちに戻るときは「今日」）
    const when = m.deck && r.status === 'auto' ? '卒業' : days <= 0 ? '今日' : days === 1 ? '明日' : `${days}日後`;
    return `<button data-act="judge-pick" data-s="${s}" class="${s}">${STATUS[s]}<small>${when}${r.status !== s ? '（自動化へ）' : ''}</small></button>`;
  };
  const prev = q.status !== 'new' ? `<span class="badge s-${q.status}">前回: ${STATUS[q.status]}</span>` : '<span class="badge s-new">初回</span>';
  const pct = (session.i / session.queue.length) * 100;
  const head = hasQ
    ? `<section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between">
        <div><div class="mute small">${esc(m.name)}${q.loc ? ' ・ ' + esc(q.loc) : ''}</div>
        <div class="panel-title" style="margin:0">問${dispNum(m, n)} ${q.title ? esc(q.title) : ''}</div></div>${prev}</div></section>
      ${viewerHtml('q', '問題PDF', false, m)}`
    : `<section class="card q-card">
        <div class="mute small">${esc(m.name)}${q.loc ? ' ・ ' + esc(q.loc) : ''}</div>
        <div class="q-num">問${dispNum(m, n)}</div>
        <div>${m.deck ? `${mathHtml(dkCard(m, n).q)} ${spkBtn(m, n, 'q')}` : q.title ? esc(q.title) : '&nbsp;'}</div>
        <div class="row center" style="margin-top:8px">${prev}</div></section>
      ${m.deck ? `<button class="btn block" data-act="deck-reveal">答えを見る</button>
        <section class="card q-card" id="deck-ans" hidden><div class="dk-a">${mathHtml(dkCard(m, n).a) || '<span class="mute">（答えが空です）</span>'} ${spkBtn(m, n, 'a')}</div></section>`
      : '<div class="mute small" style="text-align:center">紙やKindleで解いてから判定を選んでください</div>'}`;
  const body = `
    <div class="progress"><i style="width:${pct}%"></i></div>
    ${timerHtml(m, q)}
    ${head}
    ${m.rec ? `<section class="card" id="rec-card">${recCardInner(m, n)}</section>` : ''}
    ${hasA ? `<button class="btn block" id="ans-btn" data-act="toggle-ans">${session.showAns ? '解答を閉じる' : '答え合わせ（解答PDF）'}</button><div id="ans-slot"></div>` : ''}
    <div class="judge" id="judge">${label('weak')}${label('ok')}${label('auto')}</div>
    <div class="mute small judge-note" id="judge-note" hidden></div>
    <section class="card"><label style="margin-top:0">分からなかった場所・メモ</label>
      <textarea id="memo" placeholder="つまずいた理由を一言">${esc(q.memo)}</textarea></section>
    ${wordQuick(m)}
    <div class="row grow"><button class="btn" data-act="skip">スキップ</button><button class="btn primary" id="next" data-act="judge-next" disabled>判定して次へ</button></div>
    ${relatedFold(mid, n)}`;
  render({
    title: `演習 ${session.i + 1}/${session.queue.length}`, body,
    actions: '<button class="icon-btn" data-act="exit-practice" aria-label="終了">×</button>',
  });
  if (hasQ) mountViewer('q', $app.querySelector('[data-v="q"]'), m, q.page || session.lastPage[`${mid}:q`]);
  if (hasA && session.showAns) showAnswer(m, q);
  drawTimer();
}

function showAnswer(m, q) {
  const slot = document.getElementById('ans-slot');
  slot.innerHTML = viewerHtml('a', '解答PDF', false, m);
  mountViewer('a', slot.firstElementChild, m, q.apage || session.lastPage[`${m.id}:a`]);
}

// スキップ・終了でも、書きかけのメモは残す（判定はしない）
function keepMemo() {
  const memo = document.getElementById('memo');
  if (!memo || !session || session.i >= session.queue.length) return;
  const { mid, n } = session.queue[session.i];
  const m = find(mid);
  if (m && memo.value !== getQ(m, n).memo) setQ(m, n, { memo: memo.value });
}

function practiceMatDue(mid, first) {
  const rest = dueList([mid]).filter((x) => x.n !== first).map(({ n }) => ({ mid, n }));
  startPractice(first ? [{ mid, n: first }, ...rest] : rest, '/');
  if (session) session.nextMat = true;
}
// 次の問題へ進む。一問一答の短期ステップで時間が来たカードがあれば、次に差し込む
function practiceAdvance() {
  session.i++; session.showAns = false;
  if (session.pend && session.pend.size) {
    const ready = srsTake(session.pend, session.back2);
    if (ready.length) session.queue.splice(session.i, 0, ...ready.map(({ mid, n }) => ({ mid, n })));
  }
  route();
}
// 今日の復習が残っている、ほかの教材のうち最初のもの
function nextDueMat(cur) {
  const d = dueList().filter((x) => x.mid !== cur);
  if (!d.length) return null;
  const mid = d[0].mid;
  return { m: find(mid), n: d.filter((x) => x.mid === mid).length };
}
function practiceDone() {
  const s = session.stats;
  const back = session.back || '/';
  const next = session.nextMat ? nextDueMat(session.queue[0].mid) : null;
  render({
    title: '演習おわり',
    body: `<section class="card empty"><h2>${session.queue.length}問おつかれさま</h2>
      <p>未理解 ${s.weak} ・ 理解 ${s.ok} ・ 自動化 ${s.auto}${s.skip ? ` ・ スキップ ${s.skip}` : ''}</p>
      ${next ? `<p class="small" style="margin:-6px 0 14px">次の教材：${esc(next.m.name)}（今日の復習 あと${next.n}問）</p>` : ''}
      <div class="row center">${next
        ? `<a class="btn" href="#${back}" data-act="end-session">戻る</a><button class="btn primary" data-act="practice-next-mat" data-m="${next.m.id}">次の教材へ</button>`
        : `<a class="btn primary" href="#${back}" data-act="end-session">戻る</a>`}</div></section>`,
  });
}

/* ---------- notes ---------- */
function notesView() {
  const f = ui.notes;
  const rows = [];
  const mats = shown().filter((m) => !m.deck); // 一問一答はつまずきノートに入れない
  if (f.mid !== 'all' && !mats.some((m) => m.id === f.mid)) f.mid = 'all'; // 非表示にした教材が選ばれていたら「すべて」に戻す
  for (const m of mats) {
    if (f.mid !== 'all' && f.mid !== m.id) continue;
    for (const [k, q] of Object.entries(m.questions)) {
      const n = Number(k);
      if (n > m.count || !q.last) continue;
      if (f.s !== 'all' && q.status !== f.s) continue;
      const age = daysAgo(q.last);
      if (f.p === 'today' && age !== 0) continue;
      if (f.p === 'week' && age > 6) continue;
      rows.push({ m, n, q, key: `${m.id}:${n}` });
    }
  }
  rows.sort((a, b) => b.q.last.localeCompare(a.q.last) || a.n - b.n);
  const keys = rows.map((r) => r.key);
  f.sel = f.sel.filter((k) => keys.includes(k));

  const copyText = rows.filter((r) => f.sel.includes(r.key))
    .map((r) => `【問${dispNum(r.m, r.n)}】${r.q.title ? '要約: ' + r.q.title : r.m.name}\n→ 自分のメモ：${r.q.memo || '（メモなし）'}`).join('\n\n');

  const chip = (act, k, v, label) => `<button class="chip ${f[k] === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${esc(label)}</button>`;
  const nRec = state.materials.reduce((a, m) => a + recCount(m), 0);
  const body = `
    ${nRec ? `<a class="btn block" href="#/recs">録音を聞き返す（${nRec}件）</a>` : ''}
    <div class="chips"><span class="mute small" style="align-self:center">教材</span>${chip('nf-mid', 'mid', 'all', 'すべて')}${mats.map((m) => chip('nf-mid', 'mid', m.id, m.name)).join('')}</div>
    <div class="chips"><span class="mute small" style="align-self:center">判定</span>${chip('nf-s', 's', 'weak', '未理解')}${chip('nf-s', 's', 'ok', '理解')}${chip('nf-s', 's', 'all', 'すべて')}</div>
    <div class="chips"><span class="mute small" style="align-self:center">期間</span>${chip('nf-p', 'p', 'today', '今日')}${chip('nf-p', 'p', 'week', '今週')}${chip('nf-p', 'p', 'all', 'すべて')}</div>
    <section class="card">
      ${rows.length ? rows.map((r) => `<label class="note-item" style="margin:0;color:inherit;font-size:inherit">
          <input type="checkbox" data-act="nsel" data-k="${r.key}" ${f.sel.includes(r.key) ? 'checked' : ''}>
          <div><div class="t">問${dispNum(r.m, r.n)} ${r.q.title ? esc(r.q.title) : ''} <span class="badge s-${r.q.status}">${STATUS[r.q.status]}</span></div>
          <div class="m">${r.q.memo ? esc(r.q.memo) : '（メモなし）'}</div>
          <div class="mute small">${esc(r.m.name)} ・ ${agoText(r.q.last)}</div></div></label>`).join('')
        : '<div class="mute" style="text-align:center;padding:14px 0">該当する問題はありません</div>'}
    </section>
    <div class="row grow"><button class="btn" data-act="nsel-all" ${rows.length ? '' : 'disabled'}>すべて選択</button>
      <button class="btn primary" data-act="ncopy" ${f.sel.length ? '' : 'disabled'}>選択した${f.sel.length}件をコピー</button></div>
    ${f.sel.length ? `<section class="card"><div class="mute small" style="margin-bottom:6px">コピー内容</div><pre class="copy">${esc(copyText)}</pre></section>` : ''}`;
  render({ title: 'つまずきノート', tab: 'notes', body });
  notesView.text = copyText;
  notesView.keys = keys;
}

/* ---------- 録音の振り返り ----------
   問題ごとに録音を新しい順に並べ、前の録音と聞き比べる。判定とつまずきメモも一緒に見る。 */
function recsView() {
  const f = ui.recs;
  const mats = state.materials.filter((m) => recCount(m));
  if (f.mid !== 'all' && !mats.some((m) => m.id === f.mid)) f.mid = 'all';
  const groups = [];
  for (const m of mats) {
    if (f.mid !== 'all' && f.mid !== m.id) continue;
    for (const [k, q] of Object.entries(m.questions)) {
      const recs = (q.recs || []).filter((x) => {
        const age = daysAgo(ymd(new Date(x.d)));
        return f.p === 'all' || (f.p === 'today' ? age === 0 : age <= 6);
      });
      if (!recs.length) continue;
      groups.push({ m, n: +k, q: getQ(m, +k), last: recs[recs.length - 1].d });
    }
  }
  groups.sort((a, b) => b.last.localeCompare(a.last));
  const chip = (act, key, v, label) => `<button class="chip ${f[key] === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${esc(label)}</button>`;
  const body = `
    <div class="chips"><span class="mute small" style="align-self:center">教材</span>${chip('rf-mid', 'mid', 'all', 'すべて')}${mats.map((m) => chip('rf-mid', 'mid', m.id, m.name)).join('')}</div>
    <div class="chips"><span class="mute small" style="align-self:center">期間</span>${chip('rf-p', 'p', 'today', '今日')}${chip('rf-p', 'p', 'week', '今週')}${chip('rf-p', 'p', 'all', 'すべて')}</div>
    ${groups.length ? groups.map(({ m, n, q }) => `<section class="card">
        <div class="row" style="justify-content:space-between;flex-wrap:nowrap">
          <div><div class="mute small">${esc(m.name)}</div><div class="panel-title" style="margin:0">問${dispNum(m, n)} ${q.title ? esc(q.title) : ''}</div></div>
          <span class="badge s-${q.status}">${STATUS[q.status]}</span></div>
        ${q.memo ? `<div class="small" style="margin-top:6px">つまずきメモ：${esc(q.memo)}</div>` : ''}
        ${recList(m, n)}
        <div class="row" style="margin-top:8px"><button class="btn sm" data-act="practice-one" data-m="${m.id}" data-n="${n}">この問題をもう一度演習</button></div>
      </section>`).join('')
      : '<section class="card"><div class="mute" style="text-align:center;padding:14px 0">該当する録音はありません</div></section>'}`;
  render({ title: '録音の振り返り', back: '/notes', body });
}

/* ---------- settings ---------- */
// 設定の折りたたみは、最初は全部開いている。閉じたら、閉じたまま覚える（theme.closed に入れる）
const foldOpen = (key) => !((theme.closed && theme.closed[key]) || (key === 'tasks-intro' && theme.tasksIntroClosed));
const keepFold = (key) => `data-fold="${key}" data-keep ${foldOpen(key) ? 'open' : ''}`;
function settingsView() {
  const q = state.materials.reduce((a, m) => a + Object.keys(m.questions).length, 0);
  const body = `
    <details class="card fold" ${keepFold('backup')}>
      <summary class="panel-title" style="font-size:15px">バックアップ</summary>
      <p class="mute small" style="margin:4px 0 10px">データはこの端末のブラウザ内にだけ保存されます（教材${state.materials.length}件・記録${q}件）。機種変更やブラウザのデータ削除に備えて、ときどき書き出してください。<br>最後のバックアップ：${state.lastBackup ? `${state.lastBackup.replace(/-/g, '/')}（${agoText(state.lastBackup)}）` : 'まだありません'}</p>
      <div class="bk-opt"><div><b>まるごと（PDF・音声・録音も含む）</b><span class="mute small">読み込むとPDF・音声・録音まで元通りになります。PDFや音声・録音が多いとファイルが大きくなります。</span></div>
        <button class="btn primary" data-act="export-full">書き出す</button></div>
      <div class="bk-opt"><div><b>データだけ（軽い）</b><span class="mute small">判定・メモ・範囲マップのみ。PDFは移行後に教材の設定から添付し直します。</span></div>
        <div class="row" style="flex-wrap:nowrap"><button class="btn" data-act="export">書き出す</button><button class="btn" data-act="export-copy">コピー</button></div></div>
      <div class="row" style="margin-top:12px"><label class="btn" style="margin:0;color:var(--text);font-size:14px">バックアップを読み込む<input type="file" accept="application/json,.json" id="import" hidden></label></div>
      <details style="margin-top:12px"><summary class="mute small" style="cursor:pointer">貼り付けて読み込む</summary>
        <textarea id="import-text" style="margin-top:8px" placeholder="コピーしたバックアップを貼り付け"></textarea>
        <div class="row" style="margin-top:8px"><button class="btn sm" data-act="import-text">読み込む</button></div></details>
    </details>
    <details class="card fold" ${keepFold('focus')}>
      <summary class="panel-title" style="font-size:15px">集中タイマー</summary>
      <p class="mute small" style="margin:4px 0 0">オンにすると、画面の上にストップウォッチの記号が出て、どの画面からでもポモドーロとストップウォッチを使えます。時間は記録しません（合計の勉強時間も出しません）。演習の1問ごとのタイマーとは別に動きます。</p>
      <button class="fontopt ${focusOn() ? '' : 'on'}" data-act="theme" data-k="focus" data-v="">使わない</button>
      <button class="fontopt ${focusOn() ? 'on' : ''}" data-act="theme" data-k="focus" data-v="on">使う<small>画面の上にストップウォッチの記号を出す</small></button>
      ${focusOn() ? `${[['focusMin', '集中', [15, 25, 30, 45, 50], 25, '分'], ['focusShort', '休憩', [3, 5, 10], 5, '分'], ['focusLong', '長い休憩', [10, 15, 20, 30], 15, '分'], ['focusEvery', '長い休憩を入れる間隔', [2, 3, 4, 5], 4, '回ごと']]
    .map(([k, l, opts, def, unit]) => `<label>${l}</label><div class="chips">${opts.map((o) => `<button class="chip ${(+theme[k] || def) === o ? 'on' : ''}" data-act="theme" data-k="${k}" data-v="${o}">${o}${unit}</button>`).join('')}</div>`).join('')}
      <label>終わったときの音</label><div class="chips"><button class="chip ${focusCfg().sound ? 'on' : ''}" data-act="theme" data-k="focusSound" data-v="">鳴らす</button><button class="chip ${focusCfg().sound ? '' : 'on'}" data-act="theme" data-k="focusSound" data-v="off">鳴らさない</button></div>
      <label>動いているあいだ、画面を消さない</label><div class="chips"><button class="chip ${focusCfg().wake ? 'on' : ''}" data-act="theme" data-k="focusWake" data-v="on">消さない</button><button class="chip ${focusCfg().wake ? '' : 'on'}" data-act="theme" data-k="focusWake" data-v="">ふつう</button></div>
      <p class="mute small" style="margin:10px 0 0">アプリを閉じたり画面を消したりしても、タイマーは止まりません。ただ、閉じているあいだは音が鳴らないので、戻ったときに「終わっていました」と出します。「画面を消さない」は、対応している端末だけで効きます。ポモドーロは、集中・休憩が終わるたびに止まるので、次を押してはじめます。</p>` : ''}
    </details>
    <details class="card fold" ${keepFold('look')}>
      <summary class="panel-title" style="font-size:15px">表示</summary>
      <label>カラー（アプリ全体の色が変わります）</label>
      <div class="swatches">${HUES.map((a) => `<button class="sw ${theme.hue === a.id ? 'on' : ''}" data-act="theme" data-k="hue" data-v="${a.id}" aria-label="${a.name}" title="${a.name}" style="background:${hueBg(a.id)}"></button>`).join('')}</div>
      <label>フォント</label>
      ${FONTS.map((f) => `<button class="fontopt ${theme.font === f.id ? 'on' : ''}" data-act="theme" data-k="font" data-v="${f.id}" style="font-family:${f.css.replace(/"/g, "'")}">${f.name}　あいうえお ABC 123<small>${f.note}</small></button>`).join('')}
      <p class="mute small" style="margin:10px 0 0">端末に入っているフォントを使います。機種によって見え方が少し変わります。</p>
      <label>タイマー</label>
      <button class="fontopt ${theme.timerHide === 'on' ? '' : 'on'}" data-act="theme" data-k="timerHide" data-v="">数字を出す<small>経過時間と目安時間を表示</small></button>
      <button class="fontopt ${theme.timerHide === 'on' ? 'on' : ''}" data-act="theme" data-k="timerHide" data-v="on">数字を隠す<small>「目安まで余裕あり」「前より速い」のように言葉だけで表示</small></button>
      <label>下のタブ</label>
      <p class="mute small" style="margin:2px 0 6px">画面の1番下に出るタブを、出す・出さないで選べます。出すにすると、まだ何も入っていなくてもタブに出ます。</p>
      <button class="fontopt ${theme.tabMats !== 'off' ? 'on' : ''}" data-act="theme" data-k="tabMats" data-v="">教材を出す</button>
      <button class="fontopt ${theme.tabMats === 'off' ? 'on' : ''}" data-act="theme" data-k="tabMats" data-v="off">教材を出さない</button>
      <button class="fontopt ${theme.tabTasks !== 'off' ? 'on' : ''}" data-act="theme" data-k="tabTasks" data-v="">課題を出す</button>
      <button class="fontopt ${theme.tabTasks === 'off' ? 'on' : ''}" data-act="theme" data-k="tabTasks" data-v="off">課題を出さない</button>
      <button class="fontopt ${theme.tabPlan !== 'off' ? 'on' : ''}" data-act="theme" data-k="tabPlan" data-v="">計画を出す</button>
      <button class="fontopt ${theme.tabPlan === 'off' ? 'on' : ''}" data-act="theme" data-k="tabPlan" data-v="off">計画を出さない</button>
      <button class="fontopt ${theme.tabNotes !== 'off' ? 'on' : ''}" data-act="theme" data-k="tabNotes" data-v="">つまずきを出す</button>
      <button class="fontopt ${theme.tabNotes === 'off' ? 'on' : ''}" data-act="theme" data-k="tabNotes" data-v="off">つまずきを出さない</button>
      <label>数式</label>
      <p class="mute small" style="margin:2px 0 6px">$...$ と書いた数式を、分数や積分の形で表示します。切ると、書いたままの文字で出ます。</p>
      <button class="fontopt ${theme.math !== 'off' ? 'on' : ''}" data-act="theme" data-k="math" data-v="">数式を表示する</button>
      <button class="fontopt ${theme.math === 'off' ? 'on' : ''}" data-act="theme" data-k="math" data-v="off">数式を表示しない</button>
    </details>
    ${guideCard()}
    <a class="btn block" href="${FEEDBACK_URL}" target="_blank" rel="noopener">ご意見・不具合を送る</a>
    <button class="btn danger block" data-act="reset-all">すべてのデータを削除</button>
    <p class="mute small" style="text-align:center;margin:4px 0 0"><b>Moon Orbit</b> ─ 勉強も課題も、次が回ってくる<br>バージョン ${APP_VERSION}<br><a href="#/terms" style="color:inherit;text-decoration:underline">利用規約とプライバシー</a></p>`;
  render({ title: '設定', tab: 'settings', body });
}

/* ---------- 利用規約とプライバシー ----------
   設定のいちばん下から開く。公開ページの #/terms で、アプリを入れていない人にも見せられる。 */
const TERMS_DATE = '2026年12月11日';
const FEEDBACK_URL = 'https://forms.gle/FbTCHqmZLrqGU5NeA'; // ご意見・不具合のフォーム（Google フォーム。ログインなしで送れる）
function termsView() {
  const sec = (h, ...ps) => `<section class="card"><h2 style="font-size:15px;margin:0 0 6px">${h}</h2>${ps.map((t) => `<p class="small" style="margin:6px 0 0;line-height:1.75">${t}</p>`).join('')}</section>`;
  const body = `<p class="mute small" style="margin:0 2px">Moon Orbit（以下「このアプリ」）を使うときの約束ごとと、データの扱いをまとめたものです。このアプリを使った時点で、この内容に同意したものとします。<br>制定日：${TERMS_DATE}</p>
    ${sec('1. このアプリについて', 'このアプリは、個人が作った無料の勉強アプリです。ブラウザで動き、アカウントの登録はいりません。')}
    ${sec('2. 料金', 'すべての機能を無料で使えます。広告もありません。')}
    ${sec('3. データの保存（プライバシー）',
      '教材・判定の記録・メモ・課題・PDF・写真・音声・録音など、このアプリに入れたものは、<b>すべてお使いの端末のブラウザの中にだけ</b>保存されます。',
      'このアプリにはサーバーがなく、入れたデータを開発者や第三者に送ることはありません。開発者が内容を見ることもできません。',
      '利用状況を調べるための解析ツールや、広告のための追跡（Cookie など）も使っていません。',
      'このアプリのファイルは GitHub Pages から配信しています。ページを開くときに、GitHub がアクセスの記録（IPアドレスなど）を残すことがあります。詳しくは GitHub のプライバシーに関する説明をご確認ください。')}
    ${sec('4. データが消えることについて',
      'データは端末の中にしかないため、ブラウザのデータの消去、機種変更、アプリの削除、端末の容量不足、OSの判断などで消えることがあります。iPhone では、ホーム画面に追加せずに Safari で使っていると、しばらく開かないあいだにデータが消されることがあります。',
      '大切なデータは、設定の「バックアップ」でこまめに書き出してください。消えたデータを開発者が元に戻すことはできません。')}
    ${sec('5. AIの利用について',
      '「AIでまとめて作る」などの機能では、このアプリが用意した文章（プロンプト）を、利用者が自分でコピーして、自分で選んだAIサービスに送ります。このアプリが利用者のデータをAIサービスへ直接送ることはありません。',
      'AIサービスに何を送るか、またそのサービスの利用規約やデータの扱いは、利用者ご自身で確認してください。',
      'AIが作った内容（教材の構成・カード・見出しなど）が正しいとは限りません。使う前に確かめてください。')}
    ${sec('6. 教材の著作権について',
      '取り込むPDF・写真・音声などは、自分の勉強のため（私的な利用）の範囲で使ってください。教科書・問題集などの内容を、このアプリを通じて他の人に配ったり公開したりしないでください。',
      '取り込んだ教材の扱いについての責任は、利用者にあります。')}
    ${sec('7. してはいけないこと', '法令に反する使い方、他の人の権利（著作権・プライバシーなど）を侵害する使い方、このアプリや配信先への攻撃・改ざんはしないでください。')}
    ${sec('8. 保証と責任',
      'このアプリは、そのままの状態で提供しています。不具合がないこと、特定の目的に合うこと、勉強の成果が出ることは保証できません。',
      'このアプリを使ったこと、または使えなかったことによって生じた損害（データの消失を含みます）について、開発者に故意または重大な過失がある場合を除き、開発者は責任を負いません。')}
    ${sec('9. 変更と終了',
      'このアプリの機能は、予告なく変更・追加・終了することがあります。',
      'この規約を変えるときは、このページで新しい内容をお知らせします。変更後に使った時点で、新しい内容に同意したものとします。')}
    ${sec('10. お問い合わせ', `不具合の報告やご意見は、<a href="${FEEDBACK_URL}" target="_blank" rel="noopener" style="text-decoration:underline">ご意見・不具合のフォーム</a>からお送りください。ログインは不要です。すべてにお返事や対応ができるとは限りません。`, 'フォームは Google フォームを使っています。送った内容は Google のサービスに保存されます。勉強の内容や、個人を特定できる情報は書かないでください。')}`;
  render({ title: '利用規約とプライバシー', back: '/settings', body });
}

/* ---------- 計画モード ----------
   試験日から逆算して、教材ごとの「やる期間」を決め、毎日の「今日の新しい問題」を出す。
   ・やる（はじめて解く）は計画が決める。自動化は、これまでどおり復習（判定の間隔・FSRS）に任せる。
   ・自動化させたい教材は、試験日の PLAN_BUF 日前までに全部を1回解き終える（最後の期間は仕上げ＝復習だけ）。
   ・遅れても責めない。期間を過ぎて残っていたら、残りの日数で組み直すだけ。
   ・役割は教科によらない形（毎日コツコツ・基礎・演習・応用・実戦）。教科（subj）ごとに順番に重ね、教科どうしは並行して進める。
   ・作り方は2つ: AIに聞き取りをしてもらって JSON を貼る（教材の仕分けとヒントだけ。日付の割り振りはアプリが計算する）／自分で入力する。
   state.plans = [{ id, name, type, buf, date, start, notes, items: [{ id, mid, name, count, subj, role, wt, begin, date, range, from, to }] }]
     wt: 期間の長さのヒント（1 がふつう）、begin: この日より前は始めない、date: この教科の試験日（定期テストなど、計画の試験日とちがうとき）、
     range: 教材の一部だけ（定期テストの範囲など。問題番号）
   mid が null の項目は「あとで入れる教材」（名前とだいたいの問題数だけ）。教材を入れたら、つなぐ。 */
const PLAN_BUF = 21;
const PLAN_TYPES = { exam: { name: '大学受験', buf: 21 }, license: { name: '資格・検定', buf: 14 }, term: { name: '定期テスト', buf: 2 }, other: { name: 'そのほか', buf: 14 } };
const ROLES = {
  daily: { name: '毎日コツコツ', short: '毎日', note: '単語・用語・漢字・一問一答など。最初から最後まで毎日', par: true, goal: 'auto', w: 0 },
  base: { name: '基礎', short: '基礎', note: '入門の参考書・基礎の問題集', goal: 'auto', w: 3 },
  drill: { name: '演習', short: '演習', note: '標準の問題集・解釈・文法の問題など', goal: 'auto', w: 3 },
  adv: { name: '応用', short: '応用', note: '難しめの問題集', goal: 'auto', w: 2 },
  past: { name: '実戦（1回やりきる）', short: '実戦', note: '過去問・模試・長文など。自動化ではなく、1回やりきるのが目標', goal: 'done', w: 2 },
};
const SUBJ_HINTS = ['英語', '数学', '国語', '理科', '社会', '情報'];
const ROLE_ORDER = Object.keys(ROLES);
const plans = () => (state.plans = Array.isArray(state.plans) ? state.plans : []);
const findPlan = (id) => plans().find((p) => p.id === id);
const dOf = (s) => new Date(s + 'T00:00:00');
const dBetween = (a, b) => Math.round((dOf(b) - dOf(a)) / 864e5);
const dPlus = (s, n) => { const d = dOf(s); d.setDate(d.getDate() + n); return ymd(d); };
const roleOf = (it) => ROLES[it.role] || ROLES.drill;
// 復習だけの期間（日数）。割合（p.rr）を選んだ計画は 試験までの日数×割合、前からの計画は作ったときの日数（p.buf）のまま
const bufOf = (p) => (p.rr ? Math.max(1, Math.ceil(p.rr * dBetween(p.start, p.date))) : (p.buf ?? PLAN_BUF));
const examOf = (p, it) => (it && it.date) || p.date;
// 自動化させたい教材は、この日までに1回ずつ解き終える（試験日から仕上げ期間を引いた日）
const planEnd = (p, it) => { const d = examOf(p, it), e = dPlus(d, -bufOf(p)); return e > p.start ? e : d; };
const doneEnd = (p, it) => { const d = examOf(p, it), e = dPlus(d, -Math.max(1, Math.min(3, bufOf(p)))); return e > p.start ? e : d; };
const itemEnd = (p, it) => (roleOf(it).goal === 'auto' ? planEnd(p, it) : doneEnd(p, it));
const maxD = (a, b) => (b && b > a ? b : a);
const guessRole = (m) => (m.deck || /単語|単熟語|英単|一問一答|用語|漢字|古文単語/.test(m.name) ? 'daily' : m.kind === '過去問' || /過去問|模試|長文/.test(m.name) ? 'past'
  : m.kind === '参考書' || /基礎|入門|教科書/.test(m.name) ? 'base' : /応用|発展|難/.test(m.name) ? 'adv' : 'drill');
const guessSubj = (m) => (/英|English/i.test(m.name) ? '英語' : /数学|数[IⅠ12AB]|微分|積分|ベクトル/.test(m.name) ? '数学' : /国語|古文|古典|漢文|現代文|漢字/.test(m.name) ? '国語'
  : /物理|化学|生物|地学|理科/.test(m.name) ? '理科' : /日本史|世界史|地理|政治|経済|倫理|公共|社会/.test(m.name) ? '社会' : '');
// 教科ごとにまとめる（入れた順）
const planSubjs = (p) => [...new Set(p.items.map((it) => it.subj || ''))];
// いちばん近い（まだ終わっていない）計画
const activePlan = () => plans().filter((p) => p.date >= today()).sort((a, b) => (a.date < b.date ? -1 : 1))[0] || null;

/* 期間の割り振り: 毎日コツコツは最初から最後まで並行。ほかは教科ごとに、役割の順に重み（w）で期間を分けて順番に重ねる。
   最後が「やり終える」教材（長文・過去問）なら、仕上げ期間の中まで（試験の3日前まで）伸ばす */
// 教材（の範囲）の問題数と、1回以上解いた数
function planCounts(it) {
  const m = it.mid && find(it.mid);
  if (!m) return { total: +it.count || 0, done: 0 };
  const nums = it.range ? parseRange(it.range, m.count) : allNums(m);
  let done = 0;
  for (const n of nums) { const st = getQ(m, n).status; if (st === 'ok' || st === 'auto') done++; } // 「やった」は理解・自動化まで行った分（未理解は入れない）
  return { total: nums.length, done };
}
function planLayout(p) {
  // 計画を作った（つないだ）ときに、もう解いてあった数を覚えておく。「今日の目安」は、そこから先の分で比べる
  for (const it of p.items) if (it.base == null && it.mid) it.base = planCounts(it).done;
  // ロードマップの編集画面で手で動かしたバー（fixed）は、その日付のまま。試験日からはみ出したぶんだけ詰める
  for (const it of p.items) if (it.fixed) {
    if (!it.from || it.from < p.start) it.from = p.start;
    if (!it.to || it.to > examOf(p, it)) it.to = examOf(p, it);
    if (it.from > it.to) it.from = it.to;
  }
  for (const it of p.items) if (roleOf(it).par && !it.fixed) { it.from = maxD(p.start, it.begin); it.to = planEnd(p, it); if (it.to < it.from) it.to = it.from; }
  for (const subj of planSubjs(p)) {
    const seq = p.items.filter((it) => (it.subj || '') === subj && !roleOf(it).par && !it.fixed).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
    if (!seq.length) continue;
    // 教科の始まり: 教材に「この日から」があれば、いちばん早いもの（なければ計画の開始日）
    const begins = seq.map((it) => it.begin).filter(Boolean).sort();
    const s = begins.length === seq.length ? maxD(p.start, begins[0]) : p.start;
    const e = planEnd(p, seq[0]) > s ? planEnd(p, seq[0]) : examOf(p, seq[0]);
    // もう1周してある教材には期間を割り振らない（あとは復習で自動化へ）。途中の教材は、残りの量に合わせて短くする
    const cnt = new Map(seq.map((it) => [it, planCounts(it)]));
    const finished = (it) => { const c = cnt.get(it); return c.total > 0 && c.done >= c.total; };
    for (const it of seq.filter(finished)) { it.from = s; it.to = s; }
    const wOf = (it) => { const c = cnt.get(it); return roleOf(it).w * (it.wt || 1) * (c.total ? Math.max(0.15, (c.total - c.done) / c.total) : 1); };
    const act = seq.filter((it) => !finished(it));
    let cur = s;
    act.forEach((it, i) => {
      cur = maxD(cur, it.begin);
      const restW = act.slice(i).reduce((a, x) => a + wOf(x), 0) || 1;
      const to = i === act.length - 1 ? e : dPlus(cur, Math.round((dBetween(cur, e) * wOf(it)) / restW));
      it.from = cur; it.to = to < cur ? cur : to; cur = dPlus(it.to, 1);
    });
    const last = act[act.length - 1];
    if (last && roleOf(last).goal === 'done') last.to = maxD(last.from, doneEnd(p, last));
  }
}

/* 教材ごとの進み具合と、今日の分 */
function planStat(p, it) {
  const m = it.mid ? find(it.mid) : null;
  const nums = m ? (it.range ? parseRange(it.range, m.count) : allNums(m)) : [];
  const total = m ? nums.length : +it.count || 0;
  const t = today();
  const r = { m, total, done: 0, auto: 0, todayN: 0, todayWeak: 0, know: 0, left: [], phase: 'wait', perDay: 0, until: it.to, nums: [], all: nums };
  if (!m) return r;
  for (const n of nums) {
    const q = getQ(m, n);
    if (q.status === 'new') { r.left.push(n); continue; }
    const firstToday = q.first === t || (q.last === t && (q.n || 0) <= 1);
    if (firstToday) r.todayN++; // 今日はじめて解いた（未理解でも、今日の分には数える）
    // 「やった」は理解・自動化まで行った分。未理解は残りに入れたまま（復習で理解になったら、やったに入る）
    // 1回目をまちがえても、同じ日のやり直しで「分かる」（答え合わせの色 c2）になれば数える
    if (q.first === t && q.last === t && (q.status === 'ok' || q.status === 'auto' || q.c2 === 'g')) r.know++; // 今日はじめて出会って「分かる」まで行った（一問一答。復習のカードは数えない）
    if (q.status === 'weak') { if (firstToday) r.todayWeak++; continue; }
    r.done++;
    if (q.status === 'auto') r.auto++;
  }
  // 新しい問題が尽きたら（今日はじめて解いた問題もなければ）、復習 →「分かる」へ → 自動化へ の順に出す。試験日のあとは、復習だけ（自動化させたい教材だけ）
  if (roleOf(it).goal === 'auto' && t >= p.start && (t > p.date || (!r.left.length && !r.todayN))) return planPost(p, it, r, nums);
  const remain = total - r.done;
  if (!remain && !r.todayN) { r.phase = 'finished'; return r; }
  if (t < it.from) { r.phase = 'soon'; return r; }
  r.phase = 'now';
  if (t > it.to && remain) { // 期間を過ぎて残っている: 2週間（仕上げの前まで）で組み直す
    const lim = itemEnd(p, it), two = dPlus(t, 13);
    r.until = two < lim ? two : lim > t ? lim : t;
    r.phase = 'redo';
  }
  const days = dBetween(t, r.until) + 1;
  r.perDay = Math.ceil((remain - r.todayWeak + r.todayN) / Math.max(1, days)); // 今日はじめて解いて未理解の分は、残りと今日の分の両方に入っているので1回だけ数える
  r.nums = r.left.slice(0, Math.max(0, r.perDay - r.todayN));
  // 一問一答は、その日に「分かる」を付けた枚数が1日のペース（切り上げや最低枚数はなし）に届いたら、今日の分は完了
  if (m.deck) {
    r.goal = Math.min(r.perDay, remain + r.know);
    r.perDay = r.goal;
    r.nums = r.left.slice(0, Math.max(0, r.goal - r.know));
  }
  if (!remain) r.phase = 'finished';
  return r;
}
/* 新しい問題が尽きたあと（planStat から）。
   1. 復習: FSRS（一問一答以外はこれまでの間隔）で今日が復習日のカードを先に出す
   2.「分かる」へ: 復習が終わったら、「分かる」でないカード（一問一答は最後の答え合わせの色が「分かる」でないもの、ほかは未理解）を
      試験日までの残り日数で割った枚数だけ、忘れかけている順（復習日の早い順）に出す
   3. 自動化へ: 全部「分かる」になったら、自動化していないカードを同じように日割りで出す。全部自動化したら終わり
   試験日のあと（「復習だけ続ける」を選んだとき）は、1の復習だけ。
   1枚は1回だけ数える: 今日解いたカードは、その日のうちは復習にも日割りにも出さず、どちらか一方の「済み」に入る。
   その日の最初に見たときの「復習のカード」と「日割りのもとの枚数」を it.day に覚えて、同じ日のうちは数が動かないようにする。
   休んだ日があっても、次の日に 残り ÷ 残りの日数 で組み直す */
function planPost(p, it, r, nums) {
  const m = r.m, t = today();
  const qOf = (n) => getQ(m, n);
  const know = (q) => q.status === 'auto' || (m.deck ? q.c2 === 'g' : q.status === 'ok');
  const touched = (n) => qOf(n).last === t;
  const due = nums.filter((n) => !touched(n) && isDueQ(m, qOf(n)));
  const kind = t > p.date ? 'rev' : nums.every((n) => know(qOf(n))) ? 'auto' : 'know';
  const aim = (n) => (kind === 'know' ? !know(qOf(n)) : qOf(n).status !== 'auto');
  let day = it.day && it.day.d === t && it.day.k === kind && it.day.e === p.date ? it.day : null; // 試験日を変えた日や、全部「分かる」になった日は数え直す
  if (!day) {
    const rev = nums.filter((n) => touched(n) || isDueQ(m, qOf(n)));
    const rs = new Set(rev);
    day = it.day = { d: t, k: kind, e: p.date, rev, base: kind === 'rev' ? 0 : nums.filter((n) => !rs.has(n) && aim(n)).length };
    save();
  }
  const rs = new Set(day.rev);
  const doneToday = nums.filter(touched);
  const revDone = doneToday.filter((n) => rs.has(n)).length, paceDone = doneToday.length - revDone;
  const exam = examOf(p, it) > t ? examOf(p, it) : p.date;
  const pace = t >= exam ? 0 : Math.ceil(day.base / dBetween(t, exam)); // 試験日の当日は出さない
  Object.assign(r, { post: kind, phase: 'now', perDay: pace });
  if (kind !== 'rev' && !doneToday.length && nums.every((n) => qOf(n).status === 'auto')) { r.phase = 'finished'; return r; } // 全部自動化したら終わり
  if (due.length) Object.assign(r, { stage: 'rev', know: revDone, goal: revDone + due.length, nums: due });
  else if (kind === 'rev') Object.assign(r, { stage: 'rev', know: revDone, goal: revDone, nums: [] });
  else {
    const dueT = (q) => (m.deck && SRS && q.fsrs ? SRS.dueTime(q) : q.due ? dOf(q.due).getTime() : Infinity);
    const cand = nums.filter((n) => !touched(n) && aim(n)).sort((a, b) => dueT(qOf(a)) - dueT(qOf(b)) || a - b);
    Object.assign(r, { stage: kind, know: Math.min(paceDone, pace), goal: pace, nums: cand.slice(0, Math.max(0, pace - paceDone)) });
  }
  return r;
}
// 「この日までに、ここまで進んでいれば予定どおり」の割合
// その日までに「やった」になっていれば予定どおりの数（計画の前に解いてあった分 base は、最初から入れる）
const planAim = (it, total, day) => { const b = Math.min(total, it.base || 0); return b + (total - b) * planFrac(it, day); };
const planFrac = (it, day) => (day <= it.from ? 0 : day >= it.to ? 1 : dBetween(it.from, day) / Math.max(1, dBetween(it.from, it.to)));
function rangesText(nums) {
  const out = [];
  for (let i = 0; i < nums.length;) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    out.push(i === j ? `${nums[i]}` : `${nums[i]}〜${nums[j]}`);
    i = j + 1;
  }
  return out.join('・');
}
const chapterOf = (m, n) => {
  for (const c of m.chapters || []) for (const it of c.items) if (parseRange(it.range, m.count).includes(n)) return it.name;
  return '';
};

/* 月の満ち欠け: 試験日に満月になるように、月ごとの「予定の進み具合」を月の形で見せる */
function moonSvg(f, cls = '') {
  const r = 13, d = Math.min(2, Math.max(0, f * 2)) * r; // 欠ける側の円をずらす量
  const id = 'mn' + uid();
  return `<svg class="moon ${cls}" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
    <defs><mask id="${id}"><rect width="32" height="32" fill="#fff"/>${f >= 1 ? '' : `<circle cx="${16 - d}" cy="16" r="${r + 0.5}" fill="#000"/>`}</mask></defs>
    <circle cx="16" cy="16" r="${r}" class="moon-base"/>
    ${f > 0 ? `<circle cx="16" cy="16" r="${r}" class="moon-lit" mask="url(#${id})"/>` : ''}</svg>`;
}
function planMoons(p, stats) {
  const sum = stats.reduce((a, x) => a + x.total, 0) || 1;
  const months = [];
  const d = dOf(p.start); d.setDate(1);
  const last = dOf(p.date);
  while (d <= last) { months.push(new Date(d)); d.setMonth(d.getMonth() + 1); }
  const t = today();
  return `<div class="moons">${months.map((mo) => {
    const endD = new Date(mo.getFullYear(), mo.getMonth() + 1, 0);
    let end = ymd(endD); if (end > p.date) end = p.date;
    const f = p.items.reduce((a, it, i) => a + planAim(it, stats[i].total, end), 0) / sum;
    const isNow = t.slice(0, 7) === ymd(mo).slice(0, 7);
    const isExam = p.date.slice(0, 7) === ymd(mo).slice(0, 7);
    return `<div class="mo ${isNow ? 'now' : ''} ${end < t ? 'past' : ''}">${moonSvg(isExam ? 1 : f, isExam ? 'full' : '')}<span>${mo.getMonth() + 1}月</span></div>`;
  }).join('')}</div>`;
}

/* 1年のタイムライン（SVG）: 教材ごとのやる期間・やった分・今日・仕上げ期間・試験日 */
function planTimeline(p, stats) {
  const W = 340, L = 56, R = 22, top = 22, rowH = 24, bh = 16;
  const span = Math.max(1, dBetween(p.start, p.date));
  const x = (s) => L + ((W - L - R) * Math.min(span, Math.max(0, dBetween(p.start, s)))) / span;
  // 教科の名前は左の列に、その教科の最初の行にだけ出す。教科の切れ目に細い線
  const subjs = planSubjs(p);
  const rows = [];
  let yy = top;
  subjs.forEach((subj, si) => {
    if (si) { rows.push({ sep: true, y: yy - 4 }); yy += 4; }
    let first = true;
    p.items.forEach((it, i) => { if ((it.subj || '') === subj) { rows.push({ it, s: stats[i], y: yy, label: first ? subj || 'そのほか' : '' }); first = false; yy += rowH; } });
  });
  const H = yy + 14;
  const ticks = [];
  const d = dOf(p.start); d.setDate(1); d.setMonth(d.getMonth() + 1);
  while (ymd(d) < p.date) { ticks.push(ymd(d)); d.setMonth(d.getMonth() + 1); }
  const t = today(), pe = planEnd(p);
  return `<svg class="tl" viewBox="0 0 ${W} ${H}" role="img" aria-label="計画のタイムライン">
    <rect x="${x(pe)}" y="${top - 6}" width="${x(p.date) - x(pe)}" height="${H - top}" rx="6" class="tl-buf"/>
    <text x="${(x(pe) + x(p.date)) / 2}" y="${H - 3}" class="tl-buf-t" text-anchor="middle">復習だけ</text>
    ${ticks.map((s) => `<line x1="${x(s)}" x2="${x(s)}" y1="${top - 6}" y2="${H - 14}" class="tl-tick"/>
      <text x="${x(s)}" y="12" class="tl-m" text-anchor="middle">${+s.slice(5, 7)}</text>`).join('')}
    ${rows.map(({ it, s, y, label, sep }) => {
      if (sep) return `<line x1="0" x2="${W - R}" y1="${y}" y2="${y}" class="tl-sep"/>`;
      const x1 = x(it.from), x2 = Math.min(W - 2, Math.max(x(it.to), x1 + 40)), w = x2 - x1; // 短い期間でも、役割の名前が読める幅にする
      const f = s.total ? s.done / s.total : 0;
      return `${label ? `<text x="0" y="${y + 12}" class="tl-subj">${esc(label.length > 5 ? label.slice(0, 5) + '…' : label)}</text>` : ''}
        <rect x="${x1}" y="${y}" width="${w}" height="${bh}" rx="${bh / 2}" class="tl-bar ${s.m ? '' : 'ph'}"/>
        ${f > 0 ? `<rect x="${x1}" y="${y}" width="${Math.max(bh, w * f)}" height="${bh}" rx="${bh / 2}" class="tl-done"/>` : ''}
        <text x="${x1 + 7}" y="${y + 11.5}" class="tl-name">${esc(roleOf(it).short)}${s.m ? '' : '（まだ入れていない教材）'}</text>`;
    }).join('')}
    ${t >= p.start && t <= p.date ? `<line x1="${x(t)}" x2="${x(t)}" y1="${top - 8}" y2="${H - 14}" class="tl-today"/><text x="${x(t)}" y="${H - 3}" class="tl-today-t" text-anchor="middle">今日</text>` : ''}
    <g class="moon full" transform="translate(${W - R + 3} 1) scale(.5)">${moonSvg(1, 'full').replace(/<\/?svg[^>]*>/g, '')}</g>
  </svg>`;
}

const roleBadge = (it) => `<span class="badge s-new">${esc(roleOf(it).short)}</span>`;
const miniBar = (n, total, cls) => `<div class="pbar"><i class="${cls}" style="width:${total ? (n / total) * 100 : 0}%"></i></div>`;
// 年がちがう日付は年もつける（来年の計画などで、いつのことか分かるように）
const mdY = (d) => (d.slice(0, 4) === today().slice(0, 4) ? mdText(d) : `${d.slice(0, 4)}/${mdText(d)}`);
function planItemRow(p, it, s) {
  const goalAuto = roleOf(it).goal === 'auto';
  const unit = s.m && s.m.deck ? '枚' : '問';
  const line = {
    now: `今は1日 <b>${s.perDay}${unit}</b>`,
    redo: `残り${s.total - s.done}${unit}を ${mdText(s.until)} までに組み直しました`,
    soon: `${mdY(it.from)} から`,
    finished: goalAuto ? '1周済み。あとは復習で自動化へ' : 'やり終えました',
    wait: `あとで入れる教材 ・ 約${s.total}問`,
  }[s.phase];
  const postLine = s.post && s.phase === 'now' ? (s.post === 'rev' ? '復習だけ続けています' : `${POST_LABEL[s.post]} 1日 <b>${s.perDay}${unit}</b>`) : '';
  // つなげる教材（まだ計画に入っていない教材）があるときだけ、つなぐ欄を出す
  const cands = s.m ? [] : state.materials.filter((m) => m.count && !p.items.some((x) => x.mid === m.id));
  const link = cands.length ? `<div class="row" style="flex-wrap:nowrap"><select class="inp" data-link-for="${it.id}" style="flex:1;min-width:0">
      <option value="">入れた教材とつなぐ…</option>${cands.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
      <button class="btn sm" data-act="plan-link" data-p="${p.id}" data-i="${it.id}">つなぐ</button></div>` : '';
  // やった（薄い色）の上に、自動化（濃い色）を重ねた1本のバー
  const bar = s.m ? `<div class="pbar"><i class="done" style="width:${s.total ? (s.done / s.total) * 100 : 0}%"></i>${goalAuto ? `<i class="auto over" style="width:${s.total ? (s.auto / s.total) * 100 : 0}%"></i>` : ''}</div>` : '';
  return `<div class="plan-row2 ${s.m ? '' : 'ph'}">
    <div class="pr-head"><span class="badge s-new">${esc(roleOf(it).short)}</span>
      <span class="pr-name">${s.m ? `<a href="#/${s.m.deck ? 'deck' : 'm'}/${s.m.id}">${esc(s.m.name)}</a>` : esc(it.name)}</span>
      <span class="mute small pr-when">${mdText(it.from)}〜${mdText(it.to)}</span></div>
    ${bar}
    <div class="small pr-line"><span>${postLine || line}</span>${s.m ? `<span class="mute">やった ${s.done}/${s.total}${goalAuto ? ` ・ 自動化 ${s.auto}` : ''}</span>` : ''}</div>
    ${it.range || (it.date && it.date !== p.date) ? `<div class="mute small">${it.range ? `範囲 問${esc(it.range)}` : ''}${it.range && it.date ? ' ・ ' : ''}${it.date && it.date !== p.date ? `この教科の試験 ${mdY(it.date)}` : ''}</div>` : ''}
    ${link}
  </div>`;
}

// 今日の新しい問題（ホームと計画の画面で使う）
function planTodayRows(p, stats) {
  const after = today() > p.date; // 試験日のあと（復習だけ続ける）は、復習の行だけ
  return p.items.map((it, i) => ({ it, s: stats[i] })).filter(({ s }) => (s.phase === 'now' || s.phase === 'redo') && (!after || s.post)).map(({ it, s }) => {
    const unit = s.m.deck ? '枚' : '問';
    const left = s.nums.length;
    if (s.post) return planPostRow(s);
    const where = left && s.m.deck ? `「分かる」あと${left}枚（今日 ${s.know}/${s.goal}）` : left ? `${s.m.deck ? 'カード' : '問'}${rangesText(s.nums)}${!s.m.deck && chapterOf(s.m, s.nums[0]) ? `（${esc(chapterOf(s.m, s.nums[0]))}）` : ''}` : '今日の分は済みました';
    return `<a class="qrow ${left ? '' : 'alt'}" href="#/${s.m.deck ? 'deck' : 'm'}/${s.m.id}">
      <span class="dotp"><i class="dot ${left ? 'new' : 'auto'}"></i></span>
      <span class="qmain"><b>${esc(s.m.name)}</b><small>${where}</small></span>
      <span class="badge ${left ? 's-ok' : 's-auto'}">${left ? `${left}${unit}` : '✓'}</span></a>`;
  }).join('');
}

// 新しい問題が尽きたあとの行（復習 →「分かる」へ → 自動化へ）。一問一答は、押すとその枚数でテストを始める
const POST_LABEL = { rev: '復習', know: '「分かる」へ', auto: '自動化へ' };
function planPostRow(s) {
  const m = s.m, left = s.nums.length, nums = [...s.nums].sort((a, b) => a - b);
  const where = !left ? '今日の分は済みました' : m.deck ? `${s.stage === 'rev' ? '復習' : `${POST_LABEL[s.stage]} `}あと${left}枚（今日 ${s.know}/${s.goal}）`
    : `${POST_LABEL[s.stage]} 問${rangesText(nums)}${chapterOf(m, nums[0]) ? `（${esc(chapterOf(m, nums[0]))}）` : ''}`;
  const inner = `<span class="dotp"><i class="dot ${left ? 'new' : 'auto'}"></i></span>
      <span class="qmain"><b>${esc(m.name)}</b><small>${where}</small></span>
      <span class="badge ${left ? 's-ok' : 's-auto'}">${left ? `${left}${m.deck ? '枚' : '問'}` : '✓'}</span>`;
  return left && m.deck ? `<button class="qrow" data-act="plan-study" data-m="${m.id}" data-ns="${s.nums.join(',')}">${inner}</button>`
    : `<a class="qrow ${left ? '' : 'alt'}" href="#/${m.deck ? 'deck' : 'm'}/${m.id}">${inner}</a>`;
}
// 「今日の新しい問題」の枠の中身。試験日は一言だけ。試験日の次の日からは、この計画をどうするか選ぶ（選ぶまでは何も消さない）
function planTodayBox(p, stats, ld, opt = {}) {
  const left = dBetween(today(), p.date);
  if (left === 0) return `<div style="padding:6px 2px"><b>今日は試験日だよ、頑張ってね</b></div>`;
  if (left < 0 && p.after === 'end') return '';
  if (left < 0 && p.after !== 'review') return `<div style="padding:4px 2px"><div style="margin-bottom:8px"><b>この計画どうする？</b></div>
      <div class="row" style="margin-bottom:8px"><button class="btn sm" data-act="plan-after" data-p="${p.id}" data-v="end">終了</button><button class="btn sm" data-act="plan-after" data-p="${p.id}" data-v="review">復習だけ続ける</button></div>
      <div class="row" style="flex-wrap:nowrap"><input class="inp" type="date" data-next-for="${p.id}" min="${dPlus(today(), 1)}" aria-label="次の試験日" style="flex:1;min-width:0"><button class="btn sm" data-act="plan-next" data-p="${p.id}">次の試験日を入れる</button></div></div>`;
  return LOAD && ld ? planDayCard(p, ld, opt) : planTodayRows(p, stats);
}

/* ---------- 1日の量（分の上限・復習だけの期間）----------
   計算は load.js（OrbitLoad）。ここは、教材の記録からカードの状態を読んで、今日の分・見通し・知らせを作る。
   p.lim: 1日の上限（分。なければ PLAN_LIM）、p.rr: 復習だけの期間（試験までの何割か。なければ、これまでの日数 p.buf）
   p.warnOff: 「あとで決める」を押した日（その日は知らせを出さない）
   m.spc: 一問一答の、1枚にかかった秒数の記録（テストの1画面の時間 ÷ 枚数。直近30回）
   q.fc: 続けて速く正解した回数（0〜2。2で自動化の条件を満たす。ないときは、自動化なら2・ほかは0とみなす） */
const LOAD = typeof window !== 'undefined' ? window.OrbitLoad : null;
const PLAN_LIM = 60, PLAN_RR = 0.3;
const PLAN_LIMS = [30, 45, 60, 90], PLAN_RRS = [0.2, 0.3, 0.4];
const limOf = (p) => (p.lim > 0 ? p.lim : PLAN_LIM);
const fcOf = (q) => q.fc ?? (q.status === 'auto' ? 2 : 0);
const rrText = (r) => `${Math.round(r * 10)}割`;
// 教材の1枚・1問の時間（秒）。一問一答はテストの記録、ほかの教材は「理解・自動化」にした問題の最後の時間
function matSec(m) {
  if (!LOAD) return { sec: m.deck ? 10 : 180, n: 0, measured: false };
  if (m.deck) return LOAD.secPerCard(m.spc || [], true);
  const xs = [];
  for (const n of allNums(m)) { const q = getQ(m, n); if (q.tl && (q.status === 'ok' || q.status === 'auto')) xs.push(q.tl); }
  return LOAD.secPerCard(xs, false);
}
const secText = (s) => (s < 60 ? `約${Math.round(s)}秒` : s % 60 >= 5 && s < 600 ? `約${Math.floor(s / 60)}分${Math.round(s % 60 / 10) * 10 || ''}${Math.round(s % 60 / 10) ? '秒' : ''}` : `約${Math.round(s / 60)}分`);
// 正解したときの記憶の伸び（一問一答・FSRS）。同じ状態なら覚えておく
const growCache = new Map();
function deckGrowth(q, S) {
  const f = q.fsrs;
  const key = f ? `${f.last_review}|${f.stability}|${f.difficulty}` : `${q.last}|${q.due}|${q.status}`;
  if (growCache.has(key)) return growCache.get(key);
  let g = 2.5;
  if (SRS && SRS.isReady()) {
    try { const r = SRS.preview(q, SRS.Rating.Good, new Date()); if (r && r.fsrs.stability > 0 && S > 0) g = Math.min(8, Math.max(1.3, r.fsrs.stability / S)); } catch (_) { /* 読めないときは目安 */ }
  }
  growCache.set(key, g);
  return g;
}
// はじめて「分かる」で正解したあとの記憶の安定度（一問一答は FSRS、ほかの教材は 3日）
let deckS0 = null;
function firstS(m) {
  if (!m.deck) return 3;
  if (deckS0 == null && SRS && SRS.isReady()) { try { deckS0 = SRS.preview({ status: 'new' }, SRS.Rating.Good, new Date()).fsrs.stability; } catch (_) { deckS0 = 2.5; } }
  return deckS0 || 2.5;
}
// 復習中のカードの状態（日は今日＝0 からの番号）
function cardState(m, q, exam) {
  const t = today(), lastD = q.last || t;
  let S, grow, p = LOAD.BASE_FORGET;
  if (m.deck) {
    const f = q.fsrs;
    S = f && f.stability > 0 ? f.stability : q.due && q.last ? Math.max(1, dBetween(q.last, q.due)) : q.status === 'auto' ? 30 : 1;
    if (f) p = LOAD.forgetRate(f.reps, f.lapses);
    grow = LOAD.constGrow(deckGrowth(q, S));
  } else {
    S = q.due && q.last ? Math.max(1, dBetween(q.last, q.due)) : q.status === 'auto' ? 30 : q.status === 'ok' ? 3 : 1;
    grow = LOAD.ladderGrow;
    if (q.status === 'weak') p = 0.5;
  }
  const last = -Math.max(0, dBetween(lastD, t));
  return { S, grow, p, last, due: q.due ? dBetween(t, q.due) : last + S, L: dBetween(lastD, exam) };
}

/* 今日の分と見通し。stats は planStat の結果 */
function planLoad(p, stats) {
  const t = today(), daysLeft = Math.max(0, dBetween(t, p.date));
  const limSec = limOf(p) * 60;
  const rows = [], reviews = [], news = [], fCards = [], fNews = [];
  let doneSec = 0;
  p.items.forEach((it, i) => {
    const s = stats[i], m = s.m;
    if (!m || !LOAD || s.phase === 'wait') return;
    const { sec } = matSec(m);
    const row = { it, s, m, i, sec, rev: [], neu: [], revDone: 0, neuDone: 0, carried: 0 };
    rows.push(row);
    const ex = examOf(p, it) > t ? examOf(p, it) : p.date;
    const exLeft = Math.max(0, dBetween(t, ex));
    const auto = roleOf(it).goal === 'auto';
    // 復習（自動化させたい教材だけ）
    if (auto) {
      const pull = [];
      let dueSec = 0, W = 0;
      for (const n of s.all) {
        const q = getQ(m, n);
        if (q.status === 'new') continue;
        if (q.last === t) { if (q.first !== t) { row.revDone++; doneSec += sec; } continue; } // 今日もう解いた（今日はじめての新規は、新規の済みに数える）
        const c = cardState(m, q, ex), fc = fcOf(q);
        fCards.push({ due: c.due, last: c.last, S: c.S, grow: c.grow, sec });
        if (LOAD.complete({ S: c.S, L: c.L, fc })) continue;
        const { K } = LOAD.cardLoad({ S: c.S, L: c.L, grow: c.grow, a: LOAD.FAST_NEED - fc, p: c.p });
        W += K * sec;
        if (isDueQ(m, q)) { reviews.push({ key: `${i}:${n}`, sec, P: LOAD.priority(K, exLeft) }); dueSec += sec; }
        else if (s.post) pull.push({ n, ratio: c.S / Math.max(1, c.L) });
      }
      // 新規が終わった教材は、まだ完成していないカードを試験日までにならして出す（強いカードから先に。弱いカードほど試験日の近くに残る）
      if (s.post && exLeft > 0 && pull.length) {
        const extra = Math.floor((W / exLeft - dueSec) / sec);
        pull.sort((a, b) => b.ratio - a.ratio || a.n - b.n).slice(0, Math.max(0, extra))
          .forEach(({ n }) => reviews.push({ key: `${i}:${n}`, sec, P: 0, pulled: true }));
      }
    }
    // 新規
    if (!s.post && (s.phase === 'now' || s.phase === 'redo')) {
      row.neuDone = m.deck ? s.know : s.todayN;
      doneSec += row.neuDone * sec;
      const want = m.deck ? Math.max(0, (s.goal || 0) - s.know) : s.nums.length;
      news.push({ key: i, sec, want });
    }
    if (s.left.length && s.phase !== 'finished') {
      const from = Math.max(0, dBetween(t, it.from)), to = Math.max(from, dBetween(t, s.phase === 'redo' ? s.until : it.to));
      fNews.push({ left: s.left.length, from, to, sec, S0: auto ? firstS(m) : 1e9, grow: auto ? (m.deck ? LOAD.constGrow(2.5) : LOAD.ladderGrow) : (x) => x });
    }
  });
  const a = LOAD ? LOAD.allot({ reviews, news, limitSec: Math.max(0, limSec - doneSec) }) : { rev: [], carried: [], neu: {}, used: 0 };
  for (const key of a.rev) { const [i, n] = key.split(':').map(Number); rows.find((r) => r.i === i).rev.push(n); }
  for (const key of a.carried) { const [i] = key.split(':').map(Number); rows.find((r) => r.i === i).carried++; }
  for (const r of rows) {
    const k = a.neu[r.i] || 0;
    r.neu = (r.m.deck ? r.s.left : r.s.nums).slice(0, k);
  }
  const revFrom = Math.min(daysLeft, dBetween(t, planEnd(p)) + 1);
  const fc = (limS, rf = revFrom, shift = 0) => LOAD.forecast({ cards: fCards, news: fNews.map((x) => ({ ...x, to: Math.max(x.from, x.to + shift) })), days: daysLeft, limitSec: limS, revFrom: rf });
  const forecast = LOAD && daysLeft > 0 ? fc(limSec) : null;
  return { rows, limSec, doneSec, planSec: doneSec + a.used, carried: a.carried.length, revFrom, daysLeft, forecast, fc };
}

/* 足りない時の知らせ。上げるなら何分か、割合を減らすならいくつか（どちらも、間に合うかを見通しで確かめる） */
function planWarn(p, ld) {
  const f = ld.forecast;
  if (!f || p.warnOff === today() || ld.daysLeft <= 1 || (!f.delay && !f.leftRev)) return null;
  const lim = limOf(p);
  let upLim = null;
  for (let x = Math.ceil((lim + 1) / 15) * 15; x <= 240; x += 15) { const g = ld.fc(x * 60); if (!g.delay && !g.leftRev) { upLim = x; break; } }
  const rr = p.rr || null;
  const lower = rr ? PLAN_RRS.filter((r) => r < rr - 1e-9).pop() : null;
  let rrFits = false;
  if (lower) {
    const span = dBetween(p.start, p.date), shift = Math.ceil(rr * span) - Math.ceil(lower * span);
    const g = ld.fc(ld.limSec, ld.revFrom + shift, shift);
    rrFits = !g.delay && !g.leftRev;
  }
  const end = f.newEnd == null ? null : dPlus(today(), f.newEnd - 1);
  return { delay: f.delay, leftRev: f.leftRev, end, upLim, lower, rrFits };
}
function planWarnCard(p, w) {
  if (!w) return '';
  const head = w.delay ? `このままだと新規が${w.delay}日足りない` : `このままだと復習が${w.leftRev}枚、試験日までに回りきらない`;
  const line = w.delay ? (w.end ? `今のペースだと、新規が終わるのは${mdText(w.end)}（予定は${mdText(planEnd(p))}）。` : '今の上限だと、新規が試験日までに入りきりません。') : '上限をこえた復習が、毎日少しずつ残る見込みです。';
  const btns = [
    w.upLim ? `<button class="btn block" data-act="plan-set" data-p="${p.id}" data-k="lim" data-v="${w.upLim}">1日の上限を ${w.upLim}分 にする</button>` : '',
    w.lower && w.delay ? `<button class="btn block" data-act="plan-set" data-p="${p.id}" data-k="rr" data-v="${w.lower}">復習だけの期間を ${rrText(w.lower)} にする${w.rrFits ? '' : '（これだけだと少し足りない）'}</button>` : '',
  ].filter(Boolean);
  return `<section class="card plan-warn"><b class="pw-h">${head}</b>
    <p class="mute small" style="margin:6px 0 10px">${line}${btns.length > 1 ? 'どっちで合わせる？' : btns.length ? '' : '上限を4時間にしても足りない見込みです。教材を減らすと間に合います。'}</p>
    ${btns.join('')}
    <button class="btn-link mute small" data-act="plan-warn-later" data-p="${p.id}">あとで決める</button></section>`;
}

/* 今日の分（教材ごとに 復習 → 新規）。押すと、その順に続けて出す */
function planDayRows(p, ld, compact) {
  return ld.rows.map((r) => {
    const rev = r.rev.length, neu = r.neu.length, done = r.revDone + r.neuDone, total = done + rev + neu;
    if (!total) return '';
    const left = rev + neu;
    const min = Math.max(1, Math.round((left * r.sec) / 60));
    const unit = r.m.deck ? '枚' : '問';
    return `<button type="button" class="pd-row ${left ? '' : 'done'}" data-act="plan-go" data-p="${p.id}" data-i="${r.i}" ${left ? '' : 'disabled'}>
      <span class="pd-top"><b>${esc(r.m.name)}</b><span class="pd-min">${left ? `約${min}分` : '✓'}</span></span>
      <span class="pd-mid small">${left ? `<span><i class="pd-dot rev"></i>復習 ${rev}</span><span><i class="pd-dot neu"></i>新規 ${neu}</span>` : '<span>今日の分は済みました</span>'}<span class="mute pd-cnt">今日 ${done}/${total}${unit}</span></span>
      ${compact ? '' : `<span class="pd-split"><i class="rev" style="flex:${r.revDone + rev}"></i><i class="neu" style="flex:${r.neuDone + neu}"></i></span>`}
    </button>`;
  }).join('');
}
const planLimBtn = (p, ld) => `<button type="button" class="pd-lim" data-act="plan-load" data-p="${p.id}">約${Math.round(ld.planSec / 60)}分 / 上限${limOf(p)}分 ›</button>`;
function planDayCard(p, ld, { compact = false } = {}) {
  const rows = planDayRows(p, ld, compact);
  const carried = ld.rows.filter((r) => r.carried).map((r) => `${esc(r.m.name)}の復習 あと${r.carried}${r.m.deck ? '枚' : '問'}`);
  return `${compact ? `<div class="pd-head">${planLimBtn(p, ld)}</div>` : ''}
    <div class="pd-bar"><i style="width:${Math.min(100, (ld.planSec / ld.limSec) * 100)}%"></i><b style="width:${Math.min(100, (ld.doneSec / ld.limSec) * 100)}%"></b></div>
    ${compact ? '' : '<div class="pd-legend mute small"><span><i class="pd-dot rev"></i>復習</span><span><i class="pd-dot neu"></i>新規</span></div>'}
    ${rows || '<div class="mute small" style="padding:4px 2px">今日の分はありません</div>'}
    ${carried.length ? `<p class="mute small" style="margin:8px 2px 0">${carried.join('、')}は、明日からにならして出します（忘れかけている順）</p>` : ''}`;
}

/* これからの1日の量（週ごとの平均）。上限の線と、復習だけの期間 */
function planForecastCard(p, ld) {
  const f = ld.forecast;
  if (!f || ld.daysLeft < 3) return '';
  const D = f.daily.length, nb = Math.min(8, Math.ceil(D / 7)), size = Math.ceil(D / nb);
  const bars = [];
  for (let s = 0; s < D; s += size) {
    const part = f.daily.slice(s, s + size), k = part.length;
    bars.push({ s, rev: part.reduce((a, x) => a + x.rev, 0) / k / 60, neu: part.reduce((a, x) => a + x.neu, 0) / k / 60, only: s >= ld.revFrom });
  }
  const lim = limOf(p), top = Math.max(lim * 1.15, ...bars.map((b) => b.rev + b.neu));
  const W = 320, H = 150, L = 8, B = 22, cw = (W - L * 2) / bars.length, bw = Math.min(34, cw * 0.62);
  const y = (v) => H - B - ((H - B - 14) * v) / top;
  const onlyFrom = bars.findIndex((b) => b.only);
  const g = bars.map((b, i) => {
    const x = L + cw * i + (cw - bw) / 2, tot = b.rev + b.neu;
    return `<rect class="fc-rev" x="${x}" y="${y(b.rev)}" width="${bw}" height="${Math.max(0, H - B - y(b.rev))}" rx="4"/>
      ${b.neu > 0.5 ? `<rect class="fc-neu" x="${x}" y="${y(tot)}" width="${bw}" height="${Math.max(0, y(b.rev) - y(tot))}" rx="4"/>` : ''}
      ${tot >= 1 ? `<text class="fc-v" x="${x + bw / 2}" y="${y(tot) - 4}" text-anchor="middle">${Math.round(tot)}分</text>` : ''}
      <text class="fc-x" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${mdText(dPlus(today(), b.s))}${b.only ? '〜' : ''}</text>`;
  }).join('');
  return `<section class="card"><div class="dash-h"><b>これからの1日の量</b><span class="mute small">${size === 7 ? '週' : `${size}日`}ごとの平均</span></div>
    <svg class="fc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="これからの1日の量の見通し">
      ${onlyFrom >= 0 ? `<rect class="fc-only" x="${L + cw * onlyFrom}" y="4" width="${cw * (bars.length - onlyFrom)}" height="${H - B - 2}" rx="8"/>` : ''}
      ${g}
      <line class="fc-lim" x1="${L}" x2="${W - L}" y1="${y(lim)}" y2="${y(lim)}"/>
      <text class="fc-limt" x="${L}" y="${y(lim) - 4}">上限${lim}分</text>
    </svg>
    <div class="pd-legend mute small"><span><i class="pd-dot rev"></i>復習</span><span><i class="pd-dot neu"></i>新規</span>${onlyFrom >= 0 ? '<span><i class="pd-dot only"></i>復習だけ</span>' : ''}</div>
    <p class="mute small" style="margin:6px 2px 0">新規が減ると復習がふえるけど、上限の線はこえないようにならします。</p></section>`;
}

/* 1日の量の決め方（下から出る画面） */
function planLoadHtml(p) {
  const lim = limOf(p), span = dBetween(p.start, p.date), buf = bufOf(p), end = planEnd(p);
  const custom = !PLAN_LIMS.includes(lim);
  const mats = p.items.map((it) => it.mid && find(it.mid)).filter(Boolean);
  const fr = Math.max(0, Math.min(1, dBetween(p.start, end) / Math.max(1, span)));
  return `<div class="sheet-h"><b>1日の量</b><button type="button" class="btn sm primary" data-r="done">完了</button></div>
    <div class="ld-sec"><b>1日の上限</b>
      <div class="chips" style="margin-top:8px">${PLAN_LIMS.map((x) => `<button type="button" class="chip ${x === lim ? 'on' : ''}" data-act="plan-set" data-p="${p.id}" data-k="lim" data-v="${x}">${x}分</button>`).join('')}
        <label class="chip ld-own ${custom ? 'on' : ''}">自分で <input type="number" min="5" max="600" step="5" inputmode="numeric" data-lim-for="${p.id}" value="${custom ? lim : ''}" placeholder="分" aria-label="1日の上限（分）"></label></div></div>
    <div class="ld-sec"><div class="ld-h"><b>復習だけの期間</b><span class="mute small">試験までの何割か</span></div>
      <div class="chips" style="margin-top:8px">${PLAN_RRS.map((r) => `<button type="button" class="chip ${p.rr && Math.abs(p.rr - r) < 1e-9 ? 'on' : ''}" data-act="plan-set" data-p="${p.id}" data-k="rr" data-v="${r}">${rrText(r)}</button>`).join('')}</div>
      <div class="ld-span"><span class="ld-mark small" style="left:${fr * 100}%">${mdText(end)}</span>
        <div class="ld-bar"><i class="neu" style="width:${fr * 100}%">新規と復習</i><i class="rev">復習だけ</i></div>
        <div class="ld-ends mute small"><span>${mdText(p.start)}</span><span>${mdText(p.date)} 試験</span></div></div>
      <p class="mute small" style="margin:6px 0 0">${mdText(end)}までに新規を全部入れて、そのあと約${buf}日は復習だけ${p.rr ? '' : '（計画を作ったときの日数のままです。割合を選ぶと、割り振り直します）'}</p></div>
    <div class="ld-sec"><div class="ld-h"><b>1枚・1問にかかる時間</b><span class="mute small">自動で測る</span></div>
      ${mats.map((m) => { const t = matSec(m); return `<div class="ld-row"><span>${esc(m.name)}</span><span class="ld-t"><b>${secText(t.sec)}</b><small class="mute">${t.measured ? '測った' : t.n ? 'まだ少ない' : '目安'}</small></span></div>`; }).join('')}
      <p class="mute small" style="margin:8px 0 0">解いた時間のまん中の値で数えます。一問一答は1枚に1分をこえた時（よそ見など）は数えません。記録が3つより少ないうちは目安（一問一答 10秒・問題 3分）を使います。</p></div>`;
}
function planLoadSheet(p) {
  const o = document.createElement('div');
  o.className = 'modal sheet';
  o.id = 'plan-load-sheet';
  o.innerHTML = `<div class="modal-box sheet-box" role="dialog" aria-modal="true" aria-label="1日の量">${planLoadHtml(p)}</div>`;
  o.addEventListener('click', (e) => {
    if (e.target !== o && !e.target.closest('[data-r="done"]')) return;
    o.remove(); route();
  });
  document.body.appendChild(o);
  o.querySelector('[data-r="done"]').focus();
}
// 上限・割合を変える（知らせのボタンと、決め方の画面から）
function planSet(p, k, v) {
  if (k === 'lim') { const x = Math.round(+v); if (!(x >= 5 && x <= 600)) return; p.lim = x; }
  if (k === 'rr') { const r = +v; if (!(r > 0 && r < 1)) return; p.rr = r; planLayout(p); }
  save();
  const box = document.querySelector('#plan-load-sheet .sheet-box');
  if (box) box.innerHTML = planLoadHtml(p);
  route();
}

// やさしいお知らせ: 1日の量が多い
function planAdvice(p, stats) {
  const out = [];
  const q = stats.reduce((a, s) => a + (s.m && !s.m.deck ? s.perDay : 0), 0);
  if (q > 40) out.push(`問題は1日 ${q}問のペースです。教材を絞ると、1冊ずつ仕上げられます。`);
  return out.map((x) => `<div class="warn" style="margin:0">${x}</div>`).join('');
}

function planView(id) {
  const p = (id && findPlan(id)) || activePlan() || plans()[0];
  if (!p) {
    return render({ title: '計画', tab: 'plan', body: `<section class="card empty"><h2>試験日から逆算して計画する</h2>
      <p class="mute small">試験日と使う教材を選ぶと、教材ごとのやる期間を割り振って、毎日「今日の分」（復習と新しい問題）を1日の上限の中で出します。</p>
      <div class="row center"><a class="btn primary" href="#/plan/new">AIで作る</a><a class="btn" href="#/plan/manual">自分で入力する</a></div></section>` });
  }
  // 以前の版は未理解も「やった」に数えていたので、覚えておいた数（base）が今の「やった」より多ければ合わせる
  for (const it of p.items) if (it.mid && it.base > planCounts(it).done) it.base = planCounts(it).done;
  const stats = p.items.map((it) => planStat(p, it));
  const t = today(), left = dBetween(t, p.date);
  const sum = stats.reduce((a, s) => a + s.total, 0) || 1;
  const done = stats.reduce((a, s) => a + s.done, 0);
  const autoItems = p.items.map((it, i) => ({ it, s: stats[i] })).filter(({ it }) => roleOf(it).goal === 'auto');
  const autoSum = autoItems.reduce((a, x) => a + x.s.total, 0) || 1, auto = autoItems.reduce((a, x) => a + x.s.auto, 0);
  const aim = p.items.reduce((a, it, i) => a + planAim(it, stats[i].total, t), 0) / sum;
  const inBuf = t > planEnd(p);
  const ld = LOAD ? planLoad(p, stats) : null;
  const todayRows = planTodayBox(p, stats, ld);
  const others = plans().filter((x) => x.id !== p.id);
  const body = `
    ${others.length ? `<div class="chips">${plans().map((x) => `<a class="chip ${x.id === p.id ? 'on' : ''}" href="#/plan/${x.id}">${esc(x.name)}</a>`).join('')}<button type="button" class="chip chip-order" data-act="plan-order" aria-label="計画のボタンを並べ替える">↑↓</button></div>` : ''}
    <section class="card dash-hero plan-hero">
      <div class="knob"><div class="knob-in"><b>${Math.max(0, left)}</b><span>${left > 0 ? '日後が試験' : left === 0 ? '今日が試験' : '試験は終わりました'}</span></div></div>
      <div class="dash-side"><div class="mute small plan-name">${esc(p.name)}</div><div class="mute small">試験 ${mdY(p.date)}</div>
        <div class="dash-msg">${inBuf ? '復習だけの期間です。上限の中でならして出します' : t < p.start ? `${mdY(p.start)} から始まります` : `${mdY(p.date)} までに自動化`}</div>
        <div class="prow"><span class="mute small">やった</span><div class="pbar"><i class="done" style="width:${(done / sum) * 100}%"></i><u style="left:${aim * 100}%" title="今日の目安"></u></div><span class="small">${Math.round((done / sum) * 100)}%</span></div>
        <div class="prow"><span class="mute small">自動化</span>${miniBar(auto, autoSum, 'auto')}<span class="small">${Math.round((auto / autoSum) * 100)}%</span></div>
      </div>
    </section>
    ${todayRows ? `<section class="card dash-queue plan-day"><div class="dash-h"><b>今日の分</b>${ld && (left > 0 || p.after === 'review') ? planLimBtn(p, ld) : ''}</div>${todayRows}</section>` : ''}
    ${ld ? planWarnCard(p, planWarn(p, ld)) + planForecastCard(p, ld) : ''}
    ${p.notes && p.notes.length ? `<details class="card plan-memo"><summary class="small"><b>AIのメモ</b><span class="mute">（${p.notes.length}）</span></summary><ul class="plan-notes mute small">${p.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
    <section class="card"><div class="dash-h"><b>試験日に満月へ</b><span class="mute small">月ごとの予定の進み具合</span></div>${planMoons(p, stats)}</section>
    <section class="card"><div class="dash-h"><b>ロードマップ</b><span class="mute small">${mdY(p.start)}〜${mdY(p.date)}　<a class="link-sm" href="#/plan/road/${p.id}">編集</a></span></div>${planTimeline(p, stats)}
      <div class="tl-legend mute small"><span><i class="lg-done"></i>やった</span><span><i class="lg-todo"></i>これから</span><span><i class="lg-ph"></i>まだ入れていない教材</span><span><i class="lg-today"></i>今日</span></div>
      <details class="plan-how"><summary class="mute small">見かた</summary><p class="mute small" style="margin:4px 0 0">濃い部分がやった分（理解・自動化まで行った分。未理解は入りません）です。「毎日」の教材は最初から最後まで毎日。ほかは教科ごとに基礎 → 演習 → 応用 → 実戦の順に重ね、教科どうしは並行して進めます。最後の${bufOf(p)}日は新しい問題を入れない、復習だけの期間です。点線の枠は、まだアプリに入れていない教材（過去問など）です。教材を入れたら、下の教科のカードで「つなぐ」を押すと、ふつうのバーになります。</p></details></section>
    ${planAdvice(p, stats)}
    <div class="section-head"><span class="section-title">教材ごと</span><a class="link-sm" href="#/plan/edit/${p.id}">計画を直す</a></div>
    ${planSubjs(p).map((subj) => `<section class="card plan-list"><div class="dash-h"><b>${esc(subj || 'そのほか')}</b></div>${p.items.map((it, i) => ((it.subj || '') === subj ? planItemRow(p, it, stats[i]) : '')).join('')}</section>`).join('')}
    <div class="add-row"><a class="btn" href="#/plan/new">＋ 別の試験の計画を作る</a></div>`;
  render({ title: '計画', tab: 'plan', body });
}

function planForm(p) {
  const isNew = !p;
  const it0 = (mid) => p && p.items.find((x) => x.mid === mid);
  const phs = p ? p.items.filter((x) => !x.mid) : [];
  const roleSel = (name, v) => `<select class="inp" name="${name}">${ROLE_ORDER.map((k) => `<option value="${k}" ${k === v ? 'selected' : ''}>${ROLES[k].name}</option>`).join('')}</select>`;
  const subjIn = (name, v) => `<input class="inp" name="${name}" list="plan-subjs" placeholder="教科" value="${esc(v || '')}">`;
  const mats = state.materials.filter((m) => m.count);
  const phRows = [...phs, {}, {}].map((x, i) => `<div class="plan-row">
      <div class="field-row plan-ph"><input class="inp" name="ph_name_${i}" placeholder="例: 過去問 5年分" value="${esc(x.name || '')}">
      <input class="inp" name="ph_count_${i}" type="number" min="1" placeholder="問題数" value="${esc(x.count || '')}"></div>
      <div class="field-row plan-sub">${subjIn(`ph_subj_${i}`, x.subj)}${roleSel(`ph_role_${i}`, x.role || 'past')}</div></div>`).join('');
  const body = `<form class="card" data-form="plan" ${p ? `data-p="${p.id}"` : ''}>
    <label>試験の名前</label><input class="inp" name="name" required placeholder="例: 共通テスト 英語" value="${esc(p ? p.name : '')}">
    <div class="field-row"><div style="flex:1"><label>試験日</label><input class="inp" type="date" name="date" required value="${p ? p.date : ''}"></div>
      <div style="flex:1"><label>始める日</label><input class="inp" type="date" name="start" required value="${p ? p.start : today()}"></div></div>
    <div class="field-row"><div style="flex:1"><label>復習だけの期間（試験までの何割か）</label>
      <select class="inp" name="rr">${p && !p.rr ? `<option value="keep" selected>今のまま（${bufOf(p)}日）</option>` : ''}${PLAN_RRS.map((r) => `<option value="${r}" ${(p ? p.rr : PLAN_RR) === r ? 'selected' : ''}>${rrText(r)}</option>`).join('')}</select></div>
      <div style="flex:1"><label>1日の上限（分）</label><input class="inp" type="number" name="lim" min="5" max="600" step="5" inputmode="numeric" value="${p ? limOf(p) : PLAN_LIM}"></div></div>
    <label style="margin-top:14px">使う教材</label>
    <p class="mute small" style="margin:2px 0 6px">教材は少なくて大丈夫です。教科と役割ごとに1冊を、仕上げるまで回すのがおすすめです。</p>
    <datalist id="plan-subjs">${SUBJ_HINTS.map((x) => `<option value="${x}">`).join('')}</datalist>
    ${mats.length ? mats.map((m) => `<div class="plan-row"><label class="plan-check"><input type="checkbox" name="use_${m.id}" ${isNew || it0(m.id) ? 'checked' : ''}> <span>${esc(m.name)}<small class="mute"> ${m.count}${m.deck ? '枚' : '問'}</small></span></label>
      <div class="field-row plan-sub">${subjIn(`subj_${m.id}`, it0(m.id) ? it0(m.id).subj : guessSubj(m))}${roleSel(`role_${m.id}`, it0(m.id) ? it0(m.id).role : guessRole(m))}</div></div>`).join('') : '<div class="mute small">まだ教材がありません。下の「あとで入れる教材」だけでも作れます。</div>'}
    <details class="plan-roles"><summary class="mute small">役割の選び方</summary><ul class="mute small">${ROLE_ORDER.map((k) => `<li><b>${ROLES[k].name}</b>　${ROLES[k].note}</li>`).join('')}</ul></details>
    <label style="margin-top:14px">あとで入れる教材</label>
    <p class="mute small" style="margin:2px 0 6px">まだ手元にない教材は、名前とだいたいの問題数だけ入れておけます。入れたら計画の画面で「つなぐ」を押します。</p>
    ${phRows}
    <p class="mute small" style="margin:10px 0 0">期間は教科ごとに、役割の順に自動で割り振ります。教科どうしは並行して進みます。${isNew ? '' : '保存すると、期間は割り振り直されます。'}</p>
    <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">${isNew ? '計画を作る' : '保存'}</button>
      ${p ? `<button class="btn danger" type="button" data-act="plan-del" data-p="${p.id}">この計画を削除</button>` : ''}</div>
  </form>`;
  render({ title: isNew ? '自分で入力する' : '計画を直す', back: p ? `/plan/${p.id}` : '/plan/new', body });
}

function planSubmit(f, d) {
  const old = f.dataset.p ? findPlan(f.dataset.p) : null;
  if (!d.date || !d.start || d.start >= d.date) { toast('始める日は、試験日より前にしてください'); return; }
  const items = [];
  for (const m of state.materials) {
    if (!d[`use_${m.id}`]) continue;
    const ex = old && old.items.find((x) => x.mid === m.id);
    items.push({ ...(ex ? { wt: ex.wt, begin: ex.begin, date: ex.date, range: ex.range, base: ex.base, fixed: ex.fixed, from: ex.from, to: ex.to } : {}), id: ex ? ex.id : uid(), mid: m.id, name: m.name, count: m.count, subj: clip(d[`subj_${m.id}`], 20), role: d[`role_${m.id}`] || guessRole(m) });
  }
  for (let i = 0; d[`ph_name_${i}`] !== undefined; i++) {
    const name = clip(d[`ph_name_${i}`], 60);
    if (!name) continue;
    const ex = old && old.items.find((x) => !x.mid && x.name === name);
    items.push({ ...(ex ? { wt: ex.wt, begin: ex.begin, date: ex.date, fixed: ex.fixed, from: ex.from, to: ex.to } : {}), id: ex ? ex.id : uid(), mid: null, name, count: Math.max(1, +d[`ph_count_${i}`] || 1), subj: clip(d[`ph_subj_${i}`], 20), role: d[`ph_role_${i}`] || 'drill' });
  }
  if (!items.length) { toast('教材を1つ以上選んでください'); return; }
  const p = old || { id: uid() };
  if (old && old.date !== d.date) delete p.after; // 試験日を直したら、試験のあとの選択はやり直し
  const lim = Math.round(+d.lim);
  Object.assign(p, { name: clip(d.name, 60) || '試験', date: d.date, start: d.start, lim: lim >= 5 && lim <= 600 ? lim : limOf(p), items });
  if (d.rr !== 'keep') p.rr = PLAN_RRS.includes(+d.rr) ? +d.rr : PLAN_RR; // 「今のまま」は、作ったときの日数（p.buf）のまま
  for (const it of items) if (it.date && it.date > p.date) it.date = ''; // 教科の試験日は、計画の試験日より後にしない
  planLayout(p);
  if (!old) plans().push(p);
  save(); go(`/plan/${p.id}`);
}

function planHomeCard() {
  const p = activePlan();
  if (!p) return '';
  const stats = p.items.map((it) => planStat(p, it));
  const ld = LOAD ? planLoad(p, stats) : null;
  const rows = planTodayBox(p, stats, ld, { compact: true });
  return `<section class="card dash-queue plan-home"><div class="dash-h"><b>${esc(p.name)}まで あと${dBetween(today(), p.date)}日</b><a class="link-sm" href="#/plan/${p.id}">計画</a></div>
    ${rows || `<div class="mute small" style="padding:4px 2px">${today() > planEnd(p) ? '復習だけの期間です' : '今日の分はありません'}</div>`}</section>`;
}

const planActs = {
  'plan-load'(el) { const p = findPlan(el.dataset.p); if (p) planLoadSheet(p); },
  'plan-set'(el) { const p = findPlan(el.dataset.p); if (p) planSet(p, el.dataset.k, el.dataset.v); },
  'plan-warn-later'(el) { const p = findPlan(el.dataset.p); if (!p) return; p.warnOff = today(); save(); route(); },
  // 今日の分（教材ごと）: 復習 → 新規 の順に続けて出す
  'plan-go'(el) {
    const p = findPlan(el.dataset.p); if (!p) return;
    const stats = p.items.map((it) => planStat(p, it));
    const row = planLoad(p, stats).rows.find((r) => r.i === +el.dataset.i);
    if (!row) return;
    const ids = [...row.rev, ...row.neu];
    if (!ids.length) return;
    if (row.m.deck) { dkStart(row.m, ids, ui.dk.size, row.rev.length); go(`/deck/${row.m.id}`); }
    else startPractice(ids.map((n) => ({ mid: row.m.id, n })), `/plan/${p.id}`);
  },
  'plan-study'(el) {
    const m = find(el.dataset.m), ids = String(el.dataset.ns || '').split(',').map(Number).filter((n) => n > 0);
    if (!m || !ids.length) return;
    dkStart(m, ids, ui.dk.size); go(`/deck/${m.id}`);
  },
  'plan-after'(el) {
    const p = findPlan(el.dataset.p); if (!p) return;
    p.after = el.dataset.v === 'review' ? 'review' : 'end';
    save(); toast(p.after === 'review' ? '復習だけ続けます' : 'この計画を終わりにしました'); route();
  },
  'plan-next'(el) {
    const p = findPlan(el.dataset.p), inp = document.querySelector(`input[data-next-for="${el.dataset.p}"]`);
    const d = inp && inp.value;
    if (!p) return;
    if (!d || d <= today()) { toast('次の試験日は、明日より後の日を選んでください'); return; }
    p.date = d; delete p.after;
    for (const it of p.items) if (it.date && it.date <= today()) it.date = ''; // 終わった教科の試験日は外して、新しい試験日までにする
    planLayout(p); save(); toast(`${mdY(d)} まで続けます`); route();
  },
  'plan-link'(el) {
    const p = findPlan(el.dataset.p), it = p && p.items.find((x) => x.id === el.dataset.i);
    const sel = document.querySelector(`select[data-link-for="${el.dataset.i}"]`);
    const m = sel && find(sel.value);
    if (!it || !m) { toast('つなぐ教材を選んでください'); return; }
    it.mid = m.id; it.name = m.name; it.count = m.count; it.base = planCounts(it).done;
    save(); toast(`「${m.name}」とつなぎました`); route();
  },
  async 'plan-del'(el) {
    const p = findPlan(el.dataset.p);
    if (!p || !(await ask(`「${p.name}」の計画を削除しますか？（教材と判定は消えません）`))) return;
    state.plans = plans().filter((x) => x.id !== p.id); save(); go('/plan');
  },
};

/* ---------- 計画をAIで作る ----------
   プロンプトに、アプリに入っている教材の一覧（番号・名前・問題数）を入れておく。
   AIは最初の返事で質問をまとめて聞き、答えを受けて JSON を1回だけ出す。
   AIが決めるのは「どの教材を・何の教科・どの役割で使うか」と、ヒント（長め/短め・始める日・教科の試験日・範囲）だけ。
   期間の日付は planLayout が計算する（AIは日付の計算を間違えやすく、遅れたときの組み直しも同じルールでやりたいので） */
const planMats = () => state.materials.filter((m) => m.count);
const planPrompt = () => `あなたは学習アプリ「Moon Orbit」で、試験に向けた勉強の計画を作る手伝いをします。今日は ${today()} です。

## 進め方
1. 最初の返事では、下の「質問」を、そのまま番号つきでまとめて聞いてください。ほかのことは書かないでください。
2. 相手が答えたら、下の形式のJSONを、\`\`\`json で始まるコードブロック1つにまとめて、1回だけ出力してください（コピーしやすいように、必ずコードブロックにする）。コードブロックの外に説明文は書かないでください。
   試験日がまったく分からないときだけ、1回だけ聞き返してかまいません。ほかの分からないところは、ふつうの考え方で決めてください。
3. 期間の日付（いつからいつまで）は決めないでください。アプリが計算します。あなたが決めるのは、教材の仕分けと、ヒントだけです。

## 質問（このまま聞く）
計画を作るために、次のことを教えてください。分からないところは空欄で大丈夫です。
1. 何のための勉強ですか？（例：大学受験、資格、定期テスト）
2. 試験日はいつですか？ 科目ごとにちがえば、それぞれ教えてください（例：1/16、数学は1/17）
3. 受ける科目・分野は？ テスト範囲表や要項の写真を送ってもOKです
4. 下の教材のうち、使うのはどれですか？（番号で。全部なら「全部」）これから使う予定の教材があれば、名前とだいたいの問題数も
5. 得意な科目・苦手な科目は？
6. ほかに伝えたい事情はありますか？（例：部活が8月まで、夏休みに集中したい）

## 教材の一覧（アプリに入っているもの）
${planMats().map((m, i) => { const c = counts(m, allNums(m)); return `${i + 1}. ${m.name}（${m.count}${m.deck ? '枚・一問一答' : `問・${m.kind}`}・やった${c.ok + c.auto}・自動化${c.auto}）`; }).join('\n') || '（まだありません）'}

## JSONの形式
\`\`\`json
{
  "plan": { "name": "試験の名前（例: 共通テスト）", "type": "exam", "date": "YYYY-MM-DD", "start": "YYYY-MM-DD" },
  "items": [
    { "material": 1, "material_name": "一覧の教材名", "subj": "英語", "role": "daily", "weight": "normal", "begin": "", "date": "", "range": "" },
    { "material": null, "name": "これから使う教材の名前（例: 英語 過去問 5年分）", "count": 10, "subj": "英語", "role": "past", "weight": "normal", "begin": "", "date": "" }
  ],
  "notes": ["計画で工夫したこと（例: 数学が苦手とのことなので、数学の基礎を長めにしました）"]
}
\`\`\`

## 決まり
- type: 大学受験は exam、資格・検定は license、定期テストは term、そのほかは other。
- plan.date: 仕上げたい日。試験日が科目ごとにちがうときは、いちばん早い日（最初の試験日までに全部仕上げたいため）。plan.start: 始める日（指定がなければ今日）。年も必ず書く。
- material: 一覧の番号。一覧にない教材は material を null にして、name と count（だいたいの問題数）を書く。使わない教材は items に入れない。
- subj: 教科（英語・数学・国語・理科・社会など）。資格では分野の名前。
- role: daily（単語・用語・漢字・一問一答など、毎日少しずつ最後まで）、base（基礎・入門）、drill（演習・標準）、adv（応用・難しめ）、past（過去問・模試・長文など、1回やりきるもの）。
- weight: その教材にかける期間の長さのヒント。long（長め）、normal、short（短め）。苦手な科目の基礎は long、得意な科目は short など。
- begin: その教材を始めるのを遅らせたいときだけ、始める日（例: 部活が終わる日の翌日）。ふだんは空。
- date: その科目の試験日が plan.date とちがうときだけ（定期テストなど）。ふだんは空。
- range: 教材の一部だけが範囲のときだけ、問題番号で（例: "1-30"）。定期テストの範囲など。ふだんは空。
- 一覧の「やった」は理解か自動化まで行った数（未理解は入れない）、「自動化」は身についた数。ほとんど終わっている教材は、次の役割の教材に時間を回すなど、進み具合も考える（期間はアプリが残りの量から計算する）。
- notes: 計画で工夫したことを、短く3つまで。
- 出力はJSONのコードブロック1つだけにする。`;

const PLAN_WT = { long: 1.5, short: 0.6 };
const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !isNaN(dOf(v));
function parsePlanAi(text) {
  const j = extractJson(text);
  if (!j || !j.plan || !Array.isArray(j.items)) return { error: 'JSONを読み取れませんでした。AIの返事のJSONを、最初の { から最後の } まで全部貼り付けてください。ChatGPTなら、コードの右上の「コピー」を使うと確実です。' };
  const cut = extractJson.cut;
  const pl = j.plan;
  if (!isYmd(pl.date)) return { error: '試験日（plan.date）が読み取れませんでした。AIに「試験日を YYYY-MM-DD で入れて」と頼んでください。' };
  const start = isYmd(pl.start) && pl.start < pl.date ? (pl.start < today() ? today() : pl.start) : today();
  if (start >= pl.date) return { error: '試験日が今日より前になっています。試験日を確かめてください。' };
  const type = PLAN_TYPES[pl.type] ? pl.type : 'other';
  const mats = planMats(), used = new Set(), warns = [];
  if (cut) warns.push('貼り付けたJSONが途中で切れていたので、読めたところまで使いました。教材が足りなければ、AIの返事を全部コピーし直してください。');
  const items = [];
  for (const x of j.items.slice(0, 60)) {
    if (!x || typeof x !== 'object') continue;
    const role = ROLES[x.role] ? x.role : 'drill';
    const hint = {
      wt: PLAN_WT[x.weight] || 1,
      begin: isYmd(x.begin) && x.begin > start && x.begin < pl.date ? x.begin : '',
      date: isYmd(x.date) && x.date > start && x.date <= pl.date ? x.date : '',
    };
    if (x.material != null && x.material !== '') {
      // 番号で探し、名前が合わなければ名前で探す（教材を入れ替えたあとに貼ったときのため）
      let m = mats[+x.material - 1];
      if (x.material_name && (!m || normName(m.name) !== normName(x.material_name))) m = mats.find((y) => normName(y.name) === normName(x.material_name)) || m;
      if (!m) { warns.push(`教材の番号 ${esc(x.material)} が見つかりませんでした`); continue; }
      if (used.has(m.id)) continue;
      used.add(m.id);
      const range = x.range && parseRange(x.range, m.count).length ? clip(x.range, 60) : '';
      items.push({ id: uid(), mid: m.id, name: m.name, count: m.count, subj: clip(x.subj, 20), role, range, ...hint });
    } else {
      const name = clip(x.name, 60);
      if (!name) continue;
      items.push({ id: uid(), mid: null, name, count: Math.max(1, Math.min(9999, Math.round(+x.count) || 10)), subj: clip(x.subj, 20), role, ...hint });
    }
  }
  if (!items.length) return { error: '使う教材が1つも入っていませんでした。' };
  const p = { id: uid(), name: clip(pl.name, 60) || '試験', type, buf: PLAN_TYPES[type].buf, rr: PLAN_RR, date: pl.date, start, items,
    notes: (Array.isArray(j.notes) ? j.notes : []).map((v) => clip(v, 120)).filter(Boolean).slice(0, 3) };
  planLayout(p);
  return { plan: p, warns };
}

function planPreview(r) {
  if (!r) return '';
  if (r.error) return `<div class="warn">${esc(r.error)}</div>`;
  const p = r.plan;
  const subjs = planSubjs(p);
  return `<section class="card plan-preview">
    <div class="panel-title" style="font-size:15px">この内容で作ります</div>
    <div class="mute small" style="margin-top:4px">${esc(p.name)} ・ ${PLAN_TYPES[p.type].name} ・ 試験 ${p.date.replace(/-/g, '/')} ・ ${mdText(p.start)} から ・ 復習だけ ${bufOf(p)}日</div>
    ${p.notes.length ? `<ul class="plan-notes small">${p.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${r.warns.map((x) => `<div class="warn">${x}</div>`).join('')}
    ${subjs.map((subj) => `<div class="plan-subj" style="margin:12px 0 4px">${esc(subj || 'そのほか')}</div>
      ${p.items.filter((it) => (it.subj || '') === subj).map((it) => `<div class="pv-row ${it.mid ? '' : 'ph'}">
        <span class="badge s-new">${esc(roleOf(it).short)}</span>
        <span class="pv-main"><b>${esc(it.name)}</b><small class="mute">${mdText(it.from)}〜${mdText(it.to)}${it.mid ? '' : ` ・ あとで入れる（約${it.count}問）`}${it.range ? ` ・ 範囲 問${esc(it.range)}` : ''}${it.wt > 1 ? ' ・ 長め' : it.wt < 1 ? ' ・ 短め' : ''}${it.date ? ` ・ 試験 ${mdText(it.date)}` : ''}</small></span></div>`).join('')}`).join('')}
    <p class="mute small" style="margin:10px 0 0">期間はアプリが計算しています。作ったあと「計画を直す」で、教科や役割を変えられます。</p>
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="plan-create">この内容で作る</button></div>
  </section>`;
}

function planAiView() {
  ui.planAi = ui.planAi || { text: '', result: null };
  const r = ui.planAi.result;
  const body = `
    <section class="card">
      <div class="panel-title" style="font-size:15px">① プロンプトをコピー</div>
      <p class="mute small" style="margin:4px 0 10px">今入っている教材の一覧（${planMats().length}冊）が、プロンプトに入っています。教材を先に入れておくと、計画に組み込めます。</p>
      <button class="btn primary" data-act="plan-copy">プロンプトをコピー</button>
      <details style="margin-top:10px"><summary class="mute small">プロンプトの中身を見る</summary><textarea id="plan-prompt" class="ai-prompt" readonly>${esc(planPrompt())}</textarea></details>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">② AIの質問にまとめて答える</div>
      <p class="mute small" style="margin:4px 0 0">ChatGPT・Claude・GeminiなどのAIアプリに貼って送ると、AIが6つの質問をまとめて聞いてきます。番号をつけて、まとめて答えてください。分からないところは空欄で大丈夫です。テスト範囲表や要項の写真を一緒に送ってもOKです。</p>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">③ AIの最後の返事を貼り付け</div>
      <textarea id="plan-ai-input" style="margin-top:8px;min-height:120px" placeholder="AIの返事（JSON）をそのまま全部貼り付け">${esc(ui.planAi.text)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn" data-act="plan-parse">読み取る</button></div>
      <p class="mute small" style="margin:8px 0 0">AIが決めるのは、教材の仕分けとヒント（長め・短め・始める日など）だけです。日付の割り振りはアプリが計算します。</p>
    </section>
    ${planPreview(r)}
    <a class="btn block" href="#/plan/manual"><span style="display:block;text-align:center">自分で入力する<span style="display:block;font-size:11.5px;font-weight:400;opacity:.75;margin-top:2px">試験日・教材・役割を、自分で選んで作る</span></span></a>`;
  render({ title: 'AIで計画を作る', back: '/plan', body });
}

Object.assign(planActs, {
  async 'plan-copy'() {
    try { await navigator.clipboard.writeText(planPrompt()); toast('プロンプトをコピーしました'); }
    catch (e) {
      const d = document.querySelector('#plan-prompt')?.closest('details'); if (d) d.open = true;
      const t = document.getElementById('plan-prompt'); if (t) { t.focus(); t.select(); }
      toast('自動でコピーできませんでした。表示した文章を選んでコピーしてください');
    }
  },
  'plan-parse'() {
    ui.planAi.text = document.getElementById('plan-ai-input').value;
    ui.planAi.result = parsePlanAi(ui.planAi.text);
    route();
    setTimeout(() => document.querySelector('.plan-preview, main .warn')?.scrollIntoView({ behavior: 'smooth' }), 50);
  },
  'plan-create'() {
    const r = ui.planAi && ui.planAi.result;
    if (!r || !r.plan) return;
    plans().push(r.plan); save();
    ui.planAi = { text: '', result: null };
    go(`/plan/${r.plan.id}`);
  },
});

/* ロードマップの編集: バーをスライドして期間を動かす。両はしをつまむと長さが変わる。
   動かしたバーは fixed になり、計画を直しても自動の割り振りで上書きしない */
function planRoadView(p) {
  if (!p) return planView();
  const span = Math.max(1, dBetween(p.start, p.date) + 1);
  const pct = (d) => (Math.min(span, Math.max(0, dBetween(p.start, d))) / span) * 100;
  const ticks = [];
  const d = dOf(p.start); d.setDate(1); d.setMonth(d.getMonth() + 1);
  while (ymd(d) < p.date) { ticks.push(ymd(d)); d.setMonth(d.getMonth() + 1); }
  const t = today(), pe = planEnd(p);
  const rows = planSubjs(p).map((subj) => `<div class="re-subj">${esc(subj || 'そのほか')}</div>${p.items.map((it) => {
    if ((it.subj || '') !== subj) return '';
    const m = it.mid ? find(it.mid) : null;
    return `<div class="re-row"><div class="re-bar ${m ? '' : 'ph'} ${it.fixed ? 'fixed' : ''}" data-i="${it.id}" style="left:${pct(it.from)}%;width:${pct(dPlus(it.to, 1)) - pct(it.from)}%">
      <i class="re-h l" data-h="l"></i><span class="re-t"><b>${esc(m ? m.name : it.name)}</b><small>${mdText(it.from)}〜${mdText(it.to)}</small></span><i class="re-h r" data-h="r"></i></div></div>`;
  }).join('')}`).join('');
  const body = `<section class="card">
    <p class="mute small" style="margin:0 0 10px">バーを左右に<b>スライド</b>すると、期間がずれます。バーの<b>両はし</b>をつまむと、長さが変わります。動かしたバーは、計画を直しても自動では変わりません。</p>
    <div class="re" data-p="${p.id}" data-start="${p.start}" data-end="${p.date}">
      <div class="re-head">${ticks.map((s) => `<span style="left:${pct(s)}%">${+s.slice(5, 7)}月</span>`).join('')}</div>
      <div class="re-body">
        <div class="re-buf" style="left:${pct(pe)}%"></div>
        ${ticks.map((s) => `<i class="re-tick" style="left:${pct(s)}%"></i>`).join('')}
        ${t >= p.start && t <= p.date ? `<i class="re-today" style="left:${pct(t)}%"></i>` : ''}
        ${rows}
      </div>
    </div>
    <div class="tl-legend mute small"><span><i class="lg-today"></i>今日</span><span><i class="lg-ph"></i>まだ入れていない教材</span><span>右の帯は復習だけの期間</span></div>
  </section>
  <div class="row" style="margin-top:4px"><a class="btn primary" href="#/plan/${p.id}">完了</a><button class="btn" data-act="plan-road-reset" data-p="${p.id}">自動の割り振りに戻す</button></div>`;
  render({ title: 'ロードマップを編集', back: `/plan/${p.id}`, tab: 'plan', body });
}
Object.assign(planActs, {
  async 'plan-road-reset'(el) {
    const p = findPlan(el.dataset.p);
    if (!p || !(await ask('手で動かした期間を、自動の割り振りに戻しますか？', '戻す'))) return;
    for (const it of p.items) delete it.fixed;
    planLayout(p); save(); toast('自動の割り振りに戻しました'); route();
  },
});
let roadDrag = null;
document.addEventListener('pointerdown', (e) => {
  const bar = e.target.closest && e.target.closest('.re-bar');
  if (!bar) return;
  const box = bar.closest('.re'), p = findPlan(box.dataset.p), it = p && p.items.find((x) => x.id === bar.dataset.i);
  if (!it) return;
  e.preventDefault();
  bar.setPointerCapture(e.pointerId);
  const span = Math.max(1, dBetween(p.start, p.date) + 1);
  roadDrag = { bar, p, it, mode: e.target.dataset.h || 'move', x0: e.clientX, w: box.querySelector('.re-body').getBoundingClientRect().width, span, from: it.from, to: it.to };
  bar.classList.add('drag');
});
document.addEventListener('pointermove', (e) => {
  const r = roadDrag;
  if (!r) return;
  const dd = Math.round(((e.clientX - r.x0) / r.w) * r.span);
  const lo = r.p.start, hi = examOf(r.p, r.it);
  let from = r.from, to = r.to;
  if (r.mode === 'move') {
    const len = dBetween(r.from, r.to);
    from = dPlus(r.from, dd); if (from < lo) from = lo;
    to = dPlus(from, len); if (to > hi) { to = hi; from = dPlus(hi, -len); if (from < lo) from = lo; }
  } else if (r.mode === 'l') { from = dPlus(r.from, dd); if (from < lo) from = lo; if (from > to) from = to; }
  else { to = dPlus(r.to, dd); if (to > hi) to = hi; if (to < from) to = from; }
  r.nf = from; r.nt = to;
  const pct = (d) => (Math.min(r.span, Math.max(0, dBetween(r.p.start, d))) / r.span) * 100;
  r.bar.style.left = `${pct(from)}%`; r.bar.style.width = `${pct(dPlus(to, 1)) - pct(from)}%`;
  r.bar.querySelector('small').textContent = `${mdText(from)}〜${mdText(to)}`;
});
const roadUp = () => {
  const r = roadDrag;
  if (!r) return;
  roadDrag = null;
  r.bar.classList.remove('drag');
  if (!r.nf || (r.nf === r.it.from && r.nt === r.it.to)) return;
  r.it.from = r.nf; r.it.to = r.nt; r.it.fixed = true;
  r.bar.classList.add('fixed');
  save();
};
document.addEventListener('pointerup', roadUp);
document.addEventListener('pointercancel', roadUp);

/* ---------- 課題モード ----------
   大学の課題（レポート・小論文・発表・プリントなど）を、締切から逆算して進める。
   本文はWordなどアプリの外で書く。アプリが持つのは、課題の内容・締切と、「今どの工程か」だけ。
   工程は「この工程が終わった」で次へ進める（stage = 終わった工程の数）。日付の目安は遅れ具合を出すためだけ。
   1回で出せる課題（そのほか）は工程なしで、提出だけ。
   state.tasks = [{ id, type, name, course, due, created, prompt, ask, len, cond, ai, stage, doneAt, flow? }]
   flow = 自分で決めた工程 [{ label, date, w? }]（date は空なら自動で割り振る）。ないときは種類のひな形の工程を使う
   （q, claim, sources, outline, aiLog, aiTool, result, next は以前の版の入力欄。画面には出さないが、保存データは消さずに残す） */
const TASK_TYPES = {
  report: {
    name: 'レポート', note: '問いを立てて、資料を根拠に主張する',
    steps: [['ask', '課題文を読んで、何を書くか決める', 1], ['src', '資料を集めて読む', 3], ['outline', '構成を考えて、書き始める', 2], ['write', '書いて、提出前に見直す', 4]],
    review: ['主張は1つで、序論と結論で同じことを言っているか', '根拠（資料）のない段落がないか（感想になっていないか）', '引用と参考文献リストが1対1で対応しているか'],
  },
  essay: {
    name: '小論文・論述', note: '主張と理由を、決まった型で書く',
    steps: [['ask', '課題文を読んで、何を書くか決める', 1], ['outline', '主張・理由・具体例を組み立てる', 1], ['write', '書いて、提出前に見直す', 3]],
    review: ['最初に主張を言っているか', '理由と具体例が「だから・なぜなら」でつながっているか'],
  },
  summary: {
    name: '報告・要約', note: '実験・調査・文献の内容をまとめる',
    steps: [['ask', '課題文を読んで、何をまとめるか決める', 1], ['src', '資料・データを整理する', 3], ['outline', '構成を考えて、書き始める', 1], ['write', '書いて、提出前に見直す', 4]],
    review: ['事実（結果・要約）と自分の考えを分けて書いているか', '引用と参考文献リストが1対1で対応しているか'],
  },
  present: {
    name: '発表・プレゼン', note: 'ゼミの担当・グループ発表・レジュメ',
    steps: [['ask', '課題と担当範囲を確かめる', 1], ['src', '資料を集める', 2], ['outline', '構成を考える', 1], ['write', 'スライド・レジュメを作って、通しで練習する', 4]],
    review: ['最初に結論を言っているか', '通しで計って時間内に収まるか', 'スライド・レジュメに出典を書いたか'],
  },
  other: {
    name: 'そのほかの課題', note: 'リアクションペーパー・プリント・語学の予習など',
    steps: [], review: [],
  },
};
const COMMON_REVIEW = ['課題文が聞いていることに答えているか', '字数・書式・提出方法が条件どおりか'];
const TASK_ASKS = ['', '説明する（定義・仕組み）', '論じる（自分の意見を根拠つきで）', '比較する（共通点・相違点）', '分析・考察する（理由・原因）', '要約する', '報告する（実験・調査）', 'その他'];
const TASK_AI = { '?': 'まだ確認していない', no: '使ってはいけない', note: '使ったら明記すれば使える', ok: '使ってよい' };
const ttype = (t) => TASK_TYPES[t.type] || TASK_TYPES.other;

// 前の作り（種類が8つ・資料の欄が3つ・条件が2欄）のデータを、今の形に寄せる
function fixTask(t) {
  if (!TASK_TYPES[t.type]) t.type = 'other';
  t.sources = (t.sources || []).map((s) => (s.memo !== undefined ? s
    : { id: s.id, ref: s.ref || null, cite: s.cite || '', memo: [s.quote, s.use].filter((v) => (v || '').trim()).join('\n'), checked: !!s.checked }));
  if (t.cond === undefined) t.cond = [t.format, t.submit].filter((v) => (v || '').trim()).join('・');
  for (const k of ['steps', 'checks', 'self', 'format', 'submit', 'aiRule']) delete t[k];
  t.outline = (t.outline || []).map(({ src, ...o }) => o);
  t.aiLog = (t.aiLog || []).map(({ how, ...x }) => x);
  return t;
}
let tasksFixedFor = null; // 読み込み直したデータにも一度だけ fixTask をかける
const tasks = () => {
  if (!state.tasks) state.tasks = [];
  if (tasksFixedFor !== state) { state.tasks.forEach(fixTask); tasksFixedFor = state; }
  return state.tasks;
};
const findTask = (id) => tasks().find((t) => t.id === id);

function newTask(d) {
  const type = TASK_TYPES[d.type] ? d.type : 'other';
  return {
    id: uid(), type, name: clip(d.name, 80) || TASK_TYPES[type].name, course: clip(d.course, 60), due: d.due || '', created: today(),
    prompt: String(d.prompt || ''), ask: '', len: '', cond: '', ai: '?', aiTool: '',
    q: '', claim: '', sources: [], aiLog: [], result: '', next: '', doneAt: null, outline: [], stage: 0,
    ...flowFromText(d.flow),
  };
}
// 追加画面で1行に1つ書いた過程を、課題の工程（flow）にする。何も書いていなければ付けない（種類のひな形を使う）
function flowFromText(v) {
  if (typeof v !== 'string') return {};
  const lines = v.split('\n').map((x) => clip(x.replace(/^\s*(\d+[.．、)）]|[・\-*])\s*/, ''), 80)).filter(Boolean).slice(0, 30);
  return lines.length ? { flow: lines.map((label) => ({ label, date: '' })) } : {};
}

// 作った日から締切までを、段階の重みで割り振る。段階ごとの「ここまでに」の日付を返す
// 自分で決めた工程（t.flow）があれば、種類のひな形の代わりに使う
const hasFlow = (t) => Array.isArray(t.flow);
function taskPlan(t) {
  if (hasFlow(t)) return flowPlan(t);
  const steps = ttype(t).steps;
  if (!steps.length) return [];
  const total = steps.reduce((a, x) => a + x[2], 0);
  const start = new Date((t.created || today()) + 'T00:00:00');
  const span = t.due ? Math.max(0, Math.round((new Date(t.due + 'T00:00:00') - start) / 864e5)) : 0;
  let cum = 0;
  return steps.map(([k, label, w]) => {
    cum += w;
    let date = null;
    if (t.due) { const d = new Date(start); d.setDate(d.getDate() + Math.round((span * cum) / total)); date = ymd(d); }
    return { k, label, date };
  });
}
// 日付を入れた工程はその日。空いた工程は、前の日付（なければ作った日）から次の日付（なければ締切）までを重みで割り振る
function flowPlan(t) {
  const out = t.flow.map((x, i) => ({ k: `f${i}`, label: (x.label || '').trim() || `工程${i + 1}`, date: x.date || null, set: !!x.date, w: x.w > 0 ? x.w : 1 }));
  let i = 0;
  while (i < out.length) {
    if (out[i].date) { i += 1; continue; }
    let j = i;
    while (j < out.length && !out[j].date) j += 1;
    const from = i > 0 ? out[i - 1].date : (t.created || today());
    const to = j < out.length ? out[j].date : t.due;
    if (to) {
      const a = new Date(from + 'T00:00:00');
      const span = Math.max(0, Math.round((new Date(to + 'T00:00:00') - a) / 864e5));
      const total = out.slice(i, j).reduce((n, x) => n + x.w, 0) + (j < out.length ? out[j].w : 0);
      let cum = 0;
      for (let k = i; k < j; k += 1) {
        cum += out[k].w;
        const d = new Date(a); d.setDate(d.getDate() + Math.round((span * cum) / total)); out[k].date = ymd(d);
      }
    }
    i = j;
  }
  return out;
}
// 工程は「この工程が終わった」を押して次へ進める。stage は終わった工程の数。目安の日付は遅れ具合を見るためだけに使う
const taskStage = (t) => Math.max(0, Math.min(t.stage || 0, taskPlan(t).length));
function taskNext(t) {
  if (t.doneAt) return null;
  const plan = taskPlan(t);
  if (!plan.length) return { label: '提出する', date: t.due || null };
  const st = taskStage(t);
  if (st >= plan.length) return { label: '提出する', date: t.due || null };
  return { label: plan[st].label, date: plan[st].date };
}
function dueLeft(t) {
  if (!t.due) return '締切未設定';
  const d = -daysAgo(t.due);
  return d < 0 ? `締切を${-d}日過ぎています` : d === 0 ? '今日が締切' : d === 1 ? '明日が締切' : `締切まであと${d}日`;
}
const mdText = (s) => (s ? `${+s.slice(5, 7)}/${+s.slice(8, 10)}` : '');
const openTasks = () => tasks().filter((t) => !t.doneAt).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
const nextLine = (t) => {
  const n = taskNext(t);
  if (!n) return '';
  const late = n.date && n.date < today();
  return `${late ? '遅れ気味：' : '次：'}${esc(n.label)}${n.date && n.label !== '提出する' ? `（目安 ${mdText(n.date)}）` : ''}`;
};
/* ホームのカード: 進行中の課題を締切の近い順に、次にやることと一緒に出す */
function taskHomeCard() {
  const list = openTasks();
  if (!list.length) return '';
  const rows = list.slice(0, 3).map((t) => `<a class="qrow alt" href="#/t/${t.id}">
      <span class="qmain"><b>${esc(t.name)}</b><small>${t.course ? `${esc(t.course)} ・ ` : ''}${dueLeft(t)}</small><small>${nextLine(t)}</small></span></a>`).join('');
  return `<section class="card dash-queue task-home">
    <div class="dash-h"><b>課題</b><a class="link-sm" href="#/tasks">${list.length > 3 ? `ほか${list.length - 3}件・` : ''}一覧</a></div>${rows}</section>`;
}

/* 課題ごとの進み具合: 段階ごとの目安日が過ぎたら塗る（日程の目安であって、手でチェックはしない）＋提出 */
function taskSegs(t) {
  const names = { ask: '課題文', src: '資料', outline: '構成', write: '執筆' };
  const st = taskStage(t);
  const short = (v) => (v.length > 5 ? `${v.slice(0, 4)}…` : v);
  return [...taskPlan(t).map((x, i) => ({ label: names[x.k] || short(x.label), on: !!t.doneAt || i < st })),
    { label: '提出', on: !!t.doneAt }];
}
const segBar = (t) => {
  const segs = taskSegs(t);
  return `<div class="segbar">${segs.map((x) => `<i class="${x.on ? 'on' : ''}"></i>`).join('')}</div>
    <div class="seglab">${segs.map((x) => `<span class="${x.on ? 'on' : ''}">${x.label}</span>`).join('')}</div>`;
};
const daysTo = (s) => (s ? -daysAgo(s) : null);
const isLate = (t) => !t.doneAt && !!t.due && t.due < today();

/* 課題のダッシュボード: いちばん近い締切・数字・14日の締切カレンダー */
function taskDashboard() {
  const open = openTasks();
  const withDue = open.filter((t) => t.due);
  const near = withDue[0];
  const d0 = near ? daysTo(near.due) : null;
  const week = withDue.filter((t) => { const d = daysTo(t.due); return d >= 0 && d <= 6; }).length;
  const late = open.filter(isLate).length;
  const doneN = tasks().filter((t) => t.doneAt).length;
  const knob = near
    ? `<b>${d0 < 0 ? '!' : d0}</b><span>${d0 < 0 ? '締切すぎ' : d0 === 0 ? '今日が締切' : '日後が締切'}</span>`
    : `<b>${open.length}</b><span>進行中</span>`;
  const hero = `<section class="card dash-hero">
      <div class="knob"><div class="knob-in">${knob}</div></div>
      <div class="dash-side"><div class="mute small">${near ? `いちばん近い締切 ${mdText(near.due)}` : '締切の入った課題はありません'}</div>
        ${near ? `<div class="dash-msg">${esc(near.name)}</div><div class="mute small">${near.course ? `${esc(near.course)} ・ ` : ''}${nextLine(near)}</div>
          <a class="btn primary" href="#/t/${near.id}">開く</a>` : `<div class="dash-msg">${open.length ? '締切を入れると、ここに出ます' : '課題を追加しましょう'}</div>`}</div>
    </section>`;
  const kpis = `<section class="kpis">
      <div class="kpi"><span class="mute small">進行中</span><b>${open.length}</b></div>
      <div class="kpi"><span class="mute small">7日以内が締切</span><b>${week}</b></div>
      <div class="kpi"><span class="mute small">締切すぎ</span><b>${late}</b></div>
      <div class="kpi"><span class="mute small">提出済み</span><b>${doneN}</b></div>
    </section>`;
  // これから14日。締切のある日は、その日の課題を開ける
  const names = '日月火水木金土';
  const cells = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i);
    const key = ymd(d);
    const due = withDue.filter((t) => t.due === key);
    const inner = `<span class="cw">${i === 0 ? '今日' : names[d.getDay()]}</span><span class="cd">${d.getDate()}</span>
      <span class="cdots">${due.slice(0, 3).map(() => '<i></i>').join('')}</span>`;
    const cls = `cal-day ${due.length ? 'has' : ''} ${d.getDay() === 0 || d.getDay() === 6 ? 'we' : ''}`;
    return due.length ? `<a class="${cls}" href="#/t/${due[0].id}" title="${esc(due.map((t) => t.name).join('、'))}">${inner}</a>` : `<div class="${cls}">${inner}</div>`;
  }).join('');
  const past = withDue.filter((t) => daysTo(t.due) < 0).length;
  const later = withDue.filter((t) => daysTo(t.due) > 13).length;
  const cal = `<section class="card dash-week dash-cal">
      <div class="dash-h"><b>これから2週間の締切</b><span class="mute small">${[past ? `締切すぎ ${past}` : '', later ? `それより先 ${later}` : ''].filter(Boolean).join('・')}</span></div>
      <div class="cal">${cells}</div>
    </section>`;
  return `<div class="dash">${hero}${kpis}${cal}</div>`;
}

function tasksView() {
  const f = ui.taskF || 'open';
  const all = tasks();
  const done = all.filter((t) => t.doneAt);
  const list = f === 'done' ? done.sort((a, b) => b.doneAt.localeCompare(a.doneAt)) : openTasks();
  const card = (t) => `<a class="card mat" href="#/t/${t.id}">
      <div class="mat-head"><div><div class="mat-name">${esc(t.name)}</div>
        <div class="mute small">${esc(ttype(t).name)}${t.course ? ` ・ ${esc(t.course)}` : ''}</div></div>
        ${t.doneAt ? `<span class="badge s-new">提出 ${mdText(t.doneAt)}</span>` : t.due ? `<span class="pill ${isLate(t) ? '' : 'soft'}">${mdText(t.due)}</span>` : ''}</div>
      ${t.doneAt ? '' : segBar(t)}
      <div class="mute small" style="margin-top:6px">${t.doneAt ? '提出済み' : `${dueLeft(t)} ・ ${nextLine(t)}`}</div></a>`;
  const body = `${f === 'open' && all.length ? taskDashboard() : ''}
    <nav class="tabs"><a href="#/tasks" data-act="task-f" data-v="open" class="${f === 'open' ? 'on' : ''}">進行中 ${openTasks().length}</a>
      <a href="#/tasks" data-act="task-f" data-v="done" class="${f === 'done' ? 'on' : ''}">提出済み ${done.length}</a></nav>
    ${list.length ? `<div class="mats">${list.map(card).join('')}</div>` : `<section class="card empty"><h2>${f === 'done' ? '提出済みの課題はまだありません' : '進行中の課題はありません'}</h2>
      <p>レポート・発表・プリントなど、大学の課題を締切から逆算して進めます。本文はWordなどで書き、ここでは書く前の準備をします。</p>
      ${f === 'open' && !all.length ? '<div class="row center"><button class="btn" data-act="task-sample">サンプルを入れる</button></div>' : ''}</section>`}
    <div class="add-row"><a class="btn primary" href="#/tasks/ai">AIでまとめて追加</a><a class="btn" href="#/tasks/new">＋ 1件ずつ追加</a></div>`;
  render({ title: '課題', tab: 'tasks', body });
}

function taskForm() {
  const body = `<a class="card ai-entry" href="#/tasks/ai"><div><div class="mat-name">AIでまとめて追加</div>
      <div class="mute small">シラバスや課題一覧をAIに読ませて、締切・条件ごと一度に追加</div></div><span class="ai-arrow">›</span></a>
  <section class="card"><form data-form="task-new">
    <input type="hidden" name="type" value="other">
    <label>課題名</label><input class="inp" name="name" placeholder="例: 期末レポート「〇〇について論ぜよ」" required>
    <label class="due-label">締切・試験日</label>${dueBox('name="due"', '', today())}
    <div class="row due-quick">${[[7, '1週間後'], [14, '2週間後'], [30, '1か月後']].map(([n, v]) => `<button type="button" class="chip" data-act="due-quick" data-d="${n}">${v}</button>`).join('')}</div>
    <label class="flow-label">提出までの過程（1行に1つ、自由に書く）</label>
    <textarea name="flow" class="flow-in" style="min-height:130px" placeholder="例:
資料を集める
構成を考える
下書きを書く
見直して提出"></textarea>
    <p class="mute small" style="margin:4px 0 0">書いた順に、課題の画面のタイムラインの工程になります。空でも追加できて、あとから足せます</p>
    <div class="mute small" style="margin-top:8px">書くのが面倒なら、流れを差し込めます</div>
    <div class="row due-quick">${['report', 'essay', 'summary', 'present'].map((k) => `<button type="button" class="chip" data-act="flow-tpl" data-v="${k}">＋ ${esc(TASK_TYPES[k].name)}の流れ</button>`).join('')}</div>
    <label>授業名（任意）</label><input class="inp" name="course" placeholder="例: 社会学概論">
    <label>課題文（任意・あとで貼ってもOK）</label>
    <textarea name="prompt" style="min-height:110px" placeholder="シラバスや課題の指示をそのまま貼り付け"></textarea>
    <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">追加する</button></div>
  </form></section>`;
  render({ title: '課題を追加', back: '/tasks', body });
}

// 入力欄: data-tf=欄の名前、data-t=課題ID
const tf = (t, k, extra = '') => `data-tf="${k}" data-t="${t.id}" ${extra}`;
const fold = (key, title, open, inner, sub = '') => `<details class="card fold" data-fold="${key}" ${open ? 'open' : ''}>
  <summary class="panel-title" style="font-size:15px">${title}${sub ? `<span class="mute small fold-sub">${sub}</span>` : ''}</summary>${inner}</details>`;

/* 締切の欄: 空のときもiPhoneで枠が見えるように、日付の入力は透明にして枠の上に重ねる */
const WEEK = '日月火水木金土';
const dayLabel = (v) => `${+v.slice(5, 7)}月${+v.slice(8, 10)}日（${WEEK[new Date(v + 'T00:00:00').getDay()]}）`;
const dueLeftShort = (v) => { const d = daysTo(v); return d < 0 ? `${-d}日すぎ` : d === 0 ? '今日' : `あと${d}日`; };
const dueBox = (attrs, v, min = '') => `<label class="due-box ${v ? 'set' : ''}"><span class="due-ic" aria-hidden="true"></span>
  <span class="due-txt">${v ? dayLabel(v) : '日付を選ぶ'}</span><span class="due-left">${v ? dueLeftShort(v) : '未設定'}</span>
  <input type="date" ${attrs} value="${esc(v)}" ${min ? `min="${min}"` : ''} aria-label="締切・試験日"></label>`;
function updateDueBox(inp) {
  const box = inp.closest('.due-box'); if (!box) return;
  const v = inp.value;
  box.classList.toggle('set', !!v);
  box.querySelector('.due-txt').textContent = v ? dayLabel(v) : '日付を選ぶ';
  box.querySelector('.due-left').textContent = v ? dueLeftShort(v) : '未設定';
}

/* 提出までの過程（タイムライン）: 工程の名前と日付をその場で書き換え、足し、消せる。最後は締切 */
function flowSection(t) {
  const plan = taskPlan(t);
  const st = taskStage(t);
  const fl = (i, k) => `data-fl="${k}" data-fi="${i}" data-t="${t.id}"`;
  const rows = plan.map((x, i) => {
    const cls = t.doneAt || i < st ? 'done' : i === st ? 'now' : '';
    return `<div class="tl-row ${cls}"><span class="tl-dot">${cls === 'done' ? '✓' : ''}</span><div class="tl-box">
      <input class="tl-name" ${fl(i, 'label')} value="${esc(hasFlow(t) ? (t.flow[i].label || '') : x.label)}" placeholder="やることを書く（例: 〇〇まで読む）" aria-label="工程${i + 1}">
      <label class="tl-date ${x.set ? 'set' : ''}"><span>${x.date ? `${x.set ? '' : '目安 '}${mdText(x.date)}` : '日付'}</span><input type="date" ${fl(i, 'date')} value="${x.set ? esc(x.date) : ''}" aria-label="工程${i + 1}の日付"></label>
      <button class="tl-del" data-act="flow-del" data-fi="${i}" data-t="${t.id}" aria-label="工程${i + 1}を消す">×</button></div></div>`;
  }).join('');
  return `<section class="card">
    <div class="row" style="justify-content:space-between"><div class="panel-title" style="font-size:15px">提出までの過程</div><span class="mute small">名前と日付をタップで変更</span></div>
    <div class="tl">${rows}</div>
    <button class="btn block tl-add" data-act="flow-add" data-t="${t.id}">＋ 工程を足す</button>
    <p class="mute small" style="margin:8px 0 0">日付を入れない工程は、締切までに自動で割り振ります。日付が過ぎた工程は「遅れ気味」と出るので、日付を入れ直せば組み直せます</p>
    ${hasFlow(t) && ttype(t).steps.length ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="flow-reset" data-t="${t.id}">種類のひな形に戻す</button></div>` : ''}
  </section>`;
}
// 書き換えたとき、まだ自分の工程がなければ、種類のひな形を写してから直す
function ensureFlow(t) {
  if (!hasFlow(t)) t.flow = ttype(t).steps.map(([, label, w]) => ({ label, date: '', w }));
  return t.flow;
}
function saveFlowField(el) {
  const t = findTask(el.dataset.t); if (!t) return;
  const x = ensureFlow(t)[+el.dataset.fi]; if (!x) return;
  if (el.dataset.fl === 'label') x.label = clip(el.value, 80); else x.date = el.value || '';
  save();
}

// 課題の画面（見るだけ）: 今やること → 提出までの過程 → 課題文と条件の枠。直すのは右上の「編集」から別の画面で
function taskNowCard(t) {
  const tt = ttype(t);
  const kick = `<div class="mute small">${esc(tt.name)}${t.course ? ` ・ ${esc(t.course)}` : ''}</div>`;
  if (t.doneAt) {
    return `<section class="card">${kick}<div class="tv-label">提出ずみ</div><div class="tv-big">${mdText(t.doneAt)} に提出しました</div>
      <div class="row" style="margin-top:10px"><button class="btn sm" data-act="task-undone" data-t="${t.id}">提出を取り消す</button></div></section>`;
  }
  const plan = taskPlan(t), n = plan.length, st = taskStage(t);
  const cur = st < n ? plan[st] : null;
  const last = !n || st >= n - 1; // 最後の工程（工程がなければ最初から）は、ボタンが「提出した」になる
  let sub = '';
  if (cur && cur.date) {
    const d = daysTo(cur.date);
    sub = `${cur.set ? '' : '目安 '}${dayLabel(cur.date)}まで ・ ${d < 0 ? `<b class="tv-late">${-d}日遅れ気味</b>` : d === 0 ? '今日まで' : `あと${d}日`}`;
  } else if (!cur) sub = t.due ? `締切 ${dayLabel(t.due)} ・ ${dueLeftShort(t.due)}` : '締切は未設定';
  const btn = last
    ? `<button class="btn primary block tv-btn" data-act="task-done" data-t="${t.id}">提出した</button>`
    : `<button class="btn primary block tv-btn" data-act="task-step" data-t="${t.id}">終わった、次へ</button>
       <div class="mute small tv-hint">最後の工程では、このボタンが「提出した」になる</div>`;
  const bar = n ? `<div class="tv-bar">${plan.map((_, i) => `<i class="${i < st ? 'on' : ''}"></i>`).join('')}</div>
    <div class="row" style="justify-content:space-between"><span class="mute small">${st} / ${n} 終わった</span>
    ${st > 0 ? `<button class="chip-link tv-back" data-act="task-step-back" data-t="${t.id}">ひとつ前に戻す</button>` : ''}</div>` : '';
  return `<section class="card">${kick}
    <div class="tv-label">今やること</div>
    <div class="tv-big">${cur ? esc(cur.label) : '提出する'}</div>
    ${sub ? `<div class="mute small">${sub}</div>` : ''}
    ${btn}${bar}</section>`;
}
function taskFlowCard(t) {
  const plan = taskPlan(t), st = taskStage(t);
  if (!plan.length) {
    return `<section class="card"><div class="panel-title" style="font-size:15px">提出までの過程</div>
      <p class="mute small" style="margin:0">工程はまだありません。右上の「編集」から足せます</p></section>`;
  }
  const rows = plan.map((x, i) => {
    const cls = t.doneAt || i < st ? 'done' : i === st ? 'now' : '';
    const late = !cls.includes('done') && x.date && x.date < today();
    const date = cls === 'done' ? '済' : x.date ? `${late ? '遅れ気味 ' : x.set ? '' : '目安 '}${mdText(x.date)}` : '';
    return `<div class="tv-row ${cls}"><span class="tv-dot">${cls === 'done' ? '✓' : ''}</span><span class="tv-name">${esc(x.label)}</span>
      ${cls === 'now' ? '<span class="tv-now">今ここ</span>' : ''}<span class="tv-date ${late ? 'late' : ''}">${date}</span></div>`;
  }).join('');
  return `<section class="card"><div class="panel-title" style="font-size:15px">提出までの過程</div><div class="tv-tl">${rows}</div></section>`;
}
function taskInfoCard(t) {
  const light = t.type === 'other';
  const strip = t.due
    ? `<div class="tv-strip"><span>${dayLabel(t.due)}締切</span><b>${dueLeftShort(t.due)}</b></div>`
    : `<div class="tv-strip none"><span>締切は未設定</span><a href="#/t/${t.id}/edit">入れる</a></div>`;
  const rows = light ? [] : [
    ['求められていること', t.ask], ['字数・分量', t.len], ['書式・提出方法', t.cond], ['生成AI', t.ai && t.ai !== '?' ? TASK_AI[t.ai] : ''],
  ];
  return `<section class="card"><div class="tv-frame">${strip}
    <div class="tv-cap">${light ? '課題の内容・メモ' : '課題文'}</div>
    <div class="tv-prompt">${t.prompt.trim() ? esc(t.prompt) : '<span class="mute">まだ書いていません。右上の「編集」から書けます</span>'}</div>
    ${rows.length ? `<div class="tv-dl">${rows.map(([k, v]) => `<div><span>${k}</span><b class="${v ? '' : 'mute'}">${v ? esc(v) : '未設定'}</b></div>`).join('')}</div>` : ''}
  </div></section>`;
}
function taskView(t) {
  const body = `${taskNowCard(t)}${taskFlowCard(t)}${taskInfoCard(t)}`;
  render({ title: t.name, back: '/tasks', body, actions: `<a class="btn sm" href="#/t/${t.id}/edit">編集</a>` });
}
// 編集の画面: 課題文と条件・締切・工程・種類・削除をまとめて直す
function taskEditView(t) {
  const light = t.type === 'other';
  const full = light ? '' : `
    <label>何を求められているか</label>
    <select ${tf(t, 'ask', 'data-rr="1"')}>${TASK_ASKS.map((a) => `<option value="${esc(a)}" ${t.ask === a ? 'selected' : ''}>${a || '選ぶ'}</option>`).join('')}</select>
    <p class="mute small" style="margin:4px 0 0">問いの言葉（説明せよ・論ぜよ・比較せよ）で書くことが変わります。ここを外すと、詳しく書いても点になりません。</p>
    <label>字数・分量</label><input class="inp" ${tf(t, 'len')} value="${esc(t.len)}" placeholder="例: 2000字 / 10分">
    <label>書式・提出方法</label><input class="inp" ${tf(t, 'cond')} value="${esc(t.cond)}" placeholder="例: Word・A4・Moodleに提出">
    <label>生成AIの扱い（シラバスや先生の指示）</label>
    <select ${tf(t, 'ai', 'data-rr="1"')}>${Object.entries(TASK_AI).map(([k, v]) => `<option value="${k}" ${t.ai === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
  const body = `<section class="card">
    <div class="panel-title" style="font-size:15px">課題文と条件</div>
    <label style="margin-top:0">課題名</label><input class="inp" ${tf(t, 'name')} value="${esc(t.name)}">
    <label>授業名</label><input class="inp" ${tf(t, 'course')} value="${esc(t.course || '')}" placeholder="例: 社会学概論">
    <label class="due-label">締切・試験日</label>${dueBox(tf(t, 'due', 'data-rr="1"'), t.due)}
    <label>${light ? '課題の内容・メモ' : '課題文'}</label><textarea ${tf(t, 'prompt')} style="min-height:110px" placeholder="${light ? '範囲・指示・提出方法など' : 'シラバスや課題の指示をそのまま貼り付け'}">${esc(t.prompt)}</textarea>
    ${full}
  </section>${flowSection(t)}${footer(t)}`;
  render({ title: `${t.name}を編集`, back: `/t/${t.id}`, body, actions: `<a class="btn sm primary" href="#/t/${t.id}">完了</a>` });
}
const footer = (t) => `<div class="row grow"><button class="btn" data-act="task-type" data-t="${t.id}">種類を変える</button>
  <button class="btn danger" data-act="task-del" data-t="${t.id}">削除</button></div>`;

// 描き直しても、開いていた折りたたみとスクロール位置をそのままにする
function rerender() {
  const open = [...document.querySelectorAll('details[data-fold]')].map((d) => [d.dataset.fold, d.open]);
  const y = window.scrollY;
  route();
  open.forEach(([k, v]) => { const d = document.querySelector(`details[data-fold="${k}"]`); if (d) d.open = v; });
  window.scrollTo(0, y);
}
function saveTaskField(el) {
  const t = findTask(el.dataset.t); if (!t) return;
  const k = el.dataset.tf;
  t[k] = el.value;
  save();
}

const taskActs = {
  'task-f'(el) { ui.taskF = el.dataset.v; route(); },
  'task-done'(el) { const t = findTask(el.dataset.t); t.doneAt = today(); t.stage = taskPlan(t).length; save(); toast('おつかれさま！提出を記録しました'); rerender(); },
  'task-step'(el) { const t = findTask(el.dataset.t); t.stage = taskStage(t) + 1; save(); rerender(); },
  'task-step-back'(el) { const t = findTask(el.dataset.t); t.stage = Math.max(0, taskStage(t) - 1); save(); rerender(); },
  'task-undone'(el) { const t = findTask(el.dataset.t); t.doneAt = null; save(); rerender(); },
  'flow-tpl'(el) {
    const f = el.closest('form'); const k = el.dataset.v; if (!f || !TASK_TYPES[k]) return;
    const ta = f.querySelector('textarea[name=flow]');
    const add = TASK_TYPES[k].steps.map((x) => x[1]).join('\n');
    ta.value = ta.value.trim() ? `${ta.value.replace(/\s+$/, '')}\n${add}` : add;
    f.querySelector('input[name=type]').value = k; // 差し込んだ流れの種類にする（見直しリストなどが付く）
  },
  'due-quick'(el) {
    const inp = el.closest('form')?.querySelector('.due-box input[type=date]'); if (!inp) return;
    const d = new Date(); d.setDate(d.getDate() + +el.dataset.d); inp.value = ymd(d); updateDueBox(inp);
  },
  'flow-add'(el) {
    const t = findTask(el.dataset.t); ensureFlow(t).push({ label: '', date: '' }); save(); rerender();
    const all = document.querySelectorAll('.tl-name'); if (all.length) all[all.length - 1].focus();
  },
  'flow-del'(el) {
    const t = findTask(el.dataset.t); const i = +el.dataset.fi;
    ensureFlow(t).splice(i, 1);
    if (i < (t.stage || 0)) t.stage = Math.max(0, t.stage - 1);
    save(); rerender();
  },
  async 'flow-reset'(el) {
    const t = findTask(el.dataset.t);
    if (!(await ask('自分で書いた工程を消して、種類のひな形に戻しますか？'))) return;
    delete t.flow; save(); rerender();
  },
  'task-type'(el) {
    const t = findTask(el.dataset.t);
    const o = document.createElement('div');
    o.className = 'modal';
    o.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true"><p>種類を選んでください。書いた内容は残ります。</p>
      <div class="type-list">${Object.entries(TASK_TYPES).map(([k, v]) => `<button class="btn block ${k === t.type ? 'primary' : ''}" data-v="${k}" style="margin-top:6px">${esc(v.name)}</button>`).join('')}</div>
      <div class="row" style="margin-top:10px"><button class="btn block" data-v="">キャンセル</button></div></div>`;
    o.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b && e.target !== o) return;
      o.remove();
      const k = b && b.dataset.v;
      if (!k || !TASK_TYPES[k]) return;
      t.type = k;
      save(); rerender();
    });
    document.body.appendChild(o);
  },
  async 'task-del'(el) {
    const t = findTask(el.dataset.t);
    if (!(await ask(`「${t.name}」を削除しますか？`))) return;
    state.tasks = tasks().filter((x) => x.id !== t.id); save(); go('/tasks');
  },
};

/* ---------- 課題をAIでまとめて追加 ----------
   シラバスや課題一覧をAIアプリに自分で送り、返ってきたJSONを貼り付けて課題を一括で作る。
   AIに埋めてもらうのは「条件」だけ。問い・主張・構成・資料は自分で考えるところなので作らせない。 */
const TASK_AI_PROMPT = `あなたは学習アプリの「課題」データ作成を手伝います。
添付・貼り付けたシラバスや課題の案内を読み、出てくる課題（レポート・小論文・発表・リアクションペーパー・小テスト・提出物など）を、下の形式のJSONだけで出力してください。説明文は不要です。

## 形式
\`\`\`json
{
  "tasks": [
    {
      "type": "report",
      "name": "課題名（例: 期末レポート）",
      "course": "授業名",
      "due": "2027-01-20",
      "when": "日付以外で書かれた締切（例: 第15回の授業まで）",
      "prompt": "課題の指示文。書かれているとおりに写す",
      "ask": "論じる",
      "len": "2000字",
      "cond": "書式・提出方法（例: Word・Moodleに提出）",
      "ai": "?"
    }
  ]
}
\`\`\`

## ルール
- type は次のどれか。report（レポート）、essay（小論文・論述）、summary（実験・調査・文献の報告や要約）、present（発表・プレゼン・レジュメ）、other（リアクションペーパー・小テスト・プリント・語学の予習、教科書を見て解く添削課題や視聴報告など、それ以外）。
- due は、日付がはっきり書かれているときだけ書く。年も書かれていれば「YYYY-MM-DD」、月と日だけなら「MM-DD」。日付が書かれていなければ空文字にして、「第15回まで」「授業内」などは when に書く。日付を推測しない。
- ask は、課題文が求めていることを次から1つ選ぶ。説明する、論じる、比較する、分析・考察する、要約する、報告する、その他。はっきりしなければ空文字にする。
- ai は生成AIの扱い。シラバスや案内に「使ってはいけない」とあれば "no"、「使ったら明記する」なら "note"、「使ってよい」なら "ok"。何も書かれていなければ必ず "?" にする。書かれていないことから判断しない。
- prompt・len・cond は書かれていることだけを写す。なければ空文字にする。
- 課題の答え・主張・構成・参考文献は書かない。
- 同じ課題を2回書かない。毎回の授業で出る同じ種類の提出物（毎回のリアクションペーパーなど）は1件にまとめ、when に「毎回」と書く。
- 進捗の画面で完了しているもの（100%・完了・提出済みで採点待ちなど）は出さない。まだ出していないものだけを書く。
- 同じ授業の同じ種類で、残りが何本もあるときは1件にまとめ、課題名に「残り○本」と書く（例: 化学基礎 視聴報告（残り2本））。
- 出力はJSONのコードブロック1つだけにする。`;

const TASK_ASK_KEYS = [['説明', 1], ['論', 2], ['比較', 3], ['分析', 4], ['考察', 4], ['要約', 5], ['報告', 6], ['その他', 7]];
// 「MM-DD」は、今日から見て次に来る日付にする（過ぎて30日以内なら今年のまま）
function aiDue(v) {
  const s = String(v || '').normalize('NFKC').trim().replace(/[/.年月]/g, '-').replace(/日$/, '');
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y, guessed = false;
  if (m) y = +m[1];
  else {
    m = s.match(/^(\d{1,2})-(\d{1,2})$/);
    if (!m) return { due: '', guessed: false };
    m = [null, null, m[1], m[2]];
    const now = new Date();
    y = now.getFullYear();
    const d = new Date(y, +m[2] - 1, +m[3]);
    if ((now - d) / 864e5 > 30) y++;
    guessed = true;
  }
  const d = new Date(y, +m[2] - 1, +m[3]);
  if (d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return { due: '', guessed: false };
  return { due: ymd(d), guessed };
}
function parseTaskAi(text) {
  const j = extractJson(text);
  const list = j && (Array.isArray(j.tasks) ? j.tasks : null);
  if (!list || !list.length) return { error: 'JSONを読み取れませんでした。AIの返答をそのまま全部貼り付けてください。' };
  const rows = list.slice(0, 60).map((x, i) => {
    const type = TASK_TYPES[x.type] ? x.type
      : /発表|プレゼン|レジュメ/.test(x.type || '') ? 'present' : /論述|小論/.test(x.type || '') ? 'essay'
      : /報告|要約/.test(x.type || '') ? 'summary' : /レポート|report/i.test(x.type || '') ? 'report' : 'other';
    const askRaw = clip(x.ask, 40);
    const hit = TASK_ASK_KEYS.find(([k]) => askRaw.includes(k));
    const { due, guessed } = aiDue(x.due);
    const when = clip(x.when, 80);
    const t = newTask({ type, name: clip(x.name, 80) || `課題${i + 1}`, course: x.course, due, prompt: clip(x.prompt, 4000) });
    t.ask = hit ? TASK_ASKS[hit[1]] : '';
    t.len = clip(x.len, 40);
    t.cond = [when && `締切: ${when}`, clip(x.cond, 200)].filter(Boolean).join('・');
    t.ai = TASK_AI[x.ai] ? x.ai : '?';
    const dup = tasks().some((o) => o.name === t.name && o.course === t.course);
    return { t, guessed, when, dup };
  });
  return { rows };
}

function taskAiView() {
  const a = ui.taskAi || (ui.taskAi = { text: '', result: null });
  const r = a.result;
  const preview = r && r.rows ? `<section class="card"><form data-form="task-ai-create">
      <div class="panel-title" style="font-size:15px">④ 確かめて追加</div>
      <p class="mute small" style="margin:4px 0 6px">締切と種類はここで直せます。いらない課題は×で外してください。</p>
      ${r.rows.length ? r.rows.map(({ t, guessed, when, dup }, i) => `<div class="ai-mat">
        <div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div style="min-width:0"><div class="mat-name">${esc(t.name)}</div>
          <div class="mute small">${t.course ? esc(t.course) : '授業名なし'}${t.len ? ` ・ ${esc(t.len)}` : ''} ・ AI：${TASK_AI[t.ai]}</div></div>
          <button class="icon-btn sm" type="button" data-act="task-ai-drop" data-i="${i}" aria-label="外す">×</button></div>
        ${dup ? '<div class="mute small" style="color:var(--deep)">同じ名前の課題がもうあります</div>' : ''}
        <div class="field-row"><div><label>種類</label><select name="type_${i}">${Object.entries(TASK_TYPES).map(([k, v]) => `<option value="${k}" ${k === t.type ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
          <div><label>締切${guessed ? '（年はアプリが補いました）' : ''}</label><input class="inp ${t.due ? '' : 'need'}" type="date" name="due_${i}" value="${esc(t.due)}"></div></div>
        ${!t.due ? `<div class="mute small" style="margin-top:4px">${when ? `日付なし（${esc(when)}）。分かれば入れてください` : '締切の日付が書かれていませんでした'}</div>` : ''}
      </div>`).join('') : '<p class="mute small">追加する課題がありません。</p>'}
      <div class="row" style="margin-top:12px"><button class="btn primary" type="submit" ${r.rows.length ? '' : 'disabled'}>${r.rows.length}件の課題を追加</button></div>
    </form></section>` : r && r.error ? `<div class="warn">${esc(r.error)}</div>` : '';
  const body = `
    <section class="card">
      <div class="panel-title" style="font-size:15px">① プロンプトをコピー</div>
      <div class="row" style="margin-top:8px"><button class="btn primary" data-act="task-ai-prompt">プロンプトをコピー</button></div>
      <details style="margin-top:10px"><summary class="mute small">プロンプトの中身を見る</summary>
        <textarea id="task-ai-prompt" class="ai-prompt" readonly>${esc(TASK_AI_PROMPT)}</textarea></details>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">② AIに送る</div>
      <p class="mute small" style="margin:4px 0 0">ChatGPT・Claude・GeminiなどのAIアプリに、シラバスのPDFやスクショ、Moodleなどの課題一覧を添付（または貼り付け）して、コピーしたプロンプトと一緒に送ります。何科目分でもまとめて送れます。</p>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">③ AIの返答を貼り付け</div>
      <textarea id="task-ai-input" style="margin-top:8px;min-height:140px" placeholder="AIの返答をそのまま全部貼り付け">${esc(a.text)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn" data-act="task-ai-parse">読み取る</button></div>
      <p class="mute small" style="margin:8px 0 0">AIが作るのは締切や条件だけです。問い・主張・構成は、課題を開いて自分で考えます。AIの扱いはシラバスに書いてなければ「まだ確認していない」になります。</p>
    </section>
    ${preview}`;
  render({ title: 'AIでまとめて追加', back: '/tasks', body });
}

/* 課題のサンプル: 大学のレポートを中心に、進み具合の違う5件を入れる（文献は架空） */
function taskSamples() {
  const D = (n) => addDays(n);
  const mk = (type, d, extra) => Object.assign(newTask({ type, ...d }), { created: D(-4) }, extra);
  const report = mk('report', { name: '期末レポート「SNSは若者の政治参加を増やしたか」（サンプル）', course: '政治社会学', due: D(12),
    prompt: 'SNSの普及が若者の政治参加に与えた影響について、授業外の文献を2つ以上用いて論ぜよ。' }, {
    ask: '論じる（自分の意見を根拠つきで）', len: '2000字', cond: 'Word・A4・参考文献リストを付ける・Moodleに提出', ai: 'note',
  });
  return [
    report,
    mk('essay', { name: '論述課題「格差は自己責任か」（サンプル）', course: '社会学概論', due: D(7),
      prompt: '「経済的な格差は個人の努力の結果である」という主張について、自分の立場を明らかにして論ぜよ。' },
      { ask: '論じる（自分の意見を根拠つきで）', len: '1200字', cond: '手書き・授業時に提出', ai: 'no' }),
    mk('present', { name: 'ゼミ発表 第4章の担当（サンプル）', course: '社会学演習', due: D(3),
      prompt: 'テキスト第4章の内容をまとめ、論点を1つ提示して議論につなげる。' },
      { ask: '説明する（定義・仕組み）', len: '15分', cond: 'レジュメA4で2枚・人数分印刷', ai: 'ok' }),
    mk('summary', { name: '実験レポート 反応時間の測定（サンプル）', course: '心理学実験', due: D(20),
      prompt: '授業で行った反応時間の実験について、目的・方法・結果・考察の形式でまとめること。' },
      { ask: '報告する（実験・調査）', len: 'A4で4枚程度', cond: '図表に番号とタイトルを付ける・PDFで提出' }),
    mk('other', { name: 'リアクションペーパー（サンプル）', course: '社会学概論', due: D(1), prompt: '授業の内容について、考えたことや疑問を200字程度で書く。' },
      { cond: '毎回の授業内・Formsで提出' }),
  ];
}

Object.assign(taskActs, {
  'task-sample'() {
    tasks().push(...taskSamples()); save(); ui.taskF = 'open';
    toast('課題のサンプルを入れました');
    if (location.hash === '#/tasks') route(); else go('/tasks');
  },
  async 'task-ai-prompt'() {
    try { await navigator.clipboard.writeText(TASK_AI_PROMPT); toast('プロンプトをコピーしました'); }
    catch (e) {
      const d = document.getElementById('task-ai-prompt')?.closest('details'); if (d) d.open = true;
      const t = document.getElementById('task-ai-prompt'); if (t) { t.focus(); t.select(); }
      toast('自動でコピーできませんでした。表示した文章を選んでコピーしてください');
    }
  },
  'task-ai-parse'() {
    const a = ui.taskAi;
    a.text = document.getElementById('task-ai-input').value;
    a.result = parseTaskAi(a.text);
    route();
    if (a.result.rows) setTimeout(() => document.querySelector('form[data-form=task-ai-create]')?.scrollIntoView({ behavior: 'smooth' }), 50);
  },
  'task-ai-drop'(el) {
    // 直した締切・種類を残したまま1件外す
    const r = ui.taskAi.result;
    keepTaskAiEdits();
    r.rows.splice(+el.dataset.i, 1); rerender();
  },
});
function keepTaskAiEdits() {
  const f = document.querySelector('form[data-form=task-ai-create]');
  const r = ui.taskAi && ui.taskAi.result;
  if (!f || !r || !r.rows) return;
  r.rows.forEach((row, i) => {
    const ty = f.elements[`type_${i}`], du = f.elements[`due_${i}`];
    if (ty && TASK_TYPES[ty.value] && ty.value !== row.t.type) {
      row.t.type = ty.value;
    }
    if (du) row.t.due = du.value;
  });
}

/* ---------- router ---------- */
function route() {
  const p = (location.hash.slice(1) || '/').split('/').filter(Boolean);
  if (p[0] !== 'practice' && session && session.i >= session.queue.length) session = null;
  if (p[0] !== 'read' || !p[2]) { rdRun = null; rdSet = null; } // 読解を解いている途中の状態は、画面を離れたら終わり（記録は1問ごとに保存済み）
  if (p[0] !== 'deck') dk = null; // 一問一答のテストは、画面を離れたら終わり（判定は1画面ごとに記録済み）
  speakStop(); // 画面が変わったら、読み上げは止める
  // 参考書を見ているあいだ止めていた演習のタイマーを、参考書から離れたら再開する
  if (p[0] !== 'look' && ui.look && ui.look.paused) {
    const t = session && session.timer;
    if (t && t.pausedAt) { t.start = Date.now(); t.pausedAt = null; }
    ui.look.paused = false;
  }
  if (p[0] !== 'words') ui.wd.entry = null; // 単語ストックを出たら、次に開いたときは入り直しとして扱う
  if (!p.length) return home();
  if (p[0] === 'mats') return matsView();
  if (p[0] === 'words') {
    if (ui.wd.entry !== location.hash) { // 入り直したときだけ、言語・モード・追加先を決め直す
      ui.wd.entry = location.hash;
      if (LANGS.some((l) => l.code === p[1])) state.wordLang = p[1]; // 教材のページから開いたときは、その教材の言語で（画面の中で言語を選び直したら、そちらを優先する）
      const dm = p[2] && find(p[2]);
      ui.wd.to = dm && dm.deck ? dm.id : null;
      ui.wd.mode = ui.wd.to ? undefined : 'words'; // 教材ページ（カードを追加）からは、ストックがあれば単語、なければスクショ。それ以外の入口は単語
      ui.wd.rows = null; ui.wd.dest = '';
    }
    return wordsView();
  }
  if (p[0] === 'new') return materialForm(null);
  if (p[0] === 'ai') return aiView();
  if (p[0] === 'deck' && p[1]) return deckView(p[1]);
  if (p[0] === 'read' && p[1]) return readView(p);
  if (p[0] === 'manage') return manageView();
  if (p[0] === 'm' && p[1]) {
    const m = find(p[1]);
    if (!m) return go('/');
    if (p[2] === 'edit') return materialForm(m);
    if (p[2] === 'titles') return m.deck || !m.count ? go(`/m/${m.id}`) : titlesView(m);
    if (p[2] === 'cards') return m.deck ? go(`/words/${langOf(m).code}/${m.id}`) : go(`/m/${m.id}`);
    // 参考書(問題数0)は範囲マップから開く
    return detail(m, p[2] === 'map' ? 'map' : p[2] === 'q' ? 'q' : (m.count || m.deck ? 'q' : 'map'));
  }
  if (p[0] === 'look' && p[1] && p[2]) return lookView(p[1], p[2]);
  if (p[0] === 'practice') return practice();
  if (p[0] === 'exam' && p[1]) return examView(p[1]);
  if (p[0] === 'notes') return notesView();
  if (p[0] === 'recs') return recsView();
  if (p[0] === 'settings') return settingsView();
  if (p[0] === 'terms') return termsView();
  if (p[0] === 'plan') return p[1] === 'new' ? planAiView() : p[1] === 'manual' ? planForm(null) : p[1] === 'edit' ? planForm(findPlan(p[2])) : p[1] === 'road' ? planRoadView(findPlan(p[2])) : planView(p[1]);
  if (p[0] === 'tasks') return p[1] === 'new' ? taskForm() : p[1] === 'ai' ? taskAiView() : tasksView();
  if (p[0] === 't' && p[1]) { const t = findTask(p[1]); return !t ? go('/tasks') : p[2] === 'edit' ? taskEditView(t) : taskView(t); }
  go('/');
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });


/* ---------- backup ---------- */
const BACKUP_DAYS = 7;
function markBackup() { state.lastBackup = today(); save(); }
function needBackup() {
  if (ui.backupLater || !(state.materials.length || tasks().length)) return null;
  const used = tasks().length || state.materials.some((m) => Object.keys(m.questions).length || itemsOf(m).some((i) => noted(i)));
  if (!used) return null;
  if (!state.lastBackup) return 'まだバックアップしていません';
  const d = daysAgo(state.lastBackup);
  return d >= BACKUP_DAYS ? `最後のバックアップから${d}日たっています` : null;
}
const bufToB64 = (buf) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1] || '');
  r.onerror = () => rej(r.error);
  r.readAsDataURL(new Blob([buf]));
});
function b64ToBuf(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function exportFull() {
  const pdfs = {};
  let missing = 0;
  for (const m of state.materials) for (const k of ['q', 'a', 'au']) {
    if (k === 'au' ? !m.audio : !m.pdf || !m.pdf[k]) continue;
    const buf = await DB.get(`${m.id}:${k}`);
    if (buf) pdfs[`${m.id}:${k}`] = await bufToB64(buf); else missing++;
  }
  for (const m of state.materials) for (const [n, q] of Object.entries(m.questions)) for (const x of q.recs || []) {
    const key = recKey(m.id, n, x.id);
    const buf = await DB.get(key);
    if (buf) pdfs[key] = await bufToB64(buf); else missing++;
  }
  markBackup();
  const n = Object.keys(pdfs).length;
  download(new Blob([JSON.stringify({ ...state, pdfs })], { type: 'application/json' }), `orbit-full-${today().replace(/-/g, '')}.json`);
  return { n, missing };
}

/* ---------- events ---------- */
const acts = {
  async 'ai-copy'() {
    try { await navigator.clipboard.writeText(AI_PROMPT); toast('プロンプトをコピーしました'); }
    catch (e) {
      const d = document.querySelector('#ai-prompt')?.closest('details'); if (d) d.open = true;
      const t = document.getElementById('ai-prompt'); if (t) { t.focus(); t.select(); }
      toast('自動でコピーできませんでした。表示した文章を選んでコピーしてください');
    }
  },
  async 'ai-copy-deck'() {
    try { await navigator.clipboard.writeText(AI_DECK_PROMPT); toast('一問一答用のプロンプトをコピーしました'); }
    catch (e) {
      const d = document.querySelector('#ai-prompt-deck')?.closest('details'); if (d) d.open = true;
      const t = document.getElementById('ai-prompt-deck'); if (t) { t.focus(); t.select(); }
      toast('自動でコピーできませんでした。表示した文章を選んでコピーしてください');
    }
  },
  'ai-parse'() {
    ui.ai.text = document.getElementById('ai-input').value;
    ui.ai.result = parseAi(ui.ai.text);
    route();
    if (ui.ai.result.mats) setTimeout(() => document.querySelector('form[data-form=ai-create]')?.scrollIntoView({ behavior: 'smooth' }), 50);
  },
  theme(el) {
    // 描き直しで折りたたみが閉じないように、開いていたものを開き直す
    const open = [...document.querySelectorAll('details[data-fold][open]')].map((d) => d.dataset.fold);
    theme[el.dataset.k] = el.dataset.v; saveTheme(); applyTheme();
    if (el.dataset.k === 'focus' && !focusOn()) { focus = focusBlank(); focusSave(); syncFocus(); focusWake(); } // 使わないにしたら、動いているタイマーも止める
    route();
    open.forEach((k) => { const d = document.querySelector(`details[data-fold="${k}"]`); if (d) d.open = true; });
  },
  sample() {
    // 英語の例: 参考書(範囲マップ) + リスニング模試(本番モード) + スピーキング練習(録音)。
    // リスニング模試には、オリジナルの模擬問題PDF・解答(スクリプト)PDF・音声を samples/ から取ってきて付ける。
    // 問題ごとに 見出し・問題ページ・解答ページ・音声の頭の位置 を入れてあるので、そのまま演習・本番モードで使える。
    const listen = { id: uid(), name: '英語 リスニング模試（サンプル）', kind: '過去問', count: 40, examMin: 15, timer: true, questions: {}, chapters: [] };
    const Q = [
      ['写真: ノートパソコンとカップ',2,1,14], ['写真: 木のそばの自転車',2,1,37], ['写真: ドアの前の箱',3,1,58], ['写真: ソファの上の時計',3,1,78],
      ['写真: 浜辺のパラソル',4,1,99], ['写真: バス停のバス',4,1,119], ['応答: 会議の時間',5,2,148], ['応答: 資料の場所',5,2,162],
      ['応答: ランチの誘い',5,2,176], ['応答: 担当者',5,2,190], ['応答: 窓',5,2,205], ['応答: 遅れた理由',5,2,219],
      ['応答: 予約',5,2,233], ['応答: 印刷',5,2,248], ['応答: 付加疑問',5,2,263], ['応答: 提案',5,2,278],
      ['応答: 選択',5,2,292], ['応答: 締切',5,2,306], ['応答: 手伝い',5,2,320], ['応答: 感想',5,2,334],
      ['会話: オフィスのプリンター（1）',6,3,357], ['会話: オフィスのプリンター（2）',6,3,357], ['会話: オフィスのプリンター（3）',6,3,357], ['会話: レストランの予約（1）',6,3,404],
      ['会話: レストランの予約（2）',6,3,404], ['会話: レストランの予約（3）',6,3,404], ['会話: 図書館の本（1）',7,4,451], ['会話: 図書館の本（2）',7,4,451],
      ['会話: 図書館の本（3）',7,4,451], ['会話: 週末のイベント（1）',7,4,499], ['会話: 週末のイベント（2）',7,4,499], ['会話: 週末のイベント（3）',7,4,499],
      ['説明文: 駅のアナウンス（1）',8,5,552], ['説明文: 駅のアナウンス（2）',8,5,552], ['説明文: 店内放送（1）',8,5,588], ['説明文: 店内放送（2）',8,5,588],
      ['説明文: 留守番電話（1）',8,5,620], ['説明文: 留守番電話（2）',8,5,620], ['説明文: ツアーガイド（1）',8,5,654], ['説明文: ツアーガイド（2）',8,5,654],
    ];
    Q.forEach(([title, page, apage, at], i) => { listen.questions[i + 1] = { ...blankQ(), title, page, apage, at }; });
    const speak = { id: uid(), name: '英語 スピーキング練習（サンプル）', kind: '問題集', count: 10, timer: true, rec: true, questions: {}, chapters: [] };
    const book = {
      id: uid(), name: '英語 テキスト（サンプル）', kind: '参考書', count: 0, questions: {},
      chapters: parseToc('リスニング\n  写真の描写\n  質問への応答\n  会話の聞き取り\n  説明文の聞き取り\nスピーキング\n  音読\n  写真を説明する\n  意見を述べる'),
    };
    const links = [
      [listen, '1-6'], [listen, '7-20'], [listen, '21-32'], [listen, '33-40'],
      [speak, '1-2'], [speak, '3-4'], [speak, '5-10'],
    ];
    const notes = [
      '選択肢が流れる前に絵を見て、人・物・場所を英語で思い浮かべておく。\n「is being + 過去分詞（今されている）」と「has been + 過去分詞（もうされた）」の違いでひっかける。',
      '最初の疑問詞（When / Where / Who / Why）だけは絶対に聞き逃さない。\n問いかけと同じ単語・似た音の選択肢はひっかけのことが多い。',
      '音声が流れる前に3問の問いを先に読んでおく。\n答えはだいたい会話の順番どおりに出てくる。',
      '最初の一文で「どこで・誰に向けた話か」をつかむ。\n数字・時間・お願い（Please ...）はメモする。',
    ];
    itemsOf(book).forEach((it, i) => { it.links = [{ mid: links[i][0].id, range: links[i][1] }]; if (notes[i]) it.note = notes[i]; });
    state.materials.push(book, listen, speak); save(); route();
    sampleFiles(listen);
  },
  'speak'(el) {
    const m = find((dk && dk.mid) || (session && session.queue[session.i].mid) || ''); if (!m) return;
    speakText(m, dkCard(m, +el.dataset.n)[el.dataset.side]);
  },
  'speak-try'(el) { const m = find(el.dataset.m); if (m) speakText(m, langOf(m).sample); },
  'dk-speak-all'() {
    const m = dk && find(dk.mid); if (!m || !SPEECH) return;
    if (speechSynthesis.speaking) return speakStop();
    const asking = dk.phase === 'ask';
    for (const n of dk.order) {
      const c = dkCard(m, n);
      if (ttsSide(m) === 'q') speakText(m, c.q, true);
      else if (ttsSide(m) === 'a' && !asking) speakText(m, c.a, true);
    }
  },
  async 'word-copy'() {
    const shot = wdMode() === 'shot';
    try { await navigator.clipboard.writeText(shot ? CARD_PROMPT : wordPromptFull()); toast(shot ? 'プロンプトをコピーしました' : 'プロンプトをコピーしました（単語入り）'); }
    catch (e) { toast('自動でコピーできませんでした'); }
  },
  'wd-mode'(el) {
    const t = document.getElementById('word-input'); if (t) ui.wd.text = t.value;
    ui.wd.mode = el.dataset.v; ui.wd.rows = null; ui.wd.dest = '';
    route();
  },
  'word-del'(el) {
    state.words = words().filter((x) => x.id !== el.dataset.id); save();
    const l = document.getElementById('word-list'); if (l) l.innerHTML = wordListHtml();
    const k = wordsIn(wordLang().code).length;
    const c = document.getElementById('word-count'); if (c) c.textContent = k ? `${k}語` : '';
    const b = document.querySelector('[data-act=word-copy]'); if (b) b.disabled = !k;
  },
  async 'tt-copy'() {
    const m = find(ui.tt.mid); if (!m) return;
    try { await navigator.clipboard.writeText(titlesPrompt(m)); toast('プロンプトをコピーしました'); }
    catch (e) {
      const d = document.getElementById('tt-prompt')?.closest('details'); if (d) d.open = true;
      const t = document.getElementById('tt-prompt'); if (t) { t.focus(); t.select(); }
      toast('自動でコピーできませんでした。表示した文章を選んでコピーしてください');
    }
  },
  'tt-parse'() {
    const m = find(ui.tt.mid); if (!m) return;
    ui.tt.text = document.getElementById('tt-input').value;
    const r = parseTitles(ui.tt.text, m.count);
    ui.tt.rows = r.rows; ui.tt.out = r.out;
    route();
    if (r.rows.length) setTimeout(() => document.querySelector('form[data-form=titles-apply]')?.scrollIntoView({ behavior: 'smooth' }), 50);
  },
  'word-parse'() {
    ui.wd.text = document.getElementById('word-input').value;
    ui.wd.rows = parseWordReply(ui.wd.text);
    ui.wd.dest = defaultDest();
    markWordDups();
    route();
    if (ui.wd.rows.length) setTimeout(() => document.querySelector('form[data-form=words-create]')?.scrollIntoView({ behavior: 'smooth' }), 50);
  },
  'deck-due'(el) {
    const m = find(el.dataset.m); if (!m) return;
    const ids = deckScope(m, 'due');
    if (!ids.length) return toast('今日の復習はありません');
    dkStart(m, ids, ui.dk.size); go(`/deck/${m.id}`);
  },
  'deck-reveal'(el) { const a = document.getElementById('deck-ans'); if (a) a.hidden = false; el.hidden = true; },
  'dk-scope'(el) { ui.dk.scope = el.dataset.v; route(); },
  'dk-order'(el) { ui.dk.order = el.dataset.v === 'seq' ? 'seq' : 'random'; route(); },
  'dk-size'(el) { ui.dk.size = +el.dataset.v; route(); },
  'dk-go'() {
    const m = find(location.hash.split('/')[2]); if (!m) return;
    const ids = deckScope(m, ui.dk.scope);
    if (!ids.length) return;
    dkStart(m, ids, ui.dk.size); window.scrollTo(0, 0); route();
  },
  'dk-cycle'(el) {
    const m = dk && find(dk.mid); if (!m) return;
    const cs = dk.phase === 'ask' ? dk.c1 : dk.c2;
    const n = +el.dataset.n;
    const nx = DK_CYCLE[(DK_CYCLE.indexOf(cs[n] || '') + 1) % DK_CYCLE.length];
    if (nx) cs[n] = nx; else delete cs[n];
    // 画面全体を描き直さず、押した行の色とボタンだけ変える（描き直すと画面が動く）
    el.setAttribute('aria-label', nx ? DK[nx].name : '未');
    const ind = el.querySelector('.dk-c'); if (ind) ind.className = 'dk-c' + (nx ? ` c-${nx}` : '');
    const nb = document.querySelector('[data-act=dk-next]');
    if (nb) { const info = dkNextInfo(); nb.disabled = !!info.left; nb.textContent = info.label; }
  },
  'dk-next'() {
    const m = dk && find(dk.mid); if (!m) return;
    const cs = dk.phase === 'ask' ? dk.c1 : dk.c2;
    if (dk.order.some((n) => !cs[n])) return;
    if (dk.phase === 'ask') dk.phase = 'ans';
    else {
      dkCommit(m);
      if (dk.last) dk.phase = 'sum';
      else { dk.pos += dk.order.length; dk.bi++; dkBatch(); }
    }
    window.scrollTo(0, 0); route();
  },
  'dk-exit'(el) {
    const mid = dk && dk.mid;
    if (el.tagName === 'A') { dk = null; return; }
    dk = null; go(mid ? `/m/${mid}` : '/');
  },
  'dk-peek'(el) { el.classList.toggle('show'); },
  'dk-hide'() { ui.dk.hide = !(ui.dk.hide !== false); route(); },
  'dk-retest'(el) {
    const m = dk && find(dk.mid); if (!m) return;
    const c = el.dataset.c;
    const ids = [...new Set(dk.ids)].filter((n) => dk.res[n] && (c === 'over' ? dk.res[n].c1 === 'g' && dk.res[n].c2 !== 'g' : dk.res[n].c2 === c));
    if (!ids.length) return;
    const judged = dk.judged; dkStart(m, ids, ui.dk.size); dk.judged = judged;
    window.scrollTo(0, 0); route();
  },
  'dk-again'() {
    const m = dk && find(dk.mid); if (!m) return;
    const judged = dk.judged; dkStart(m, [...new Set(dk.ids)], ui.dk.size); dk.judged = judged;
    window.scrollTo(0, 0); route();
  },
  'practice-due'() { startPractice(dueList().map(({ mid, n }) => ({ mid, n })), '/'); },
  'practice-mat-due'(el) { startPractice(dueList([el.dataset.m]).map(({ mid, n }) => ({ mid, n })), `/m/${el.dataset.m}`); },
  'practice-weak'(el) {
    const m = find(el.dataset.m);
    const pick = (s) => allNums(m).filter((n) => getQ(m, n).status === s).map((n) => ({ mid: m.id, n }));
    startPractice([...pick('weak'), ...pick('ok')], `/m/${m.id}`);
  },
  'practice-all'(el) { const m = find(el.dataset.m); startPractice(allNums(m).map((n) => ({ mid: m.id, n })), `/m/${m.id}`); },
  // 問題一覧から: 選んだ問題から、同じ教材の番号順に最後まで
  // 間違えて開いた時などに、1回目・前回・自己ベストをまとめて消す（手で決めた目安と理解度は残す）
  // 間違えて開いた時の1回分だけ取り消す。記録前の値(tu)があればそれに戻す。
  // tu がない古い記録は「その前」を前回にして、自己ベストは残っている記録から出し直す。
  'time-undo'(el) {
    const m = find(el.dataset.m), n = +el.dataset.n, q = getQ(m, n);
    if (!q.tp) return;
    const back = q.tu && q.tu.tl === q.tp ? q.tu
      : { t1: q.t1, tp: null, tl: q.tp, tb: Math.min(...[q.t1, q.tp].filter(Boolean)) };
    setQ(m, n, { t1: back.t1 || null, tp: back.tp || null, tl: back.tl || null, tb: back.tb || null, tu: null });
    rerender(); toast('前回の時間を消しました');
  },
  async 'time-reset'(el) {
    const m = find(el.dataset.m), n = +el.dataset.n;
    if (!(await ask(`問${dispNum(m, n)}の時間の記録を全部（1回目・前回・自己ベスト）消しますか？\n理解度と手で決めた目安時間は残ります。`, '消す'))) return;
    setQ(m, n, { t1: null, tl: null, tp: null, tb: null, tu: null });
    rerender(); toast('時間の記録を消しました');
  },
  'practice-one'(el) {
    const m = find(el.dataset.m), n = +el.dataset.n;
    startPractice(allNums(m).filter((x) => x >= n).map((x) => ({ mid: m.id, n: x })), `/m/${m.id}`);
  },
  // 今日のキューから: タップした問題 → 同じ教材の残りの今日の復習。終わったら「次の教材へ」を出す
  'practice-queue'(el) { practiceMatDue(el.dataset.m, +el.dataset.n); },
  'practice-next-mat'(el) { practiceMatDue(el.dataset.m); },
  'practice-item'(el) {
    const m = find(el.dataset.m);
    const it = itemsOf(m).find((i) => i.id === el.dataset.id);
    const queue = itemTargets(m, it).flatMap((t) => t.nums.map((n) => ({ mid: t.m.id, n })));
    startPractice(queue, `/m/${m.id}/map`);
  },
  'open-item'(el) { mui(find(el.dataset.m)).item = el.dataset.id; goScroll(`/m/${el.dataset.m}/map`, `[data-itempanel="${el.dataset.id}"]`); },
  // 範囲マップの項目から: その教材の問題一覧で問題を選んだ状態にする（演習は始めない）
  look(el) {
    const back = location.hash.slice(1) || '/';
    const n = el.dataset.n;
    ui.look = { back, label: n ? `問${dispNum(find(el.dataset.m), n)}に戻る` : back.endsWith('/map') ? '範囲マップに戻る' : '戻る', paused: false };
    if (back === '/practice' && session && session.timer && !session.timer.pausedAt) {
      keepMemo();
      const t = session.timer; t.acc += Date.now() - t.start; t.pausedAt = Date.now(); ui.look.paused = true;
    }
    go(`/look/${el.dataset.m}/${el.dataset.id}`);
  },
  'look-back'() {
    const b = ui.look ? ui.look.back : '/';
    if (/^\/m\/[^/]+\/q$/.test(b)) goScroll(b, '[data-qpanel]');
    else if (/^\/m\/[^/]+\/map$/.test(b)) goScroll(b, '[data-itempanel]');
    else go(b);
  },
  'look-reg'(el) {
    const f = findItem(el.dataset.m, el.dataset.id), v = viewers.q;
    if (!f || !v || v.mid !== f.book.id) return;
    f.it.pdfPage = v.page;
    const p = printedPage(f.it);
    if (p) f.book.pageOff = v.page - p;
    save(); toast(`PDFの${v.page}ページを「${f.it.name}」のページにしました`); route();
  },
  'goto-q'(el) {
    const m = find(el.dataset.m), u = mui(m);
    u.sel = +el.dataset.n; u.filter = null;
    goScroll(`/m/${m.id}/q`, '[data-qpanel]');
  },
  'add-link'(el) {
    const m = find(el.dataset.m);
    const it = itemsOf(m).find((i) => i.id === el.dataset.id);
    const mid = document.getElementById('link-mid').value;
    const range = document.getElementById('link-range').value.trim();
    const lm = find(mid);
    if (!lm || !parseRange(range, lm.count).length) return toast('問題番号の範囲を入力してください');
    it.links = [...(it.links || []), { mid, range }];
    save(); toast('紐づけました'); route();
  },
  'add-peer'(el) {
    const m = find(el.dataset.m);
    const it = itemsOf(m).find((i) => i.id === el.dataset.id);
    const [mid, iid] = (el.dataset.to || document.getElementById('peer-sel')?.value || '').split(':');
    if (!findItem(mid, iid)) return toast('紐づける項目を選んでください');
    it.links = [...(it.links || []), { mid, iid }];
    save(); toast('項目を紐づけました'); route();
  },
  'peer-bulk'(el) {
    const m = find(el.dataset.m), b = find(el.dataset.b);
    const row = sameMapPairs(m).find((x) => x.b.id === b.id);
    if (!row) return;
    for (const { it, o } of row.fresh) it.links = [...(it.links || []), { mid: b.id, iid: o.id }];
    save(); toast(`${row.fresh.length}件を紐づけました`); route();
  },
  async 'peer-unbulk'(el) {
    const m = find(el.dataset.m), b = find(el.dataset.b);
    const row = sameMapPairs(m).find((x) => x.b.id === b.id);
    if (!row || !(await ask(`${b.name} との同じ名前の項目の紐づけ（${row.linked.length}件）を外しますか？`, '外す'))) return;
    const drop = (x, y) => { x.links = (x.links || []).filter((l) => !(l.iid === y.id)); };
    for (const { it, o } of row.linked) { drop(it, o); drop(o, it); }
    save(); toast('紐づけを外しました'); route();
  },
  'del-peer'(el) {
    const t = findItem(el.dataset.m, el.dataset.id);
    if (!t) return;
    t.it.links.splice(+el.dataset.idx, 1); save(); route();
  },
  'del-link'(el) {
    const m = find(el.dataset.m);
    const it = itemsOf(m).find((i) => i.id === el.dataset.id);
    it.links.splice(+el.dataset.idx, 1); save(); route();
  },
  'pv-prev'(el) { const v = viewers[el.dataset.k]; if (v && v.page > 1) { v.page--; drawViewer(el.dataset.k); } },
  'pv-next'(el) { const v = viewers[el.dataset.k]; if (v && v.page < v.doc.numPages) { v.page++; drawViewer(el.dataset.k); } },
  'pv-reg'(el) {
    const k = el.dataset.k; const v = viewers[k];
    const cur = session && session.queue[session.i];
    // PDFを読み込み中（または読み込めなかった）・前の画面のビューアが残っているときは、登録しない
    if (!cur || !v || !v.el.isConnected || v.mid !== cur.mid) { toast('PDFを読み込み中です。表示されてから押してください'); return; }
    const { mid, n } = cur;
    setQ(find(mid), n, { [k === 'q' ? 'page' : 'apage']: v.page });
    updateRegButton(k); toast(`${PDF_KINDS[k]} p.${v.page} を登録しました`);
  },
  'toggle-ans'(el) {
    const { mid, n } = session.queue[session.i];
    const m = find(mid);
    session.showAns = !session.showAns;
    el.textContent = session.showAns ? '解答を閉じる' : '答え合わせ（解答PDF）';
    if (session.showAns) showAnswer(m, getQ(m, n)); else document.getElementById('ans-slot').innerHTML = '';
  },
  'rec-start'() {
    const t = recTarget(); if (!t || !t.m) return;
    recStart(t.m, t.n, t.where, t.exam);
  },
  'rec-stop'() { recStop(); },
  async 'rec-del'(el) {
    const m = find(el.dataset.m); if (!m) return;
    if (!(await ask('この録音を削除しますか？'))) return;
    await recDel(m, +el.dataset.n, el.dataset.id);
    if (document.getElementById('rec-card')) refreshRecCard(); else route();
  },
  'rf-mid'(el) { ui.recs.mid = el.dataset.v; route(); },
  'rf-p'(el) { ui.recs.p = el.dataset.v; route(); },
  async 'audio-del'(el) {
    const m = find(el.dataset.m);
    if (!(await ask('音声を削除しますか？'))) return;
    await removeAudio(m); route();
  },
  'au-jump'() {
    const { mid, n } = session.queue[session.i]; const q = getQ(find(mid), n);
    if (q.at != null) { seekAudio(q.at); playAudio(); }
  },
  'au-reg'() {
    if (!au.url) return toast('音声を読み込み中です');
    const { mid, n } = session.queue[session.i];
    const at = Math.max(0, Math.floor(au.el.currentTime));
    setQ(find(mid), n, { at }); syncDock(); toast(`問${dispNum(find(mid), n)}の頭を ${fmtSec(at)} に登録しました`);
  },
  'au-back'(el) { if (au.url) au.el.currentTime = Math.max(0, au.el.currentTime - +el.dataset.s); },
  async 'pdf-del'(el) {
    const m = find(el.dataset.m);
    if (!(await ask(`${PDF_KINDS[el.dataset.k]}を削除しますか？`))) return;
    await removePdf(m, el.dataset.k); route();
  },
  filter(el) { const u = mui(find(el.dataset.m)); u.filter = u.filter === el.dataset.s ? null : el.dataset.s; route(); },
  'pick-q'(el) { const u = mui(find(el.dataset.m)); u.sel = u.sel === +el.dataset.n ? null : +el.dataset.n; route(); },
  'set-status'(el) {
    const m = find(el.dataset.m); const n = +el.dataset.n; const s = el.dataset.s;
    if (s === 'new') { setQ(m, n, { status: 'new', streak: 0, due: null, last: null }); delete m.questions[n].fsrs; save(); } // 未着手に戻すときは、FSRS の状態も捨てて新しいカードからやり直す
    else judge(m, n, s);
    toast(`問${dispNum(m, n)}を「${STATUS[s]}」にしました`); route();
  },
  'pick-item'(el) { const u = mui(find(el.dataset.m)); u.item = u.item === el.dataset.id ? null : el.dataset.id; route(); },
  'save-item'(el) {
    const m = find(el.dataset.m);
    const it = itemsOf(m).find((i) => i.id === el.dataset.id);
    const panel = $app.querySelector(`[data-itempanel="${it.id}"]`);
    panel.querySelectorAll('[data-i]').forEach((f) => { it[f.dataset.i] = f.value; });
    save(); toast('保存しました'); route();
  },
  async 'del-item'(el) {
    if (!(await ask('この項目を削除しますか？'))) return;
    const m = find(el.dataset.m);
    m.chapters.forEach((c) => { c.items = c.items.filter((i) => i.id !== el.dataset.id); });
    mui(m).item = null; save(); route();
  },
  async 'del-chapter'(el) {
    if (!(await ask('この章と中の項目をすべて削除しますか？'))) return;
    const m = find(el.dataset.m);
    m.chapters = m.chapters.filter((c) => c.id !== el.dataset.c); save(); route();
  },
  'plan-order'() { planOrderSheet(); },
  'toggle-hidden'(el) {
    const m = find(el.dataset.m); if (!m) return;
    m.hidden = !m.hidden; save(); route();
  },
  'toggle-hidden-read'(el) {
    const r = rdFind(el.dataset.r); if (!r) return;
    r.hidden = !r.hidden; save(); route();
  },
  'show-all'() { state.materials.forEach((m) => { delete m.hidden; }); rdReads().forEach((r) => { delete r.hidden; }); save(); route(); },
  'hide-all'() { state.materials.forEach((m) => { m.hidden = true; }); rdReads().forEach((r) => { r.hidden = true; }); save(); route(); },
  async wipe(el) {
    const m = find(el.dataset.m);
    const keys = [...$app.querySelectorAll('input.wipe:checked')].map((x) => x.value);
    if (!keys.length) return toast('消すものを選んでください');
    const names = WIPES.filter((w) => keys.includes(w.k)).map((w) => '・' + w.label).join('\n');
    if (!(await ask(`「${m.name}」から次を消します。元に戻せません。\n${names}`, '消す'))) return;
    await wipe(m, keys); toast('消しました'); route();
  },
  'hide-one'(el) {
    const m = find(el.dataset.m); if (!m) return;
    m.hidden = !m.hidden; save(); toast(m.hidden ? 'ホームから非表示にしました' : 'ホームに表示します'); route();
  },
  async 'del-material'(el) {
    const m = find(el.dataset.m);
    if (!(await ask(`「${m.name}」と記録をすべて削除しますか？`))) return;
    removeFiles(m);
    state.materials = state.materials.filter((x) => x.id !== m.id); save(); go('/mats');
  },
  'judge-pick'(el) {
    session.sel = el.dataset.s;
    document.querySelectorAll('#judge button').forEach((b) => b.classList.toggle('on', b === el));
    document.getElementById('next').disabled = false;
    // 目安を大きく超えたのに自動化を選んだら、軽く知らせる（止めはしない）
    const note = document.getElementById('judge-note');
    const t = session.timer; const sec = elapsed();
    const over = document.getElementById('timer') && t && t.goal && sec > t.goal * 1.5;
    note.hidden = !(el.dataset.s === 'auto' && over);
    if (!note.hidden) note.textContent = theme.timerHide === 'on' ? '目安時間をだいぶ超えてるよ。自動化で大丈夫？' : `目安より ${fmtSec(sec - t.goal)} 長くかかってるよ。自動化で大丈夫？`;
  },
  'timer-pause'() {
    const t = session && session.timer; if (!t) return;
    if (t.pausedAt) { t.start = Date.now(); t.pausedAt = null; }
    else { t.acc += Date.now() - t.start; t.pausedAt = Date.now(); }
    drawTimer();
  },
  'judge-next'() {
    if (!session.sel) return;
    const { mid, n } = session.queue[session.i];
    const tm = find(mid);
    const sec = Math.round(elapsed());
    let got = null;
    if (tm && timerOn(tm) && document.getElementById('timer')) {
      const cap = timeCap(getQ(tm, n));
      if (sec >= 3 && sec <= cap) { recordTime(tm, n, sec); got = sec; }
      else if (sec > cap) toast('時間が長すぎるので、今回の時間は記録しませんでした');
    }
    judge(tm, n, session.sel, document.getElementById('memo').value, { sec: got });
    if (tm) srsHold(session.pend, session.back2, tm, n); // 一問一答のカードだけ（ほかの教材は戻さない）
    session.stats[session.sel]++;
    practiceAdvance();
  },
  skip() { keepMemo(); session.stats.skip++; practiceAdvance(); },
  'exam-go'(el) { const n = +el.dataset.n; const m = exam && find(exam.mid); if (m && n >= 1 && n <= m.count) examGo(n); },
  async 'exam-end'() { if (await ask('本番モードを終えて、振り返りに進みますか？', '終える')) examFinish(false); },
  async 'exam-quit'() {
    if (!exam) return go('/');
    const run = exam.phase === 'run';
    const recN = state.materials.find((x) => x.id === exam.mid) ? recCount(find(exam.mid), new Date(exam.start).toISOString()) : 0;
    const note = recN ? `\n録音（${recN}件）は残ります。` : '';
    const msg = (run ? '本番モードを中断しますか？\n時間の記録は残りません。' : '記録せずに閉じますか？\n時間と判定は保存されません。') + note;
    if (!(await ask(msg, run ? '中断' : '閉じる'))) return;
    const mid = exam.mid; exam = null; go(`/m/${mid}`);
  },
  'exam-pick'(el) {
    const n = +el.dataset.n; exam.picks[n] = exam.picks[n] === el.dataset.s ? undefined : el.dataset.s;
    el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.s === exam.picks[n]));
  },
  'exam-save'() {
    const m = find(exam.mid); if (!m) { exam = null; return go('/'); }
    let tN = 0, jN = 0;
    for (const n of allNums(m)) {
      const t = Math.round(exam.times[n] || 0);
      if (t >= 3) { recordTime(m, n, t); tN++; }
      if (exam.picks[n]) { judge(m, n, exam.picks[n], undefined, { sec: t >= 3 ? t : null }); jN++; }
    }
    exam = null; toast(`時間${tN}問・判定${jN}問を記録しました`); go(`/m/${m.id}`);
  },
  'exit-practice'() { keepMemo(); const b = session.back || '/'; session = null; go(b); },
  'end-session'() { session = null; },
  'nf-mid'(el) { ui.notes.mid = el.dataset.v; ui.notes.sel = []; route(); },
  'nf-s'(el) { ui.notes.s = el.dataset.v; route(); },
  'nf-p'(el) { ui.notes.p = el.dataset.v; route(); },
  nsel(el) {
    const s = ui.notes.sel; const k = el.dataset.k;
    ui.notes.sel = el.checked ? [...s, k] : s.filter((x) => x !== k); route();
  },
  'nsel-all'() { ui.notes.sel = [...notesView.keys]; route(); },
  async ncopy() {
    try { await navigator.clipboard.writeText(notesView.text); }
    catch (e) {
      const t = document.createElement('textarea'); t.value = notesView.text; document.body.appendChild(t); t.select();
      document.execCommand('copy'); t.remove();
    }
    toast('コピーしました');
  },
  export() {
    markBackup();
    download(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), `orbit-backup-${today().replace(/-/g, '')}.json`);
    route();
  },
  async 'export-full'(el) {
    el.disabled = true; el.textContent = '準備中…';
    try {
      const r = await exportFull();
      toast(r.missing ? `PDF ${r.n}件を含めました（${r.missing}件はこの端末に見つかりませんでした）` : `PDF ${r.n}件を含めて書き出しました`);
    } catch (e) { toast('書き出せませんでした'); }
    route();
  },
  'backup-later'() { ui.backupLater = true; route(); },
  async 'export-copy'() {
    try { await navigator.clipboard.writeText(JSON.stringify(state)); markBackup(); toast('バックアップをコピーしました'); route(); }
    catch (e) { toast('コピーできませんでした。「書き出す」を使ってください'); }
  },
  'import-text'() { applyImport(document.getElementById('import-text').value); },
  async 'reset-all'() {
    if (!(await ask('すべてのデータを削除します。元に戻せません。'))) return;
    state.materials.forEach((m) => removeFiles(m));
    state = { materials: [] }; save(); go('/'); route();
  },
};

Object.assign(acts, taskActs);
Object.assign(acts, readActs);
Object.assign(acts, focusActs);
Object.assign(acts, planActs);
Object.assign(acts, {
  'pv-edit'(el) { const v = viewers[el.dataset.k]; if (!v) return; v.edit = !v.edit; if (v.edit) v.red = false; v.sel = null; renderMasks(el.dataset.k); },
  'pv-red'(el) { const v = viewers[el.dataset.k]; if (!v) return; v.red = !v.red; if (v.red) v.edit = false; v.sel = null; v.peek = new Set(); renderMasks(el.dataset.k); },
  'mk-peek'(el) { const k = el.dataset.k; const v = viewers[k]; if (!v) return; const i = +el.dataset.i; if (v.peek.has(i)) v.peek.delete(i); else v.peek.add(i); renderMasks(k); },
  'mk-del'(el) { const k = el.dataset.k; const v = viewers[k]; if (!v || v.sel == null) { toast('消したい枠を先にタップしてください'); return; } mkList(v, true).splice(v.sel, 1); v.sel = null; save(); renderMasks(k); },
  async 'mk-clear'(el) {
    const k = el.dataset.k; const v = viewers[k]; if (!v) return;
    const list = mkList(v, true); if (!list.length) return;
    if (!(await ask(`このページの枠 ${list.length}個 を全部消しますか？`, '消す'))) return;
    list.length = 0; v.sel = null; save(); renderMasks(k);
  },
});

/* バックアップのIDは画面の属性（href や data-*）にそのまま入るため、英数字・_・- 以外は受け付けない。
   他人から受け取ったバックアップに細工があっても、画面が壊れたりスクリプトが動いたりしないようにする。 */
const SAFE_ID = /^[\w-]+$/;
function idsAreSafe(o, key = '') {
  if (Array.isArray(o)) return o.every((v) => idsAreSafe(v, key));
  if (o && typeof o === 'object') {
    return Object.entries(o).every(([k, v]) => {
      if (key === 'questions' && !/^\d+$/.test(k)) return false; // 問題番号のキー
      return idsAreSafe(v, k);
    });
  }
  if (/^(id|[a-z]*id|mid|sid)$/i.test(key) || key.endsWith('Id')) return (typeof o === 'string' || typeof o === 'number') && SAFE_ID.test(String(o));
  return true;
}

/* バックアップJSONの読み込み（ファイル・貼り付け共通） */
async function applyImport(text) {
  let s;
  try { s = JSON.parse(text); } catch (e) { s = null; }
  if (!s || !Array.isArray(s.materials)) return toast('読み込めませんでした');
  if (!idsAreSafe(s)) return toast('読み込めませんでした（IDに使えない文字があります）');
  const pdfs = s.pdfs && typeof s.pdfs === 'object' ? s.pdfs : null;
  const nPdf = pdfs ? Object.keys(pdfs).length : 0;
  if (!(await ask(`今のデータを置き換えます。${nPdf ? `（PDF ${nPdf}件も復元します）` : ''}よろしいですか？`, '置き換える'))) return;
  delete s.pdfs;
  let failed = 0;
  if (pdfs) {
    for (const [key, b64] of Object.entries(pdfs)) {
      if (!/^[\w-]+:(q|a|au|rec:\d+:\w+)$/.test(key) || typeof b64 !== 'string') continue;
      try { await DB.put(key, b64ToBuf(b64)); docCache.delete(key); } catch (e) { failed++; }
    }
  }
  dropAudio();
  s.materials.forEach((m) => { if (m.deck) deckFix(m); else kindFix(m); });
  state = markAiNotes(s); save();
  toast(failed ? `読み込みました（PDF ${failed}件は復元できませんでした）` : nPdf ? `PDF ${nPdf}件も含めて読み込みました` : '読み込みました');
  route();
}

// 設定の折りたたみ（バックアップ・表示・課題・使い方）は、閉じたら閉じたまま覚える（toggle は泡立たないので、取り込み側で受ける）
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (!d || !d.dataset || d.dataset.keep === undefined || !d.dataset.fold) return;
  const closed = !d.open, k = d.dataset.fold;
  if (!!(theme.closed && theme.closed[k]) === closed && !(k === 'tasks-intro' && theme.tasksIntroClosed)) return;
  theme.closed = { ...(theme.closed || {}) };
  if (closed) theme.closed[k] = true; else delete theme.closed[k];
  if (k === 'tasks-intro') delete theme.tasksIntroClosed; // 前の版の保存形式
  saveTheme();
}, true);
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const fn = acts[el.dataset.act];
  if (fn) fn(el);
});
// PCでは、透明にした日付の入力をクリックしたらカレンダーを開く（スマホはタップでそのまま開く）
document.addEventListener('click', (e) => {
  const el = e.target;
  if (el.type !== 'date' || !el.closest('.due-box, .tl-date') || !matchMedia('(pointer: fine)').matches) return;
  try { el.showPicker && el.showPicker(); } catch (_) { /* 開けないブラウザはそのまま */ }
});
// 入力中もこまめに保存（アプリを閉じても書いた分が消えないように）
let typingTimer;
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.type === 'date' && el.closest('.due-box')) updateDueBox(el);
  if (el.dataset && el.dataset.fl === 'label') {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => saveFlowField(el), 400);
    return;
  }
  if (el.dataset && el.dataset.tf) {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => saveTaskField(el), 400);
    return;
  }
  if (!el.dataset || !(el.dataset.q || el.dataset.i || el.dataset.ck)) return;
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => saveField(el), 400);
});
function saveField(el) {
  if (el.dataset.q) {
    const m = find(el.dataset.m); if (!m) return;
    const key = el.dataset.q;
    const val = key === 'page' || key === 'apage' ? (parseInt(el.value, 10) || null) : key === 'goal' ? parseDur(el.value) : key === 'title' ? clip(el.value, 60) : el.value;
    setQ(m, +el.dataset.n, { [key]: val });
    if (key === 'title') { const t = el.closest('[data-qpanel]')?.querySelector('.panel-title'); if (t) t.textContent = `問${dispNum(m, +el.dataset.n)} ${val}`; }
  } else if (el.dataset.ck) {
    const m = find(el.dataset.m); const c = m && (m.cards || [])[+el.dataset.ci]; if (!c) return;
    c[el.dataset.ck] = clip(el.value, 300);
    if (el.dataset.ck === 'q') setQ(m, +el.dataset.ci + 1, { title: clip(c.q, 120) }); else save();
  } else if (el.dataset.i) {
    const m = find(el.dataset.m); if (!m) return;
    const it = itemsOf(m).find((i) => i.id === el.dataset.id);
    if (it) { it[el.dataset.i] = el.value; save(); }
  }
}
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.limFor !== undefined) { const p = findPlan(el.dataset.limFor); if (p && el.value) planSet(p, 'lim', el.value); return; }
  if (el.name === 'kind' && el.closest('form[data-form=material]')) {
    const deck = el.value === DECK_KIND;
    el.closest('form').querySelectorAll('[data-nodeck]').forEach((x) => { x.hidden = deck; });
    el.closest('form').querySelectorAll('[data-deckonly]').forEach((x) => { x.hidden = !deck; });
    // 新しい教材は、種類を選ぶと、赤シートと本番モードが、その種類の最初の設定になる（あとからチェックで変えられる）
    const f = el.closest('form');
    if (f.hasAttribute('data-isnew') && !deck) {
      const dflt = kindDef(el.value), r = f.querySelector('input[name="redsheet"]'), x = f.querySelector('input[name="exam"]');
      if (r) r.checked = dflt.red; if (x) x.checked = dflt.exam;
    }
    return;
  }
  if (el.dataset.wlang !== undefined) {
    state.wordLang = el.value; save();
    const t = document.getElementById('word-input'); if (t) ui.wd.text = t.value;
    ui.wd.dest = defaultDest(); ui.wd.newname = '';
    if (ui.wd.rows) markWordDups();
    route(); return;
  }
  if (el.dataset.wdest !== undefined && el.name === 'dest') {
    ui.wd.dest = el.value; ui.wd.newname = el.closest('form').querySelector('input[name=newname]')?.value;
    markWordDups();
    // チェックの状態を入れ替えるため、行の「外す」を描き直す
    el.closest('form').querySelectorAll('.dk-prow').forEach((row, i) => { const cb = row.querySelector('input[type=checkbox]'); if (cb) cb.checked = !!ui.wd.rows[i].dup; });
    el.closest('form').querySelector('[data-wnew]').hidden = el.value !== '';
    return;
  }
  if (el.dataset.act === 'nsel') return acts.nsel(el);
  // 工程の名前は保存だけ（描き直すと、次の欄へ移ったときにキーボードが閉じるため）。日付は割り振りが変わるので描き直す
  if (el.dataset.fl) { clearTimeout(typingTimer); saveFlowField(el); if (el.dataset.fl === 'date') rerender(); return; }
  if (el.dataset.tf) { clearTimeout(typingTimer); saveTaskField(el); if (el.dataset.rr) rerender(); return; }
  if (el.id === 'import') {
    const file = el.files[0]; if (!file) return;
    file.text().then(applyImport).catch(() => toast('読み込めませんでした'));
    return;
  }
  // 入力欄は変更時に静かに保存（再描画しない）
  if (el.dataset.q || el.dataset.i || el.dataset.ck) { clearTimeout(typingTimer); saveField(el); }
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(f));
  const kind = f.dataset.form;
  if (kind === 'plan') return planSubmit(f, d);
  if (kind === 'titles-apply') {
    const m = find(f.dataset.m); if (!m) return;
    let n = 0;
    for (const r of ui.tt.rows || []) {
      if (d[`x_${r.n}`]) continue;
      const title = clip(d[`t_${r.n}`], 60);
      if (!title || r.n > m.count) continue;
      m.questions[r.n] = { ...getQ(m, r.n), title }; n++;
    }
    save();
    ui.tt = { mid: m.id, text: '', rows: null, out: 0 };
    toast(n ? `${n}問に見出しを入れました` : '入れる見出しがありません');
    return route();
  }
  if (kind === 'exam-start') {
    const min = Math.max(1, Math.min(600, parseInt(d.min, 10) || 0));
    const m = find(f.dataset.m); if (!m || !min) return;
    return examStart(m, min, d.play === 'on');
  }
  if (kind === 'task-new') {
    const t = newTask(d);
    tasks().push(t); save();
    return go(`/t/${t.id}`);
  }
  if (kind === 'task-ai-create') {
    keepTaskAiEdits();
    const rows = (ui.taskAi.result && ui.taskAi.result.rows) || [];
    if (!rows.length) return;
    rows.forEach(({ t }) => tasks().push(t)); save();
    ui.taskAi = null; ui.taskF = 'open';
    toast(`${rows.length}件の課題を追加しました`);
    return go('/tasks');
  }
  if (kind === 'word-add') {
    const inp = f.querySelector('input[name=w]');
    const code = f.dataset.code || wordLang().code; // 勉強中の画面からは、その教材の言語に入る
    const n = addWords(d.w, code);
    const k = wordsIn(code).length;
    if (!n && String(d.w || '').trim()) toast('その単語はもう入っています');
    else if (n && !document.getElementById('word-list')) toast(`ストックに追加しました（${k}語）`);
    document.querySelectorAll('.wq-n').forEach((x) => { if (x.dataset.code === code) x.textContent = k ? `${k}語 ・ ` : ''; });
    inp.value = ''; inp.focus();
    const l = document.getElementById('word-list'); if (l) l.innerHTML = wordListHtml();
    const c = document.getElementById('word-count'); if (c) c.textContent = k ? `${k}語` : '';
    const b = document.querySelector('[data-act=word-copy]'); if (b) b.disabled = !k;
    return;
  }
  if (kind === 'words-create') {
    const rows = [];
    ((ui.wd && ui.wd.rows) || []).forEach((_, i) => {
      if (d[`cx_${i}`]) return;
      const q = clip(d[`cq_${i}`], 300);
      if (q) rows.push({ q, a: clip(d[`ca_${i}`], 300) });
    });
    if (!rows.length) return toast('追加するカードがありません');
    const isWords = wdMode() === 'words';
    let m = d.dest ? find(d.dest) : null;
    if (m && !m.deck) return;
    if (m && m.cards.length + rows.length > 3000) return toast('1つの教材に入れられるのは3000枚までです');
    if (!m) {
      m = createDeck(clip(d.newname, 80) || (isWords ? `${wordLang().name}の単語` : '一問一答'));
      if (isWords) { m.tts = 'q'; m.ttsRate = '1'; m.lang = true; m.langCode = wordLang().code; } // 単語から作った教材は、語学モードで、問いを読み上げる設定にする
      state.materials.push(m);
    }
    addCards(m, rows);
    const done = new Set(rows.map((r) => normName(r.q)));
    if (isWords) { state.words = words().filter((x) => (x.lang || 'en-US') !== wordLang().code || !done.has(normName(x.w))); save(); } // 追加できた単語は、ストックから外す
    ui.wd = { text: '', rows: null };
    toast(`${rows.length}枚を「${m.name}」に追加しました`);
    return go(`/m/${m.id}`);
  }
  if (kind === 'material') {
    const parsed = parseInt(d.count, 10);
    const count = Math.max(0, Math.min(3000, Number.isNaN(parsed) ? 0 : parsed));
    let m = f.dataset.m ? find(f.dataset.m) : null;
    if (!m && d.kind === DECK_KIND) {
      const dm = createDeck(d.name.trim());
      dm.lang = d.lang === 'on'; dm.langCode = d.langCode || 'en-US'; dm.tts = d.tts ?? 'q'; dm.ttsRate = d.ttsRate || '1';
      state.materials.push(dm); save();
      return go(`/m/${dm.id}/cards`);
    }
    const timer = d.timer === 'on';
    const recOn = d.rec === 'on';
    if (m) Object.assign(m, { lang: d.lang === 'on', langCode: d.langCode || m.langCode, ...(m.deck && d.tts !== undefined ? { tts: d.tts, ttsRate: d.ttsRate || m.ttsRate || '1' } : {}), name: d.name.trim(), kind: m.deck ? DECK_KIND : d.kind, count: m.deck ? m.cards.length : count, timer: m.deck ? false : timer, rec: m.deck ? false : recOn, ...(m.deck ? {} : { redSheet: d.redsheet === 'on', exam: d.exam === 'on' }) });
    else { m = { id: uid(), name: d.name.trim(), kind: d.kind, count, timer, rec: recOn, redSheet: d.redsheet === 'on', exam: d.exam === 'on', lang: d.lang === 'on', langCode: d.langCode || 'en-US', questions: {}, chapters: [] }; state.materials.push(m); }
    save();
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true;
    const failed = [];
    for (const k of ['q', 'a']) {
      const file = d[`pdf_${k}`];
      if (file && file.size > 0) {
        try { await attachPdf(m, k, file); } catch (err) { failed.push(PDF_KINDS[k]); }
      }
      // 写真から作る・写真を足す（PDFのファイルも選んでいたら、写真のほうを後に入れる）
      for (const add of [false, true]) {
        const files = [...(f.querySelector(`[name="${add ? 'photoadd' : 'photo'}_${k}"]`)?.files || [])];
        if (!files.length) continue;
        toast(`写真 ${files.length}枚 を読み込み中…`);
        try {
          const bad = await attachPhotos(m, k, files, add);
          if (bad.length) failed.push(`写真${bad.length}枚`);
        } catch (err) { failed.push(`${PDF_KINDS[k]}の写真`); }
      }
    }
    if (d.audio && d.audio.size > 0) {
      try { await attachAudio(m, d.audio); } catch (err) { failed.push('音声'); }
    }
    const solvedN = d.solved ? markSolved(m, d.solved) : 0;
    if (failed.length) { toast(`${failed.join('・')}を読み込めませんでした`); btn.disabled = false; return route(); }
    if (solvedN) toast(`${solvedN}問を「理解」にしました`);
    go(`/m/${m.id}`);
  } else if (kind === 'ai-create') {
    const r = ui.ai.result;
    if (!r || !r.mats) return;
    f.querySelector('button[type=submit]').disabled = true;
    // 上書き先を決めて、紐づけの教材IDを最終的なIDに付け替える
    const targets = r.mats.map((m, i) => find(d[`aitarget_${i}`] || '') || null);
    const idMap = {};
    r.mats.forEach((m, i) => { idMap[m.id] = targets[i] ? targets[i].id : m.id; });
    for (const m of r.mats) for (const it of itemsOf(m)) it.links = it.links.map((l) => ({ ...l, mid: idMap[l.mid] || l.mid }));
    const finals = r.mats.map((m, i) => (targets[i] ? overwriteMaterial(targets[i], m) : (state.materials.push(m), m)));
    save();
    let updated = targets.filter(Boolean).length;
    const failed = [];
    for (const [i, m] of finals.entries()) {
      for (const k of ['q', 'a']) {
        const file = d[`aipdf_${i}_${k}`];
        if (file && file.size > 0) { try { await attachPdf(m, k, file); } catch (err) { failed.push(`${m.name}の${PDF_KINDS[k]}`); } }
      }
    }
    let solvedN = 0;
    for (const [i, m] of finals.entries()) if (d[`aisolved_${i}`]) solvedN += markSolved(m, d[`aisolved_${i}`]);
    const first = finals[0];
    const rr = readsAdd(r.reads || []); // 読解教材
    ui.ai = { text: '', result: null };
    const added = finals.length - updated + rr.added;
    updated += rr.updated;
    toast(failed.length ? `${failed.join('・')}を読み込めませんでした`
      : [added ? `${added}件を追加` : '', updated ? `${updated}件を上書き` : ''].filter(Boolean).join('・') + `しました${solvedN ? `（${solvedN}問を「理解」に）` : ''}`);
    go(finals.length === 1 && !(r.reads || []).length ? `/m/${first.id}` : '/mats');
  } else if (kind === 'autopage') {
    const m = find(f.dataset.m);
    const start = Math.max(1, parseInt(d.start, 10) || 1);
    const per = Math.max(1, parseInt(d.per, 10) || 1);
    const last = m.pdf?.q?.pages || Infinity;
    for (const n of allNums(m)) setQ(m, n, { page: Math.min(last, start + Math.floor((n - 1) / per)) });
    toast(`${m.count}問のページを割り当てました`);
  } else if (kind === 'add-item') {
    const m = find(f.dataset.m);
    mergeChapters(m, [{ id: uid(), name: d.chapter.trim(), items: [{ id: uid(), name: d.name.trim(), range: (d.range || '').trim(), note: '', links: [] }] }]);
    toast('追加しました'); route();
  }
});

route();

/* ---------- 自動アップデート確認 ----------
   ホーム画面に追加したアプリは、古いindex.htmlを持ったままになりやすい。
   起動したときと、アプリに戻ってきたときに、最新のバージョンがあるかを確かめて、あれば読み込み直す。
   （データはこの端末の保存領域にあるので、読み込み直しても消えない） */
async function checkUpdate() {
  try {
    const r = await fetch(`index.html?_=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const m = (await r.text()).match(/app\.js\?v=([\w.-]+)/);
    if (!m || m[1] === APP_VERSION) return;
    let tried = '';
    try { tried = sessionStorage.getItem('orbit-update-tried') || ''; } catch (e) { /* ignore */ }
    if (tried === m[1]) return; // 同じ版への読み込み直しは1回だけ（無限ループ防止）
    try { sessionStorage.setItem('orbit-update-tried', m[1]); } catch (e) { /* ignore */ }
    toast('新しいバージョンに更新します');
    setTimeout(() => location.replace(`${location.pathname}?v=${m[1]}${location.hash}`), 1200);
  } catch (e) { /* オフラインなどのときは何もしない */ }
}
checkUpdate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
