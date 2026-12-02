'use strict';

/* ============================================================
   自動化スタディ
   参考書・過去問を「教材 → 問題番号 → 判定」で管理する学習アプリ。
   問題文は持たない。番号・判定・メモ・範囲だけを端末内(localStorage)に保存する。
   ============================================================ */

const KEY = 'jidouka-study-v1';
const STATUS = { new: '未着手', weak: '未理解', ok: '理解', auto: '自動化' };
const KINDS = ['参考書', '過去問', '問題集', '自作プリント'];

/* ---------- state ---------- */
let state = load();
let session = null; // 演習セッション（メモリのみ）
const ui = { mats: {}, notes: { mid: 'all', s: 'weak', p: 'all', sel: [] } };

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.materials)) return s;
  } catch (e) { /* ignore */ }
  return { materials: [] };
}
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

/* ---------- utils ---------- */
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
const go = (h) => { location.hash = '#' + h; };

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- domain ---------- */
const allNums = (m) => Array.from({ length: m.count }, (_, i) => i + 1);
const blankQ = () => ({ status: 'new', streak: 0, due: null, last: null, n: 0, memo: '', title: '', loc: '' });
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

/* 復習スケジュール
   未理解 → 翌日 / 理解 → 3日後 → 7日後 / 理解を3回連続 → 自動化(30日後)
   自動化を選ぶと30日後。自動化から「理解」に落ちたら、あと2回で再び自動化。 */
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

function judge(m, n, picked, memo) {
  const q = getQ(m, n);
  const r = schedule(q, picked);
  m.questions[n] = {
    ...q, status: r.status, streak: r.streak, due: addDays(r.days),
    last: today(), n: (q.n || 0) + 1, memo: memo ?? q.memo,
  };
  save();
  return r;
}

function dueList(mids) {
  const t = today();
  const out = [];
  for (const m of state.materials) {
    if (mids && !mids.includes(m.id)) continue;
    for (const [k, q] of Object.entries(m.questions)) {
      const n = Number(k);
      if (q.due && q.due <= t && n <= m.count) out.push({ mid: m.id, n, status: q.status, due: q.due });
    }
  }
  out.sort((a, b) => (a.status === 'weak' ? 0 : 1) - (b.status === 'weak' ? 0 : 1) || a.due.localeCompare(b.due) || a.n - b.n);
  return out;
}

const itemsOf = (m) => (m.chapters || []).flatMap((c) => c.items);
const itemsFor = (m, n) => itemsOf(m).filter((i) => parseRange(i.range, m.count).includes(n));

function parseToc(text) {
  const chapters = [];
  let cur = null;
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    const isItem = /^\s+|^[-・*]\s*/.test(raw);
    const line = raw.trim().replace(/^[-・*]\s*/, '');
    if (!isItem) { cur = { id: uid(), name: line, items: [] }; chapters.push(cur); continue; }
    if (!cur) { cur = { id: uid(), name: '未分類', items: [] }; chapters.push(cur); }
    const mm = line.match(/^(.*?)[\s　]+([\d０-９,、，\-〜~\s]+)$/);
    cur.items.push({ id: uid(), name: (mm ? mm[1] : line).trim(), range: mm ? mm[2].trim() : '', note: '' });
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
function render({ title, back, tab, body, actions = '' }) {
  $app.innerHTML = `
    <header class="top">
      ${back ? `<a class="icon-btn" href="#${back}" aria-label="戻る">‹</a>` : '<span class="icon-btn ghost"></span>'}
      <h1>${esc(title)}</h1>
      <div class="top-actions">${actions}</div>
    </header>
    <main>${body}</main>
    ${tab ? tabbar(tab) : ''}`;
}
function tabbar(cur) {
  const t = [['home', '/', 'ホーム'], ['notes', '/notes', 'つまずき'], ['settings', '/settings', '設定']];
  return `<nav class="tabbar">${t.map(([k, h, l]) => `<a href="#${h}" class="${cur === k ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
}
const bar = (c, total) => `<div class="bar">
  <i class="auto" style="width:${(c.auto / total) * 100}%"></i>
  <i class="ok" style="width:${(c.ok / total) * 100}%"></i>
  <i class="weak" style="width:${(c.weak / total) * 100}%"></i></div>`;
const legend = (c) => `<div class="legend small">
  <span><i class="dot auto"></i>自動化 ${c.auto}</span><span><i class="dot ok"></i>理解 ${c.ok}</span>
  <span><i class="dot weak"></i>未理解 ${c.weak}</span><span><i class="dot new"></i>未着手 ${c.new}</span></div>`;

/* ---------- screens ---------- */
function home() {
  const due = dueList();
  let body;
  if (!state.materials.length) {
    body = `<section class="card empty">
      <h2>まず教材を登録しましょう</h2>
      <p>参考書・過去問・問題集を「名前＋問題数」だけで登録できます。問題文は入れません。紙やKindleで解いて、アプリでは判定と復習の管理だけを行います。</p>
      <div class="row center"><a class="btn primary" href="#/new">教材を追加</a><button class="btn" data-act="sample">サンプルを入れる</button></div>
    </section>`;
  } else {
    body = `<section class="card hero">
        <div><div class="mute small">今日の復習</div><div class="big">${due.length}<small>問</small></div></div>
        <button class="btn primary" data-act="practice-due" ${due.length ? '' : 'disabled'}>はじめる</button>
      </section>
      ${state.materials.map(materialCard).join('')}
      <a class="btn block" href="#/new">＋ 教材を追加</a>`;
  }
  render({ title: '自動化スタディ', tab: 'home', body });
}

function materialCard(m) {
  const c = counts(m, allNums(m));
  const dueN = dueList([m.id]).length;
  return `<a class="card mat" href="#/m/${m.id}">
    <div class="mat-head">
      <div><div class="mat-name">${esc(m.name)}</div><div class="mute small">${esc(m.kind)} ・ ${m.count}問</div></div>
      ${dueN ? `<span class="pill">復習 ${dueN}</span>` : ''}
    </div>${bar(c, m.count)}${legend(c)}</a>`;
}

function mui(m) { return (ui.mats[m.id] = ui.mats[m.id] || { filter: null, sel: null, item: null }); }

function detail(m, tab) {
  const u = mui(m);
  const nums = allNums(m);
  const c = counts(m, nums);
  const dueN = dueList([m.id]).length;
  const body = `
    <section class="card">${bar(c, m.count)}${legend(c)}</section>
    <nav class="tabs"><a href="#/m/${m.id}" class="${tab === 'q' ? 'on' : ''}">問題一覧</a><a href="#/m/${m.id}/map" class="${tab === 'map' ? 'on' : ''}">範囲マップ</a></nav>
    <div class="row grow">
      <button class="btn primary" data-act="practice-mat-due" data-m="${m.id}" ${dueN ? '' : 'disabled'}>今日の復習 ${dueN}</button>
      <button class="btn" data-act="practice-weak" data-m="${m.id}">未理解・理解</button>
      <button class="btn" data-act="practice-all" data-m="${m.id}">全問演習</button>
    </div>
    ${tab === 'q' ? questionsView(m, u, c) : mapView(m, u)}`;
  render({
    title: m.name, back: '/', body,
    actions: `<a class="icon-btn" href="#/m/${m.id}/edit" aria-label="教材の設定">⚙</a>`,
  });
}

function questionsView(m, u, c) {
  const t = today();
  const chip = (s, label, n) => `<button class="chip ${u.filter === s ? 'on' : ''}" data-act="filter" data-m="${m.id}" data-s="${s}"><i class="dot ${s}"></i>${label} ${n}</button>`;
  const cells = allNums(m).map((n) => {
    const q = getQ(m, n);
    const cls = ['cell', 's-' + q.status];
    if (u.filter && u.filter !== q.status) cls.push('dim');
    if (u.sel === n) cls.push('sel');
    if (q.due && q.due <= t) cls.push('due');
    return `<button class="${cls.join(' ')}" data-act="pick-q" data-m="${m.id}" data-n="${n}">${n}</button>`;
  }).join('');
  return `
    <div class="chips">${chip('weak', '未理解', c.weak)}${chip('ok', '理解', c.ok)}${chip('auto', '自動化', c.auto)}${chip('new', '未着手', c.new)}</div>
    <section class="card"><div class="grid">${cells}</div>
      <div class="mute small" style="margin-top:10px">右上の白い点は今日が復習日の問題</div></section>
    ${u.sel ? questionPanel(m, u.sel) : '<div class="mute small" style="text-align:center">番号をタップすると詳細が出ます</div>'}`;
}

function questionPanel(m, n) {
  const q = getQ(m, n);
  const its = itemsFor(m, n);
  return `<section class="card">
    <div class="mute small">選択中</div>
    <div class="panel-title">問${n} ${q.title ? esc(q.title) : ''}</div>
    <div class="meta"><span>${esc(STATUS[q.status])}</span><span>最終演習 ${agoText(q.last)}</span><span>次回 ${q.due ? dueText(q.due) : '—'}</span><span>演習 ${q.n || 0}回</span><span>連続理解 ${q.streak || 0}</span></div>
    ${its.length ? `<div class="chips" style="margin:6px 0">${its.map((i) => `<span class="badge s-new">${esc(i.name)}</span>`).join('')}</div>` : ''}
    <label>一言タイトル（任意）</label><input class="inp" data-q="title" data-m="${m.id}" data-n="${n}" value="${esc(q.title)}" placeholder="例: 抵当権の物上代位">
    <label>位置・ページ（任意）</label><input class="inp" data-q="loc" data-m="${m.id}" data-n="${n}" value="${esc(q.loc)}" placeholder="例: p.12 / Kindle位置No.1842">
    <label>分からなかった場所・メモ</label><textarea data-q="memo" data-m="${m.id}" data-n="${n}">${esc(q.memo)}</textarea>
    <div class="seg">
      <button data-act="set-status" data-m="${m.id}" data-n="${n}" data-s="new">未着手</button>
      <button data-act="set-status" data-m="${m.id}" data-n="${n}" data-s="weak">未理解</button>
      <button data-act="set-status" data-m="${m.id}" data-n="${n}" data-s="ok">理解</button>
      <button data-act="set-status" data-m="${m.id}" data-n="${n}" data-s="auto">自動化</button>
    </div>
    <div class="row" style="margin-top:12px"><button class="btn primary" data-act="practice-one" data-m="${m.id}" data-n="${n}">この問題を演習</button></div>
  </section>`;
}

function mapView(m, u) {
  const chs = m.chapters || [];
  const items = itemsOf(m);
  const total = items.length;
  const withNote = items.filter((i) => (i.note || '').trim()).length;
  const sel = items.find((i) => i.id === u.item);

  const summary = total
    ? `<section class="card"><div class="mute small">全${total}項目中</div>
        <div class="panel-title">ノートあり${withNote}・空白${total - withNote}</div>
        <div class="progress"><i style="width:${(withNote / total) * 100}%"></i></div></section>`
    : `<section class="card empty"><h2>範囲マップはまだ空です</h2>
        <p>章と項目を作って、問題番号の範囲を紐づけると、項目ごとの理解度が見えます。単元別の管理は任意なので、使わなくても大丈夫です。</p></section>`;

  const tree = chs.map((ch) => `
    <div class="chapter">
      <div class="chapter-head"><span>${esc(ch.name)}</span><button data-act="del-chapter" data-m="${m.id}" data-c="${ch.id}">章を削除</button></div>
      ${ch.items.map((it) => {
        const nums = parseRange(it.range, m.count);
        const ic = counts(m, nums);
        const hasNote = (it.note || '').trim();
        const pct = nums.length ? Math.round((ic.auto / nums.length) * 100) : null;
        return `<button class="node ${hasNote ? '' : 'empty'} ${sel && sel.id === it.id ? 'sel' : ''}" data-act="pick-item" data-m="${m.id}" data-id="${it.id}">
          <span class="circle ${hasNote ? 'on' : ''}"></span><span class="nm">${esc(it.name)}</span>
          <span class="sub">${hasNote ? 'ノート✓' : 'ノートなし'}</span>
          <span class="sub">${nums.length ? `問題${nums.length}` : '問題なし'}</span>
          <span class="sub">${pct === null ? '' : `自動化${pct}%`}</span></button>`;
      }).join('')}
    </div>`).join('');

  const panel = sel ? itemPanel(m, sel) : '';
  const chapterOptions = chs.map((c) => `<option value="${esc(c.name)}"></option>`).join('');

  return `${summary}
    ${chs.length ? `<section class="card">${tree}</section>` : ''}
    ${panel}
    <section class="card">
      <div class="panel-title" style="font-size:15px">項目を追加</div>
      <form data-form="add-item" data-m="${m.id}">
        <label>章</label><input class="inp" name="chapter" list="chs-${m.id}" placeholder="例: 権利関係" required>
        <datalist id="chs-${m.id}">${chapterOptions}</datalist>
        <label>項目名</label><input class="inp" name="name" placeholder="例: 抵当権" required>
        <label>問題番号の範囲（任意）</label><input class="inp" name="range" placeholder="例: 1-12, 15">
        <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">追加</button></div>
      </form>
    </section>
    <details class="card"><summary>目次をまとめて取り込む</summary>
      <form data-form="toc" data-m="${m.id}">
        <p class="mute small" style="margin:0 0 6px">章はそのまま、項目は行頭をインデント（または「-」）にして、末尾に問題番号の範囲を書きます。</p>
        <textarea name="toc" style="min-height:150px" placeholder="権利関係&#10;  意思表示 1-18&#10;  抵当権 19-30&#10;宅建業法&#10;  重要事項説明 31-54"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn primary" type="submit">取り込む</button></div>
      </form>
    </details>`;
}

function itemPanel(m, it) {
  const nums = parseRange(it.range, m.count);
  const c = counts(m, nums);
  const hasNote = (it.note || '').trim();
  return `<section class="card" data-itempanel="${it.id}">
    <div class="mute small">選択中</div>
    <label>項目名</label><input class="inp" data-i="name" data-m="${m.id}" data-id="${it.id}" value="${esc(it.name)}">
    <label>問題番号の範囲（紐づく問題 ${nums.length}問）</label>
    <input class="inp" data-i="range" data-m="${m.id}" data-id="${it.id}" value="${esc(it.range)}" placeholder="例: 1-12, 15">
    <div class="stat3"><div class="weak"><b>${c.weak}</b><span>未理解</span></div><div class="ok"><b>${c.ok}</b><span>理解</span></div><div class="auto"><b>${c.auto}</b><span>自動化</span></div></div>
    ${hasNote ? '' : '<div class="warn">ノートなし。要点を書いておくと見直しに使えます。</div>'}
    <label>ノート（要点メモ）</label>
    <textarea data-i="note" data-m="${m.id}" data-id="${it.id}" style="min-height:110px">${esc(it.note)}</textarea>
    <div class="row" style="margin-top:12px">
      <button class="btn primary" data-act="save-item" data-m="${m.id}" data-id="${it.id}">保存</button>
      <button class="btn" data-act="practice-item" data-m="${m.id}" data-id="${it.id}" ${nums.length ? '' : 'disabled'}>この範囲を演習</button>
      <button class="btn danger" data-act="del-item" data-m="${m.id}" data-id="${it.id}">削除</button>
    </div></section>`;
}

function materialForm(m) {
  const isNew = !m;
  const body = `<section class="card"><form data-form="material" ${m ? `data-m="${m.id}"` : ''}>
    <label>教材名</label><input class="inp" name="name" value="${esc(m?.name || '')}" placeholder="例: 宅建 過去問2023" required>
    <div class="field-row"><div><label>種類</label>
      <select name="kind">${KINDS.map((k) => `<option ${m?.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
      <div><label>問題数</label><input class="inp" name="count" type="number" min="1" max="3000" value="${m?.count || 50}" required></div></div>
    <p class="mute small">問題数は後から増やせます（減らしても記録は残ります）。</p>
    <div class="row" style="margin-top:12px"><button class="btn primary" type="submit">${isNew ? '追加する' : '保存'}</button></div>
  </form></section>
  ${m ? `<button class="btn danger block" data-act="del-material" data-m="${m.id}">この教材を削除</button>` : ''}`;
  render({ title: isNew ? '教材を追加' : '教材の設定', back: isNew ? '/' : `/m/${m.id}`, body });
}

/* ---------- practice ---------- */
function startPractice(queue, back) {
  if (!queue.length) return toast('対象の問題がありません');
  session = { queue, i: 0, sel: null, stats: { weak: 0, ok: 0, auto: 0, skip: 0 }, back };
  go('/practice');
}

function practice() {
  if (!session) return go('/');
  if (session.i >= session.queue.length) return practiceDone();
  const { mid, n } = session.queue[session.i];
  const m = find(mid);
  if (!m) { session = null; return go('/'); }
  const q = getQ(m, n);
  session.sel = null;
  const label = (s, sub) => {
    const r = schedule(q, s);
    const when = r.days === 1 ? '明日' : `${r.days}日後`;
    return `<button data-act="judge-pick" data-s="${s}" class="${s}">${STATUS[s]}<small>${sub || when}${r.status !== s ? '（自動化へ）' : ''}</small></button>`;
  };
  const pct = (session.i / session.queue.length) * 100;
  const body = `
    <div class="progress"><i style="width:${pct}%"></i></div>
    <section class="card q-card">
      <div class="mute small">${esc(m.name)}${q.loc ? ' ・ ' + esc(q.loc) : ''}</div>
      <div class="q-num">問${n}</div>
      <div>${q.title ? esc(q.title) : '&nbsp;'}</div>
      <div class="row center" style="margin-top:8px">${q.status !== 'new' ? `<span class="badge s-${q.status}">前回: ${STATUS[q.status]}</span>` : '<span class="badge s-new">初回</span>'}</div>
    </section>
    <div class="mute small" style="text-align:center">紙やKindleで解いてから判定を選んでください</div>
    <div class="judge" id="judge">${label('weak')}${label('ok')}${label('auto')}</div>
    <section class="card"><label style="margin-top:0">分からなかった場所・メモ</label>
      <textarea id="memo" placeholder="つまずいた理由を一言">${esc(q.memo)}</textarea></section>
    <div class="row grow"><button class="btn" data-act="skip">スキップ</button><button class="btn primary" id="next" data-act="judge-next" disabled>判定して次へ</button></div>`;
  render({
    title: `演習 ${session.i + 1}/${session.queue.length}`, body,
    actions: '<button class="icon-btn" data-act="exit-practice" aria-label="終了">×</button>',
  });
}

function practiceDone() {
  const s = session.stats;
  const back = session.back || '/';
  render({
    title: '演習おわり',
    body: `<section class="card empty"><h2>${session.queue.length}問おつかれさま</h2>
      <p>未理解 ${s.weak} ・ 理解 ${s.ok} ・ 自動化 ${s.auto}${s.skip ? ` ・ スキップ ${s.skip}` : ''}</p>
      <div class="row center"><a class="btn primary" href="#${back}" data-act="end-session">戻る</a></div></section>`,
  });
}

/* ---------- notes ---------- */
function notesView() {
  const f = ui.notes;
  const rows = [];
  for (const m of state.materials) {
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
    .map((r) => `【問${r.n}】${r.q.title ? '要約: ' + r.q.title : r.m.name}\n→ 自分のメモ：${r.q.memo || '（メモなし）'}`).join('\n\n');

  const chip = (act, k, v, label) => `<button class="chip ${f[k] === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${esc(label)}</button>`;
  const body = `
    <div class="chips"><span class="mute small" style="align-self:center">教材</span>${chip('nf-mid', 'mid', 'all', 'すべて')}${state.materials.map((m) => chip('nf-mid', 'mid', m.id, m.name)).join('')}</div>
    <div class="chips"><span class="mute small" style="align-self:center">判定</span>${chip('nf-s', 's', 'weak', '未理解')}${chip('nf-s', 's', 'ok', '理解')}${chip('nf-s', 's', 'all', 'すべて')}</div>
    <div class="chips"><span class="mute small" style="align-self:center">期間</span>${chip('nf-p', 'p', 'today', '今日')}${chip('nf-p', 'p', 'week', '今週')}${chip('nf-p', 'p', 'all', 'すべて')}</div>
    <section class="card">
      ${rows.length ? rows.map((r) => `<label class="note-item" style="margin:0;color:inherit;font-size:inherit">
          <input type="checkbox" data-act="nsel" data-k="${r.key}" ${f.sel.includes(r.key) ? 'checked' : ''}>
          <div><div class="t">問${r.n} ${r.q.title ? esc(r.q.title) : ''} <span class="badge s-${r.q.status}">${STATUS[r.q.status]}</span></div>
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

/* ---------- settings ---------- */
function settingsView() {
  const q = state.materials.reduce((a, m) => a + Object.keys(m.questions).length, 0);
  const body = `
    <section class="card">
      <div class="panel-title" style="font-size:15px">復習のルール</div>
      <p class="mute small" style="margin:4px 0 0">未理解 → 翌日 ／ 理解 → 3日後 → 7日後 ／ 理解を3回連続で自動化（30日後）。自動化を直接選んでも30日後に出題されます。自動化から「理解」に落ちたら、あと2回理解で再び自動化になります。</p>
    </section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">バックアップ</div>
      <p class="mute small" style="margin:4px 0 10px">データはこの端末のブラウザ内にだけ保存されます（教材${state.materials.length}件・記録${q}件）。機種変更やブラウザのデータ削除に備えて、ときどき書き出してください。</p>
      <div class="row"><button class="btn primary" data-act="export">書き出す</button>
        <label class="btn" style="margin:0;color:var(--text);font-size:14px">読み込む<input type="file" accept="application/json" id="import" hidden></label></div>
    </section>
    <button class="btn danger block" data-act="reset-all">すべてのデータを削除</button>`;
  render({ title: '設定', tab: 'settings', body });
}

/* ---------- router ---------- */
function route() {
  const p = (location.hash.slice(1) || '/').split('/').filter(Boolean);
  if (p[0] !== 'practice' && session && session.i >= session.queue.length) session = null;
  if (!p.length) return home();
  if (p[0] === 'new') return materialForm(null);
  if (p[0] === 'm' && p[1]) {
    const m = find(p[1]);
    if (!m) return go('/');
    if (p[2] === 'edit') return materialForm(m);
    return detail(m, p[2] === 'map' ? 'map' : 'q');
  }
  if (p[0] === 'practice') return practice();
  if (p[0] === 'notes') return notesView();
  if (p[0] === 'settings') return settingsView();
  go('/');
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });

/* ---------- events ---------- */
const acts = {
  sample() {
    const m = {
      id: uid(), name: '宅建 過去問（サンプル）', kind: '過去問', count: 50, questions: {},
      chapters: parseToc('権利関係\n  意思表示 1-5\n  抵当権 6-12\n  相続 13-14\n宅建業法\n  重要事項説明 15-30\n  8種制限 31-40\n法令上の制限\n  都市計画法 41-50'),
    };
    state.materials.push(m); save(); route();
  },
  'practice-due'() { startPractice(dueList().map(({ mid, n }) => ({ mid, n })), '/'); },
  'practice-mat-due'(el) { startPractice(dueList([el.dataset.m]).map(({ mid, n }) => ({ mid, n })), `/m/${el.dataset.m}`); },
  'practice-weak'(el) {
    const m = find(el.dataset.m);
    const pick = (s) => allNums(m).filter((n) => getQ(m, n).status === s).map((n) => ({ mid: m.id, n }));
    startPractice([...pick('weak'), ...pick('ok')], `/m/${m.id}`);
  },
  'practice-all'(el) { const m = find(el.dataset.m); startPractice(allNums(m).map((n) => ({ mid: m.id, n })), `/m/${m.id}`); },
  'practice-one'(el) { startPractice([{ mid: el.dataset.m, n: +el.dataset.n }], `/m/${el.dataset.m}`); },
  'practice-item'(el) {
    const m = find(el.dataset.m);
    const it = itemsOf(m).find((i) => i.id === el.dataset.id);
    startPractice(parseRange(it.range, m.count).map((n) => ({ mid: m.id, n })), `/m/${m.id}/map`);
  },
  filter(el) { const u = mui(find(el.dataset.m)); u.filter = u.filter === el.dataset.s ? null : el.dataset.s; route(); },
  'pick-q'(el) { const u = mui(find(el.dataset.m)); u.sel = u.sel === +el.dataset.n ? null : +el.dataset.n; route(); },
  'set-status'(el) {
    const m = find(el.dataset.m); const n = +el.dataset.n; const s = el.dataset.s;
    if (s === 'new') setQ(m, n, { status: 'new', streak: 0, due: null, last: null });
    else judge(m, n, s);
    toast(`問${n}を「${STATUS[s]}」にしました`); route();
  },
  'pick-item'(el) { const u = mui(find(el.dataset.m)); u.item = u.item === el.dataset.id ? null : el.dataset.id; route(); },
  'save-item'(el) {
    const m = find(el.dataset.m);
    const it = itemsOf(m).find((i) => i.id === el.dataset.id);
    const panel = $app.querySelector(`[data-itempanel="${it.id}"]`);
    panel.querySelectorAll('[data-i]').forEach((f) => { it[f.dataset.i] = f.value; });
    save(); toast('保存しました'); route();
  },
  'del-item'(el) {
    if (!confirm('この項目を削除しますか？')) return;
    const m = find(el.dataset.m);
    m.chapters.forEach((c) => { c.items = c.items.filter((i) => i.id !== el.dataset.id); });
    mui(m).item = null; save(); route();
  },
  'del-chapter'(el) {
    if (!confirm('この章と中の項目をすべて削除しますか？')) return;
    const m = find(el.dataset.m);
    m.chapters = m.chapters.filter((c) => c.id !== el.dataset.c); save(); route();
  },
  'del-material'(el) {
    const m = find(el.dataset.m);
    if (!confirm(`「${m.name}」と記録をすべて削除しますか？`)) return;
    state.materials = state.materials.filter((x) => x.id !== m.id); save(); go('/');
  },
  'judge-pick'(el) {
    session.sel = el.dataset.s;
    document.querySelectorAll('#judge button').forEach((b) => b.classList.toggle('on', b === el));
    document.getElementById('next').disabled = false;
  },
  'judge-next'() {
    if (!session.sel) return;
    const { mid, n } = session.queue[session.i];
    judge(find(mid), n, session.sel, document.getElementById('memo').value);
    session.stats[session.sel]++;
    session.i++; route();
  },
  skip() { session.stats.skip++; session.i++; route(); },
  'exit-practice'() { const b = session.back || '/'; session = null; go(b); },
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
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    a.download = `jidouka-study-backup-${today().replace(/-/g, '')}.json`;
    a.click(); URL.revokeObjectURL(a.href);
  },
  'reset-all'() {
    if (!confirm('すべてのデータを削除します。元に戻せません。')) return;
    state = { materials: [] }; save(); go('/'); route();
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const fn = acts[el.dataset.act];
  if (fn) fn(el);
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.act === 'nsel') return acts.nsel(el);
  if (el.id === 'import') {
    const file = el.files[0]; if (!file) return;
    file.text().then((t) => {
      const s = JSON.parse(t);
      if (!s || !Array.isArray(s.materials)) throw new Error('bad');
      if (!confirm('今のデータを置き換えます。よろしいですか？')) return;
      state = s; save(); toast('読み込みました'); route();
    }).catch(() => toast('読み込めませんでした'));
    return;
  }
  // 入力欄は変更時に静かに保存（再描画しない）
  if (el.dataset.q) { setQ(find(el.dataset.m), +el.dataset.n, { [el.dataset.q]: el.value }); }
  else if (el.dataset.i) {
    const it = itemsOf(find(el.dataset.m)).find((i) => i.id === el.dataset.id);
    if (it) { it[el.dataset.i] = el.value; save(); }
  }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(f));
  const kind = f.dataset.form;
  if (kind === 'material') {
    const count = Math.max(1, Math.min(3000, parseInt(d.count, 10) || 1));
    if (f.dataset.m) {
      Object.assign(find(f.dataset.m), { name: d.name.trim(), kind: d.kind, count }); save(); go(`/m/${f.dataset.m}`);
    } else {
      const m = { id: uid(), name: d.name.trim(), kind: d.kind, count, questions: {}, chapters: [] };
      state.materials.push(m); save(); go(`/m/${m.id}`);
    }
  } else if (kind === 'add-item') {
    const m = find(f.dataset.m);
    mergeChapters(m, [{ id: uid(), name: d.chapter.trim(), items: [{ id: uid(), name: d.name.trim(), range: (d.range || '').trim(), note: '' }] }]);
    toast('追加しました'); route();
  } else if (kind === 'toc') {
    const m = find(f.dataset.m);
    const chapters = parseToc(d.toc || '');
    if (!chapters.length) return toast('読み取れる行がありません');
    mergeChapters(m, chapters); toast('取り込みました'); route();
  }
});

route();
