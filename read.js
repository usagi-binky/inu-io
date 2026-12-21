'use strict';

/* ============================================================
   読解（教科書のページと対応する文章問題）
   本文はアプリに入れず、教科書を開いたまま「問題だけ」を1問ずつ解く。
   - 作品（ページ）ごとのセットに分かれ、ページ・行の順に出る
   - 選択・複数選択・〇×は自動で採点、抜き出しは自分で答えを書いて確かめる
   - 一問一答の教材・今日の復習・つまずきノートには混ざらない（記録は state.reads の中だけ）
   読み込みは「AIでまとめて作る」に、kind が「読解」の JSON を貼り付ける。
   app.js より先に読み込む（関数と readActs を定義するだけ。state などは呼ばれたときに参照する）。
   ============================================================ */

const RD_TYPES = ['choice', 'multi', 'short', 'tf', 'order']; // order=並べ替え（items を正しい順に書く。表示のときにシャッフルする）
/* 読解の kind。「英文読解」は、本文を読む → 頭でイメージ → 自分の言葉で書く → 模範と比べる、の段落ごとの教材（type は 'para'） */
const rdIsRead = (x) => !!x && ['読解', '英文読解', '英作文', '並べ替え', '単位ラボ', '数学キー', '4択'].includes(rdClip(x.kind, 20));
/* 「単位ラボ」は、物理の単位の隠し教材（unit.js）。問題は unit.js の中の自作のものだけで、JSON は出すための合図 */
/* 「英作文」は、英文読解と同じ形のデータ（text=英文、model=和訳）で、和訳を見て自分で英文を書き、本物の英文と比べる（r.write） */
const rdUnit = (r) => (r.eng && !r.write ? '段落' : '問');
const rdKindName = (r) => (r.quiz ? '4択ドリル' : r.mkey ? '数学キー' : r.unit ? '単位ラボ' : r.write ? '英作文' : r.eng ? '英文読解' : r.order ? '並べ替え' : '読解');
const rdWorkName = (r) => (r.quiz || r.mkey || r.unit ? '分野' : r.write ? '長文' : r.eng ? '長文' : '作品');
const rdReads = () => (state.reads = Array.isArray(state.reads) ? state.reads : []);
const rdFind = (id) => rdReads().find((r) => r.id === id);
const rdHash = (s) => { let h = 5381; for (const ch of String(s)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return h.toString(36); };
const rdNorm = (s) => String(s ?? '').normalize('NFKC').replace(/[\s、。，．,.「」『』（）()・〜~！？!?]/g, '').toLowerCase();
const rdTf = (s) => (/^[〇○◯oO]$/.test(String(s).trim()) ? '〇' : '×');
const rdClip = (v, n) => String(v ?? '').trim().slice(0, n);
function rdPos(ref) {
  const s = String(ref || '');
  const p = /P\s*(\d+)/i.exec(s);
  const l = /(\d+)\s*行目/.exec(s.replace(/P\s*\d+/i, ''));
  return [p ? +p[1] : 0, l ? +l[1] : 0];
}
const rdShuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/* AIや自作JSONの materials のうち、kind が「読解」のものを読解教材にする */
/* 英文読解: passages[].paras[]（text=英文、model=模範のイメージ、exp=任意の解説）を、段落1つ=1問にする */
function engFromJson(x, i) {
  const write = rdClip(x.kind, 20) === '英作文';
  const used = new Set();
  const sets = (Array.isArray(x.passages) ? x.passages : []).slice(0, 50).map((ps, pi) => {
    const title = rdClip(ps && ps.title, 40) || `長文${pi + 1}`;
    const base = rdClip(ps && ps.ref, 60);
    const qs = [];
    (Array.isArray(ps && ps.paras) ? ps.paras : []).slice(0, 100).forEach((pa) => {
      const text = rdClip(pa && pa.text, 2000);
      if (!text || (write && !rdClip(pa.model, 1500))) return; // 英作文は、和訳（model）がないと問題にならない
      let id = rdHash(`${title}|${text}`), k = 1;
      while (used.has(id)) id = rdHash(`${title}|${text}|${k++}`);
      used.add(id);
      const n = qs.length + 1;
      const ref = [base, write ? `${n}問目` : `第${n}段落`].filter(Boolean).join('、');
      // 英作文: 問題は和訳、答えは英文。英文読解: 問題は英文、答えは模範の訳
      qs.push({ id, type: 'para', q: write ? rdClip(pa.model, 1500) : text, a: write ? text : rdClip(pa.model, 1500), wrong: [], correct: [], ref, exp: rdClip(pa.exp, 600) });
    });
    return qs.length ? { id: `s${rdHash(title)}`, title, pages: base, qs } : null;
  }).filter(Boolean);
  if (!sets.length) return null;
  return { id: uid(), name: rdClip(x.name, 80) || `${write ? '英作文' : '英文読解'}${i + 1}`, eng: true, ...(write ? { write: true } : {}), sets, res: {} };
}

function readsFromJson(mats) {
  return (Array.isArray(mats) ? mats : []).filter(rdIsRead).slice(0, 10).map((x, i) => {
    if (rdClip(x.kind, 20) === '単位ラボ') return ulFromJson(x);
    if (rdClip(x.kind, 20) === '数学キー') return mxFromJson(x);
    if (rdClip(x.kind, 20) === '4択') return qzFromJson(x, i); // quiz.js
    if (['英文読解', '英作文'].includes(rdClip(x.kind, 20))) return engFromJson(x, i);
    const used = new Set();
    const works = new Map();
    (Array.isArray(x.cards) ? x.cards : []).slice(0, 3000).forEach((c, idx) => {
      // 並べ替え: items は正しい順（何個でもよい。2〜40個）。答えは「A→B→C」にして持つ
      const isOrder = rdClip(x.kind, 20) === '並べ替え' || (c && c.type === 'order');
      const items = isOrder ? (Array.isArray(c.items) ? c.items : []).map((w) => rdClip(w, 200)).filter(Boolean).slice(0, 40) : [];
      if (isOrder && items.length < 2) return;
      const q = rdClip(c && c.q, 300) || (isOrder ? '正しい順に並べなさい。' : '');
      // 複数選択は correct（正解の配列）だけで書かれることがある（README の書き方）。そのときは correct を答えにする
      const a = isOrder ? rdClip(items.join('→'), 2000) : rdClip(c && c.a, 300) || (c && c.type === 'multi' && Array.isArray(c.correct) ? rdClip(c.correct.map((w) => rdClip(w, 300)).filter(Boolean).join('、'), 300) : '');
      if (!q || !a) return;
      let type = isOrder ? 'order' : RD_TYPES.includes(c.type) && c.type !== 'order' ? c.type : 'short';
      const wrong = (Array.isArray(c.wrong) ? c.wrong : []).map((w) => rdClip(w, 300)).filter(Boolean).slice(0, 8);
      let correct = [];
      if (type === 'multi') correct = (Array.isArray(c.correct) && c.correct.length ? c.correct : a.split('、')).map((w) => rdClip(w, 300)).filter(Boolean).slice(0, 8);
      if (type === 'choice' && !wrong.length) type = 'short';
      if (type === 'multi' && (!wrong.length || !correct.length)) type = 'short';
      let id = rdHash(`${q}|${a}`), k = 1;
      while (used.has(id)) id = rdHash(`${q}|${a}|${k++}`);
      used.add(id);
      const work = rdClip(c.work, 40) || 'その他';
      if (!works.has(work)) works.set(work, []);
      works.get(work).push({ id, type, q, a, wrong, correct, ...(isOrder ? { items } : {}), ref: rdClip(c.ref, 80), exp: rdClip(c.exp, 400), idx });
    });
    const sets = [...works.entries()].map(([title, qs], wi) => {
      qs.sort((p, q) => { const a = rdPos(p.ref), b = rdPos(q.ref); return (a[0] - b[0]) || (a[1] - b[1]) || (p.idx - q.idx); });
      const pages = qs.map((q) => rdPos(q.ref)[0]).filter(Boolean);
      const lo = Math.min(...pages), hi = Math.max(...pages);
      return {
        id: `s${rdHash(title)}`, title, wi,
        pages: pages.length ? (lo === hi ? `P${lo}` : `P${lo}〜${hi}`) : '',
        lo: pages.length ? lo : 99999,
        qs: qs.map(({ idx, ...rest }) => rest),
      };
    });
    sets.sort((a, b) => (a.lo - b.lo) || (a.wi - b.wi));
    sets.forEach((s) => { delete s.lo; delete s.wi; });
    if (!sets.length) return null;
    const order = rdClip(x.kind, 20) === '並べ替え';
    return { id: uid(), name: rdClip(x.name, 80) || `${order ? '並べ替え' : '読解'}${i + 1}`, ...(order ? { order: true } : {}), sets, res: {} };
  }).filter(Boolean);
}
const readTotal = (r) => r.sets.reduce((n, s) => n + s.qs.length, 0);

/* 同じ名前の読解教材があれば、問題を入れ替えて、解いた記録は問題が残っているものだけ引き継ぐ */
function readsAdd(list) {
  let added = 0, updated = 0;
  for (const r of list) {
    const ex = rdReads().find((x) => x.name.trim() === r.name.trim());
    if (ex) {
      const ids = new Set(r.sets.flatMap((s) => s.qs.map((q) => q.id)));
      ex.sets = r.sets; ex.eng = !!r.eng; ex.write = !!r.write; ex.order = !!r.order; ex.unit = !!r.unit; ex.mkey = !!r.mkey; ex.quiz = !!r.quiz;
      ex.res = Object.fromEntries(Object.entries(ex.res || {}).filter(([k]) => ids.has(k)));
      if (ex.sq) ex.sq = Object.fromEntries(Object.entries(ex.sq).filter(([k]) => ids.has(k))); // 4択ドリルの復習の記録
      updated++;
    } else { rdReads().push(r); added++; }
  }
  save();
  return { added, updated };
}

function readCounts(r, sets = r.sets) {
  const res = r.res || {};
  const c = { total: 0, ok: 0, ng: 0, none: 0 };
  for (const s of sets) for (const q of s.qs) {
    c.total++;
    const e = res[q.id];
    if (!e) c.none++; else if (e.ok) c.ok++; else c.ng++;
  }
  return c;
}

/* 教材タブに出す、読解教材の一覧 */
function readsSection() {
  const list = rdReads().filter((r) => !r.hidden); // 非表示にした読解は、教材タブに出さない
  if (!list.length) return '';
  return `<div class="section-head"><span class="section-title">別枠教材</span></div>
    <div class="mats">${list.map((r) => {
      const c = readCounts(r);
      return `<a class="card mat" href="#/read/${r.id}">
        <div class="mat-head"><div><div class="mat-name">${esc(r.name)}</div><div class="mute small">${rdKindName(r)} ・ ${c.total}${rdUnit(r)} ・ ${r.sets.length}${rdWorkName(r)}</div></div>
        ${c.ng ? `<span class="pill">間違い ${c.ng}</span>` : ''}</div>
        ${bar({ auto: c.ok, ok: 0, weak: c.ng }, c.total)}
        <div class="legend small"><span><i class="dot auto"></i>正解 ${c.ok}</span><span><i class="dot weak"></i>間違い ${c.ng}</span><span><i class="dot new"></i>未回答 ${c.none}</span></div></a>`;
    }).join('')}</div>`;
}

/* 読み込み前の確認用 */
function readsPreview(list) {
  return list.map((r) => `<div class="ai-mat"><div class="mat-name">${esc(r.name)}</div>
    <div class="mute small">${rdKindName(r)} ・ ${readTotal(r)}${rdUnit(r)} ・ ${r.sets.length}${rdWorkName(r)}${rdReads().some((x) => x.name.trim() === r.name.trim()) ? ' ・ 同じ名前の読解教材を上書き（解いた記録は残る）' : ''}</div>
    <details><summary class="mute small">${r.quiz || r.mkey || r.unit ? '分野を見る' : '作品とページを見る'}</summary><div class="ai-toc">${r.sets.map((s) => `<div>・${esc(s.title)} ${esc(s.pages)} （${s.qs.length}問）</div>`).join('')}</div></details></div>`).join('');
}

/* ---------- 読解教材のトップ ---------- */
function readHome(r) {
  const c = readCounts(r);
  const body = `
    <section class="card">
      <div class="mat-head"><div><div class="mat-name">${esc(r.name)}</div><div class="mute small">${rdKindName(r)} ・ ${c.total}${rdUnit(r)} ・ ${r.sets.length}${rdWorkName(r)}</div></div></div>
      ${bar({ auto: c.ok, ok: 0, weak: c.ng }, c.total)}
      <div class="legend small"><span><i class="dot auto"></i>正解 ${c.ok}</span><span><i class="dot weak"></i>間違い ${c.ng}</span><span><i class="dot new"></i>未回答 ${c.none}</span></div>
      <p class="mute small" style="margin:10px 0 0">${r.mkey ? '問題文の中の決まった言い回し（キー）に色がついています。キーを読みかえて、最初の一手を4つから選びます。数学Ⅰ・A・Ⅱ・B・Ⅲ・C の分野でしぼれます。' : r.unit ? '電卓のキーで式を組んで、単位が目標と一致するかを確かめます。分野のチップでキーが入れかわります。' : r.order ? '項目を動かして、正しい順に並べます。' : r.write ? '和訳を見て、自分で英文を書き、本物の英文と比べます。' : r.eng ? '段落ごとに、読む → 頭でイメージ → 自分の言葉で書く → 模範と比べる、の順に進みます。' : '本文は出ません。教科書を開いて、出てくるページと行を見ながら解きます。'}</p>
      <div class="row grow" style="margin-top:10px"><a class="btn primary" href="#/read/${r.id}/all">テスト</a></div></section>
    <div class="row center" style="margin-top:8px"><button class="btn sm danger" data-act="rd-del" data-r="${r.id}">${r.unit || r.mkey ? 'この教材' : 'この読解教材'}を削除</button></div>`;
  render({ title: r.name, back: '/mats', body });
}

/* ---------- 解く前の設定（範囲・並び順・続けて解く数）と、解く画面 ---------- */
let rdRun = null, rdSet = null;
const RD_COUNTS = [5, 10, 20, 'all'];
/* 選んだ作品（sid は 'all'・作品のid・作品のidの配列のどれか。何も選んでいなければ全部） */
function rdSelSets(r, sid) {
  const ids = sid === 'all' ? [] : [].concat(sid || []);
  return ids.length ? r.sets.filter((s) => ids.includes(s.id)) : r.sets;
}
function rdBaseQs(r, sid) {
  return rdSelSets(r, sid).flatMap((s) => s.qs.map((q) => ({ ...q, work: s.title })));
}
/* 範囲: next=続き（まだ解いていない＋間違い）／fresh=未回答／ng=間違い／all=全部 */
function rdScope(r, qs, k) {
  if (r.quiz) return qzScope(r, qs, k); // 4択ドリルは、一問一答と同じ「続き」「今日の復習」（quiz.js）
  const res = r.res || {};
  if (k === 'all') return qs;
  return qs.filter((q) => { const e = res[q.id]; return k === 'next' ? !e || !e.ok : k === 'fresh' ? !e : !!e && !e.ok; });
}
function readView(p) {
  const r = rdFind(p[1]);
  if (!r) return go('/mats');
  if (!p[2]) return r.quiz ? qzHome(r) : readHome(r);
  const key = p.slice(1).join('/');
  if (p[2] === 'weak' && (!rdRun || rdRun.key !== key)) return go(`/read/${r.id}`); // 4択ドリルの「苦手な分野から」は、教材ページから始める
  if (!rdRun || rdRun.key !== key) return readSetup(r, p, key);
  return readRun(r);
}

function readSetup(r, p, key) {
  if (!rdSet || rdSet.key !== key) {
    const all = rdBaseQs(r, p[2]);
    // 並べ替えだけの教材は、ランダムが初期値。ほかは、ページ・行の順
    rdSet = { key, rid: r.id, p, sids: p[2] === 'all' ? [] : [p[2]], range: p[3] === 'ng' ? 'ng' : p[3] === 'due' && r.quiz ? 'due' : 'next', order: all.length && all.every((q) => q.type === 'order') ? 'random' : 'seq', count: 10 };
    if (rdSet.range === 'next' && !rdScope(r, all, 'next').length) rdSet.range = 'all';
  }
  const u = rdSet, unit = rdUnit(r);
  const all = rdBaseQs(r, u.sids);
  const c = readCounts(r, rdSelSets(r, u.sids));
  const n = rdScope(r, all, u.range).length;
  const size = u.count === 'all' ? n : u.count;
  const rounds = size ? Math.ceil(n / size) : 0;
  const chip = (k, v, label) => `<button class="chip ${u[k] === v ? 'on' : ''}" data-act="rd-set" data-k="${k}" data-v="${v}">${label}</button>`;
  const workChip = (v, label) => `<button class="chip ${v === 'all' ? (u.sids.length ? '' : 'on') : u.sids.includes(v) ? 'on' : ''}" data-act="rd-work" data-v="${v}">${label}</button>`;
  const ranges = r.quiz ? [['next', '続き'], ['due', '今日の復習'], ['fresh', '未回答'], ['ng', '間違い'], ['all', '全部']] : [['next', '続き'], ['fresh', '未回答'], ['ng', '間違い'], ['all', '全部']];
  const body = `
    <section class="card">${bar({ auto: c.ok, ok: 0, weak: c.ng }, c.total)}
      <div class="legend small"><span><i class="dot auto"></i>正解 ${c.ok}</span><span><i class="dot weak"></i>間違い ${c.ng}</span><span><i class="dot new"></i>未回答 ${c.none}</span></div></section>
    <section class="card">
      ${r.sets.length > 1 ? `<div class="panel-title" style="font-size:15px">${rdWorkName(r)}<span class="mute small" style="font-weight:400;margin-left:8px">いくつでも選べます</span></div>
      <div class="chips" style="margin:8px 0 14px">${workChip('all', `全部 ${readTotal(r)}`)}${r.sets.map((s) => workChip(s.id, `${esc(s.title)} ${s.qs.length}`)).join('')}</div>` : ''}
      <div class="panel-title" style="font-size:15px">範囲</div>
      <div class="chips" style="margin-top:8px">${ranges.map(([k, label]) => chip('range', k, `${label} ${rdScope(r, all, k).length}`)).join('')}</div>
      <div class="panel-title" style="font-size:15px;margin-top:14px">並び順</div>
      <div class="chips" style="margin-top:8px">${chip('order', 'seq', '順番')}${chip('order', 'random', 'ランダム')}</div>
      <div class="panel-title" style="font-size:15px;margin-top:14px">${r.quiz ? '解く数' : '続けて解く数'}</div>
      <div class="chips" style="margin-top:8px">${RD_COUNTS.map((v) => chip('count', v, v === 'all' ? '全部' : `${v}${unit}`)).join('')}</div>
      <p class="mute small" style="margin:10px 0 0">${r.quiz ? '「続き」は、まだ解いていない問題と、復習日が来た問題です（一問一答と同じ）。' : `「続き」は、まだ解いていない${unit === '問' ? '問題' : unit}と、前回間違えた${unit === '問' ? '問題' : unit}です。`}${r.quiz ? `「順番」は、入れた順です。4択は${QZ_SCREEN}問ずつまとめて答え合わせ、並べ替えはそのあとに1問ずつ出ます。${n ? `${Math.min(n, size || n)}問を解きます。` : ''}` : r.mkey ? '「順番」は、やさしい順（基本 → 標準 → 応用）です。分野をしぼると、その分野の中でやさしい順です。' : r.unit ? '「順番」は、分野ごとに入っている順です。' : '「順番」は、教科書のページ・行の順（並べ替えと英文読解は、書いた順）です。'}${r.quiz ? '' : n ? (rounds > 1 ? `${n}${unit}を${size}${unit}ずつ、${rounds}回に分けます。1回ごとに結果が出て、続きに進めます。` : `${n}${unit}を続けて解きます。`) : ''}</p>
      <div class="row" style="margin-top:12px"><button class="btn primary" data-act="rd-start" ${n ? '' : 'disabled'}>${n ? '始める' : u.range === 'next' ? '解くものはおしまいです' : '対象がありません'}</button></div>
    </section>`;
  render({ title: r.name, back: `/read/${r.id}`, body });
}

function rdOpts(q) {
  if (q.type === 'choice') return rdShuffle([q.a, ...q.wrong]);
  if (q.type === 'multi') return rdShuffle([...q.correct, ...q.wrong]);
  return [];
}

function readRun(r) {
  const run = rdRun;
  const back = `/read/${r.id}`;
  if (run.i >= run.qs.length) return readDone(r);
  if (run.bn && run.i >= run.bs + run.bn) return readBatch(r); // 続けて解く数に着いたら、いったん結果を出す
  const q = run.qs[run.i];
  if (q.type === 'para') return readPara(r);
  if (q.type === 'order') return readOrder(r);
  if (q.type === 'unit') return ulRun(r);
  if (q.type === 'mkey') return mxRun(r);
  if (q.type === 'qz4') return qzBatch(r);
  if (q.type === 'qzord') return qzOrder(r);
  if (!run.opts) run.opts = rdOpts(q);
  const done = run.stage === 'done';
  const pct = (run.i / run.qs.length) * 100;
  const ref = q.ref ? `教科書 ${esc(q.ref)}` : '教科書の該当ページ';
  const typeLabel = { choice: '選択', multi: '複数選択（すべて選ぶ）', tf: '〇か×', short: '書いて答える' }[q.type];

  const optBtn = (text, i) => {
    const isRight = q.type === 'multi' ? q.correct.includes(text) : text === q.a;
    const picked = run.sel.includes(i);
    let cls = picked ? ' sel' : '';
    let mk = q.type === 'multi' ? (picked ? '☑' : '☐') : '';
    if (done) {
      cls = isRight ? ' right' : picked ? ' miss' : '';
      mk = isRight ? (picked || q.type === 'choice' ? '〇' : '選び漏れ') : picked ? '×' : '';
      if (q.type === 'choice' && !isRight && !picked) mk = '';
    }
    const act = done ? '' : q.type === 'multi' ? `data-act="rd-toggle" data-i="${i}"` : `data-act="rd-pick" data-i="${i}"`;
    return `<button type="button" class="rd-opt${cls}" ${act} ${done ? 'disabled' : ''}><span class="mk">${mk}</span><span>${esc(text)}</span></button>`;
  };

  let ans = '';
  if (q.type === 'choice') ans = `<div class="rd-opts">${run.opts.map(optBtn).join('')}</div>`;
  else if (q.type === 'multi') {
    ans = `<div class="rd-opts">${run.opts.map(optBtn).join('')}</div>
      ${done ? '' : `<button class="btn primary block" style="margin-top:10px" data-act="rd-check" ${run.sel.length ? '' : 'disabled'}>答え合わせ</button>`}`;
  } else if (q.type === 'tf') {
    const mk = (v) => {
      const right = rdTf(q.a) === v;
      const picked = run.picked === v;
      const cls = done ? (right ? ' right' : picked ? ' miss' : '') : '';
      return `<button type="button" class="rd-opt${cls}" ${done ? 'disabled' : `data-act="rd-tf" data-v="${v}"`} style="justify-content:center;font-size:22px">${v}</button>`;
    };
    ans = `<div class="rd-opts" style="grid-template-columns:1fr 1fr">${mk('〇')}${mk('×')}</div>`;
  } else {
    // 抜き出し・読み・書き下し: 書いてから答えを見て、合っていたかを自分で決める
    ans = run.stage === 'ask'
      ? `<textarea id="rd-in" rows="2" placeholder="答えを書く（書かずに見るだけでもOK）">${esc(run.typed)}</textarea>
         <button class="btn primary block" style="margin-top:10px" data-act="rd-show">答えを見る</button>`
      : `<div class="mute small">あなたの答え</div><div class="rd-mine">${esc(run.typed) || '（未入力）'}</div>`;
  }

  let fb = '';
  if (run.stage === 'self') {
    fb = `<section class="card q-card"><div class="mute small">正解</div><div class="dk-a">${esc(q.a)}</div>
      <p class="mute small" style="margin:8px 0 10px">表記が少し違うだけなら、合っていたことにしてOK。</p>
      <div class="row grow"><button class="btn" data-act="rd-self" data-v="0">違っていた</button><button class="btn primary" data-act="rd-self" data-v="1">合っていた</button></div></section>`;
  } else if (done) {
    const correctText = q.type === 'multi' ? q.correct.join('\n') : q.a;
    fb = `<section class="card q-card">
      <div class="rd-verdict ${run.lastOk ? 'ok' : 'ng'}">${run.lastOk ? '正解' : '不正解'}</div>
      ${q.type === 'short' || q.type === 'tf' || !run.lastOk ? `<div class="mute small" style="margin-top:8px">正解</div><div class="dk-a" style="white-space:pre-line">${esc(correctText)}</div>` : ''}
      ${q.ref ? `<div class="mute small" style="margin-top:8px">根拠：教科書 ${esc(q.ref)}</div>` : ''}
      ${q.exp ? `<div class="small" style="margin-top:6px">${esc(q.exp)}</div>` : ''}
      </section>
      <button class="btn primary block" data-act="rd-next">${run.i + 1 >= run.qs.length ? '結果を見る' : '次へ'}</button>`;
  }

  const body = `
    <div class="progress"><i style="width:${pct}%"></i></div>
    <section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">
      <div><div class="mute small">${esc(q.work)}</div><div class="rd-ref">📖 ${ref}</div></div>
      <span class="badge s-new">${typeLabel}</span></div></section>
    <section class="card q-card"><div style="text-align:left;line-height:1.7">${esc(q.q)}</div></section>
    ${ans}
    ${fb}`;
  render({
    title: `読解 ${run.i + 1}/${run.qs.length}`, back, body,
    actions: '',
  });
  if (!done && q.type === 'short') {
    const el = document.getElementById('rd-in');
    if (el) el.addEventListener('input', () => { run.typed = el.value; });
  }
}

/* 並べ替え: シャッフルされた項目の「⋮⋮」をつかんで、上下に動かして正しい順に並べる。項目はいくつでもよい。
   つかんだ項目は、斜めにせず真っすぐ上下に動く。画面の端に近づくと、自動でスクロールする。キーボードは、⋮⋮にフォーカスして ↑↓ */
function readOrder(r) {
  const run = rdRun, q = run.qs[run.i];
  const n = q.items.length;
  if (!run.perm) {
    const idx = q.items.map((_, i) => i);
    let p = idx;
    for (let t = 0; t < 8; t++) { p = rdShuffle(idx); if (p.some((v, i) => v !== i)) break; } // 最初から正しい並びで出さない
    run.perm = p;
  }
  const done = run.stage === 'done';
  const ref = q.ref ? `教科書 ${esc(q.ref)}` : '教科書の該当ページ';
  const head = `<div class="progress"><i style="width:${(run.i / run.qs.length) * 100}%"></i></div>
    <section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">
      <div><div class="mute small">${r.unit ? '物理・' : ''}${esc(q.work)}</div><div class="rd-ref">${r.unit ? '公式をならべる' : `📖 ${ref}`}</div></div><span class="badge s-new">${r.unit ? '公式ならべ' : '並べ替え'}</span></div></section>
    <section class="card q-card"><div style="text-align:left;line-height:1.7">${esc(q.q)}</div></section>`;
  let body;
  if (!done) {
    body = `${head}<div class="rd-opts" id="rd-list">${run.perm.map((orig) => `<div class="rd-opt rd-drag" data-o="${orig}"><button type="button" class="rd-grip" aria-label="つかんで動かす（↑↓キーでも動かせます）">⋮⋮</button><span>${esc(q.items[orig])}</span></div>`).join('')}</div>
      <div class="mute small" style="text-align:center;margin:10px 0">⋮⋮をつかんで動かして、正しい順に並べよう（${n}個）</div>
      <button class="btn primary block" data-act="rd-ord-check">答え合わせ</button>`;
  } else {
    const hit = run.perm.filter((orig, k) => orig === k).length;
    // 左に「あなた」、右に「正解」を同じ段でそろえて並べる。ずれた段は、あなた側に色を付ける
    body = `${head}
      <div class="rd-verdict ${run.lastOk ? 'ok' : 'ng'}" style="margin:4px 2px 8px">${run.lastOk ? '正解' : `不正解（${hit} / ${n} が正しい位置）`}</div>
      <div class="rd-cols"><div class="rd-colh">あなた</div><div class="rd-colh">正解</div>${run.perm.map((orig, k) => {
        const ok = orig === k;
        return `<div class="rd-opt ${ok ? 'right' : 'miss'}"><span class="rd-num on">${k + 1}</span><span>${esc(q.items[orig])}</span></div>
          <div class="rd-opt ${ok ? 'right' : 'plain'}"><span class="rd-num on">${k + 1}</span><span>${esc(q.items[k])}</span></div>`;
      }).join('')}</div>
      ${q.exp ? `<section class="card q-card" style="text-align:left;padding:14px 16px;margin-top:10px"><div class="small">${esc(q.exp)}</div></section>` : ''}
      <button class="btn primary block" style="margin-top:10px" data-act="rd-next">${run.i + 1 >= run.qs.length ? '結果を見る' : '次へ'}</button>`;
  }
  render({ title: `${r.unit ? '単位ラボ' : '並べ替え'} ${run.i + 1}/${run.qs.length}`, back: `/read/${r.id}`, body });
  if (!done) rdOrderDrag(run);
}

/* 並べ替えの、つかんで動かす操作（ポインター操作。マウスでも指でも同じ。⋮⋮の上だけ画面スクロールを止める） */
function rdOrderDrag(run) {
  const list = document.getElementById('rd-list');
  if (!list) return;
  const sync = () => { run.perm = [...list.children].map((el) => +el.dataset.o); };
  list.querySelectorAll('.rd-grip').forEach((grip) => {
    const item = grip.closest('.rd-drag');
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
      let pointerY = e.clientY, startDoc = e.clientY + window.scrollY, raf = 0;
      const place = () => {
        item.style.transform = `translateY(${pointerY + window.scrollY - startDoc}px)`; // 真っすぐ上下だけ（斜めにしない）
        for (let guard = 0; guard < 60; guard++) { // 隣の項目の真ん中を越えたら、入れ替える
          const box = item.getBoundingClientRect(), mid = box.top + box.height / 2;
          const next = item.nextElementSibling, prev = item.previousElementSibling;
          let swap = null;
          if (next) { const nb = next.getBoundingClientRect(); if (mid > nb.top + nb.height / 2) swap = next; }
          if (!swap && prev) { const pb = prev.getBoundingClientRect(); if (mid < pb.top + pb.height / 2) swap = prev; }
          if (!swap) break;
          const before = item.offsetTop;
          if (swap === next) list.insertBefore(next, item); else list.insertBefore(prev, item.nextSibling); // つかんでいる項目は動かさず、隣を動かす（動かすとつかみが外れる）
          startDoc += item.offsetTop - before; // 並びが変わった分、つかんだ位置の基準をずらす
          item.style.transform = `translateY(${pointerY + window.scrollY - startDoc}px)`;
        }
      };
      const scrollLoop = () => { // 画面の上下の端に近づいたら、自動でスクロール
        const edge = 90, h = window.innerHeight;
        const v = pointerY < edge ? -Math.ceil((edge - pointerY) / 6) : pointerY > h - edge ? Math.ceil((pointerY - (h - edge)) / 6) : 0;
        if (v) { window.scrollBy(0, v); place(); }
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

/* 英作文: ① 和訳を見て、英文を書く → ② 本物の英文と並べて比べる（ズレのメモ・自己判定は英文読解と同じ） */
function readWrite(r) {
  const run = rdRun, q = run.qs[run.i];
  const step = run.stage === 'self' ? 2 : 1;
  const head = `<div class="progress"><i style="width:${(run.i / run.qs.length) * 100}%"></i></div>
    <section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">
      <div><div class="mute small">${esc(q.work)}</div><div class="rd-ref">📖 ${esc(q.ref)}</div></div>
      <span class="badge s-new">${step === 1 ? '書く' : '比べる'}</span></div></section>
    <section class="card"><div style="text-align:left;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere">${esc(q.q)}</div></section>`;
  const body = step === 1
    ? `${head}<div class="mute small" style="margin:2px 0 6px">この和訳を、自分で英語にしてみよう（模範の英文は答えを見るまで出ません）</div>
      <textarea id="rd-in" rows="5" lang="en" spellcheck="false" autocapitalize="none" placeholder="英語で書く">${esc(run.typed)}</textarea>
      <button class="btn primary block" style="margin-top:10px" data-act="rd-para-show">答えを見る</button>`
    : `${head}
      <section class="card" style="text-align:left;padding:14px 16px"><div class="mute small">あなたの英文</div><div class="rd-mine" style="padding:2px 0 0;line-height:1.7">${esc(run.typed) || '（未入力）'}</div></section>
      <section class="card" style="text-align:left;padding:14px 16px"><div class="mute small">模範の英文</div>
        <div class="rd-en" style="margin-top:2px">${esc(q.a)}</div>
        ${q.exp ? `<div class="small" style="margin-top:10px">${esc(q.exp)}</div>` : ''}</section>
      <section class="card" style="text-align:left;padding:14px 16px"><div class="mute small">どこがズレてた？（メモ）</div>
        <textarea id="rd-memo" class="rd-memo" rows="3" placeholder="例: 時制を間違えた、冠詞を落とした">${esc(((r.res || {})[q.id] || {}).memo || '')}</textarea></section>
      <p class="mute small" style="margin:6px 0 8px;text-align:center">自分の英文はどうだった？</p>
      <div class="row grow"><button class="btn" data-act="rd-grade" data-v="ng">ずれていた</button><button class="btn" data-act="rd-grade" data-v="near">惜しい</button><button class="btn primary" data-act="rd-grade" data-v="ok">合っていた</button></div>`;
  render({ title: `英作文 ${run.i + 1}/${run.qs.length}`, back: `/read/${r.id}`, body });
  if (step === 1) {
    const el = document.getElementById('rd-in');
    if (el) el.addEventListener('input', () => { run.typed = el.value; });
  }
}

/* 英文読解: ① 読む → ② イメージを書く → ③ 模範と比べる（ズレのメモを書いて、自分で判定する） */
function readPara(r) {
  const run = rdRun, q = run.qs[run.i];
  if (r.write) return readWrite(r);
  const step = run.stage === 'self' ? 3 : run.rd ? 2 : 1;
  const head = `<div class="progress"><i style="width:${(run.i / run.qs.length) * 100}%"></i></div>
    <section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">
      <div><div class="mute small">${esc(q.work)}</div><div class="rd-ref">📖 ${esc(q.ref)}</div></div>
      <span class="badge s-new">${['', '読む', '書く', '比べる'][step]}</span></div></section>
    <section class="card"><div class="rd-en">${esc(q.q)}</div></section>`;
  let body;
  if (step === 1) {
    body = `${head}<p class="mute small" style="text-align:center;margin:4px 0">読んだら、頭の中で場面を映像にしてみよう</p>
      <button class="btn primary block" data-act="rd-read">読んだ</button>`;
  } else if (step === 2) {
    body = `${head}<div class="mute small" style="margin:2px 0 6px">いま浮かんだ場面を、自分の言葉で書こう（訳は答えを見るまで出ません）</div>
      <textarea id="rd-in" rows="5" placeholder="自分の言葉で書く">${esc(run.typed)}</textarea>
      <button class="btn primary block" style="margin-top:10px" data-act="rd-para-show">答えを見る</button>`;
  } else {
    body = `${head}
      <section class="card" style="text-align:left;padding:14px 16px"><div class="mute small">あなたの文章</div><div class="rd-mine" style="padding:2px 0 0;line-height:1.7">${esc(run.typed) || '（未入力）'}</div></section>
      <section class="card" style="text-align:left;padding:14px 16px"><div class="mute small">模範のイメージ</div>
        <div class="dk-a" style="margin-top:2px;white-space:pre-line">${esc(q.a) || '（模範がありません）'}</div>
        ${q.exp ? `<div class="small" style="margin-top:10px">${esc(q.exp)}</div>` : ''}</section>
      <section class="card" style="text-align:left;padding:14px 16px"><div class="mute small">どこがズレてた？（メモ）</div>
        <textarea id="rd-memo" class="rd-memo" rows="3" placeholder="例: it = the plan を取り違えた">${esc(((r.res || {})[q.id] || {}).memo || '')}</textarea></section>
      <p class="mute small" style="margin:6px 0 8px;text-align:center">自分の文章はどうだった？</p>
      <div class="row grow"><button class="btn" data-act="rd-grade" data-v="ng">ずれていた</button><button class="btn" data-act="rd-grade" data-v="near">惜しい</button><button class="btn primary" data-act="rd-grade" data-v="ok">合っていた</button></div>`;
  }
  render({ title: `英文読解 ${run.i + 1}/${run.qs.length}`, back: `/read/${r.id}`, body });
  if (step === 2) {
    const el = document.getElementById('rd-in');
    if (el) el.addEventListener('input', () => { run.typed = el.value; });
  }
}

/* 間違えた問題の一覧（結果の画面で使う） */
function rdMiss(r, run, ng) {
  if (!ng.length) return '';
  const qOf = (id) => run.qs.find((q) => q.id === id);
  return `<section class="card"><div class="panel-title" style="font-size:15px">間違えた問題</div>
      ${ng.map((x) => { const q = qOf(x.id), para = q.type === 'para', memo = ((r.res || {})[x.id] || {}).memo; return `<div class="rd-miss"><div class="mute small">${[q.work, q.ref].filter(Boolean).map(esc).join(' ・ ')}</div><div>${esc(para && q.q.length > 80 ? `${q.q.slice(0, 80)}…` : q.q)}</div><div class="small" style="margin-top:4px">${para ? '模範' : '正解'}：<b style="white-space:pre-line">${esc(q.type === 'multi' ? q.correct.join('、') : q.a)}</b></div>${memo ? `<div class="small" style="margin-top:4px">メモ：${esc(memo)}</div>` : ''}</div>`; }).join('')}</section>`;
}

/* 続けて解く数ぶん解いたときの、途中の結果 */
function readBatch(r) {
  const run = rdRun, unit = rdUnit(r);
  const log = run.log.slice(run.bLog);
  const ng = log.filter((x) => !x.ok);
  const left = run.qs.length - run.i;
  const body = `
    <section class="card empty"><h2>${log.length - ng.length} / ${log.length} ${unit} 正解</h2>
      <p>${ng.length ? `間違い ${ng.length}${unit}。` : 'ぜんぶ正解でした。'}残り ${left}${unit}です。</p>
      <div class="row center"><button class="btn primary" data-act="rd-batch-next">続きの${Math.min(run.bn, left)}${unit}へ</button><a class="btn" href="#/read/${r.id}">ここでやめる</a></div></section>
    ${rdMiss(r, run, ng)}`;
  render({ title: '途中の結果', back: `/read/${r.id}`, body });
}

function readDone(r) {
  const run = rdRun;
  const ng = run.log.filter((x) => !x.ok);
  const body = `
    <section class="card empty"><h2>${run.okN} / ${run.qs.length} ${rdUnit(r)} 正解</h2>
      <p>${ng.length ? `間違い ${ng.length}${rdUnit(r)}は、下から続けてやり直せます。` : 'ぜんぶ正解でした。'}</p>
      ${r.quiz ? qzDoneNote(run) : ''}
      <div class="row center">${ng.length ? '<button class="btn primary" data-act="rd-retry">間違いをやり直す</button>' : ''}<a class="btn" href="#/read/${r.id}">教材に戻る</a></div></section>
    ${rdMiss(r, run, ng)}`;
  render({ title: r.quiz ? '4択ドリルの結果' : r.mkey ? '問題文のキーの結果' : r.unit ? '単位ラボの結果' : '読解の結果', back: `/read/${r.id}`, body });
}

function rdRecord(ok, picked, extra) {
  const run = rdRun, r = rdFind(run.rid), q = run.qs[run.i];
  if (!r || run.stage === 'done') return;
  r.res = r.res || {};
  const e = r.res[q.id] || { n: 0, ng: 0 };
  e.n++; if (!ok) e.ng++;
  e.ok = ok; e.last = today();
  if (extra) Object.assign(e, extra);
  r.res[q.id] = e;
  save();
  run.okN += ok ? 1 : 0;
  run.log.push({ id: q.id, ok });
  if (extra) return readActs['rd-next'](); // 英文読解は、判定したらそのまま次の段落へ
  run.stage = 'done'; run.lastOk = ok;
  if (picked !== undefined) run.picked = picked;
  readRun(r);
}

const readActs = {
  'rd-pick'(el) {
    const run = rdRun; if (!run || run.stage !== 'ask') return;
    const q = run.qs[run.i], i = +el.dataset.i;
    run.sel = [i];
    rdRecord(run.opts[i] === q.a);
  },
  'rd-toggle'(el) {
    const run = rdRun; if (!run || run.stage !== 'ask') return;
    const i = +el.dataset.i;
    run.sel = run.sel.includes(i) ? run.sel.filter((x) => x !== i) : [...run.sel, i];
    readRun(rdFind(run.rid));
  },
  'rd-check'() {
    const run = rdRun; if (!run || run.stage !== 'ask' || !run.sel.length) return;
    const q = run.qs[run.i];
    const chosen = run.sel.map((i) => run.opts[i]);
    const ok = chosen.length === q.correct.length && chosen.every((t) => q.correct.includes(t));
    rdRecord(ok);
  },
  'rd-tf'(el) {
    const run = rdRun; if (!run || run.stage !== 'ask') return;
    const q = run.qs[run.i], v = el.dataset.v;
    rdRecord(rdTf(q.a) === v, v);
  },
  'rd-show'() {
    const run = rdRun; if (!run || run.stage !== 'ask') return;
    const el = document.getElementById('rd-in');
    run.typed = el ? el.value : run.typed;
    const q = run.qs[run.i];
    // 書いた答えが正解と同じ（表記の違いは無視）なら、そのまま正解にする
    if (rdNorm(run.typed) && rdNorm(run.typed) === rdNorm(q.a)) return rdRecord(true);
    run.stage = 'self';
    readRun(rdFind(run.rid));
  },
  'rd-self'(el) {
    const run = rdRun; if (!run || run.stage !== 'self') return;
    rdRecord(el.dataset.v === '1');
  },
  'rd-set'(el) {
    if (!rdSet) return;
    const v = el.dataset.v;
    rdSet[el.dataset.k] = el.dataset.k === 'count' && v !== 'all' ? +v : v;
    readSetup(rdFind(rdSet.rid), rdSet.p, rdSet.key);
  },
  'rd-work'(el) { // 作品は何個でも選べる（押すたびに、選ぶ・外すが切り替わる。何も選ばなければ全部）
    if (!rdSet) return;
    const r = rdFind(rdSet.rid), v = el.dataset.v;
    if (v === 'all') rdSet.sids = [];
    else if (rdSet.sids.includes(v)) rdSet.sids = rdSet.sids.filter((x) => x !== v);
    else rdSet.sids = [...rdSet.sids, v];
    if (rdSet.range === 'next' && !rdScope(r, rdBaseQs(r, rdSet.sids), 'next').length) rdSet.range = 'all'; // 続きが無い選び方にしたら、全部にする
    readSetup(r, rdSet.p, rdSet.key);
  },
  'rd-start'() {
    const u = rdSet; if (!u) return;
    const r = rdFind(u.rid); if (!r) return;
    let qs = rdScope(r, rdBaseQs(r, u.sids), u.range);
    if (!qs.length) return;
    if (u.order === 'random') qs = rdShuffle(qs);
    else if (r.mkey) qs = mxSortLv(qs); // 数学キーは、分野をまたいでやさしい順
    if (r.quiz) qs = qzSortRun(u.count === 'all' ? qs : qs.slice(0, u.count)); // 4択ドリルは、解く数だけ出す（4択を先にまとめる）
    rdRun = { key: u.key, rid: r.id, qs, i: 0, stage: 'ask', okN: 0, log: [], opts: null, sel: [], typed: '', lastOk: null, bn: u.count === 'all' || r.quiz ? 0 : u.count, bs: 0, bLog: 0 };
    window.scrollTo(0, 0);
    readRun(r);
  },
  'rd-batch-next'() {
    const run = rdRun; if (!run) return;
    run.bs = run.i; run.bLog = run.log.length;
    window.scrollTo(0, 0);
    readRun(rdFind(run.rid));
  },
  'rd-ord-check'() {
    const run = rdRun; if (!run || run.stage !== 'ask') return;
    rdRecord(run.perm.every((orig, k) => orig === k));
  },
  'rd-read'() {
    const run = rdRun; if (!run || run.stage !== 'ask') return;
    run.rd = true; window.scrollTo(0, 0);
    readRun(rdFind(run.rid));
  },
  'rd-para-show'() {
    const run = rdRun; if (!run || run.stage !== 'ask') return;
    const el = document.getElementById('rd-in');
    run.typed = el ? el.value : run.typed;
    run.stage = 'self';
    window.scrollTo(0, 0);
    readRun(rdFind(run.rid));
  },
  'rd-grade'(el) {
    const run = rdRun; if (!run || run.stage !== 'self') return;
    const m = document.getElementById('rd-memo');
    const grade = ['ok', 'near', 'ng'].includes(el.dataset.v) ? el.dataset.v : 'ng';
    rdRecord(grade === 'ok', undefined, { grade, memo: rdClip(m ? m.value : '', 500), mine: rdClip(run.typed, 1500) });
  },
  'rd-next'() {
    const run = rdRun; if (!run) return;
    run.rd = false; run.perm = null;
    run.i++; run.stage = 'ask'; run.opts = null; run.sel = []; run.typed = ''; run.picked = undefined; run.lastOk = null;
    window.scrollTo(0, 0);
    readRun(rdFind(run.rid));
  },
  'rd-retry'() {
    const run = rdRun; if (!run) return;
    const ids = new Set(run.log.filter((x) => !x.ok).map((x) => x.id));
    const qs = run.qs.filter((q) => ids.has(q.id));
    if (!qs.length) return;
    rdRun = { ...run, qs, i: 0, bn: 0, bs: 0, bLog: 0, stage: 'ask', rd: false, perm: null, bt: null, qp: null, okN: 0, log: [], opts: null, sel: [], typed: '', lastOk: null, picked: undefined };
    window.scrollTo(0, 0);
    readRun(rdFind(run.rid));
  },
  async 'rd-del'(el) {
    const r = rdFind(el.dataset.r); if (!r) return;
    if (!(await ask(`「${r.name}」を削除します。解いた記録も消えます。よろしいですか？`, '削除する'))) return;
    state.reads = rdReads().filter((x) => x.id !== r.id);
    save();
    toast('削除しました');
    go('/mats');
  },
};
