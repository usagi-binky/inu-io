'use strict';

/* ============================================================
   4択ドリル（英語の文法・語法など、①〜④から選ぶ問題と、語を並べる並べ替えの別枠教材）
   - 一問一答のJSONのまま貼ってよい。カードの形から自動で見分ける
       4択     : q に「問題文\n① …\n② …\n③ …\n④ …」、a に「② made\n【分野】解説」
       並べ替え: q に「並べ替え：日本語\n（ 語 / 語 / … ）」、a に「英文\n【並べ替え】解説」
     どちらでもないカードがまざっていたら、そのカードはふつうの一問一答として別に作る
   - 4択は1画面に10問まとめて選び、まとめて答え合わせ（間違えた問題は解説が開いた状態で出る）
   - 並べ替えは1問ずつ。語をタップで並べ、並べた語をタップすると戻る
   - 分野（【 】の中）ごとにまとまる。「苦手な分野から」は正解率の低い分野から集める
   - 復習のしかたは一問一答と同じ（FSRS）。1問ずつ復習日を決め、間違えた問題は少しあとの画面にもう一度出る。
     復習日が来てから3回続けて正解すると卒業。「続き」は、まだ解いていない問題と、復習日が来た問題
     （記録は state.reads の r.sq。一問一答の判定 judge をそのまま使う。ホームの今日の復習・計画・つまずきには混ざらない）
   read.js のあと、app.js より先に読み込む。
   ============================================================ */

const QZ_KIND = '4択';
const QZ_NUMS = ['①', '②', '③', '④', '⑤', '⑥'];
const QZ_SCREEN = 10; // 4択を1画面に出す数

/* 【分野】と、その後ろの解説を分ける（a の1行目は答え、2行目から解説） */
function qzExp(rest) {
  const s = String(rest || '').trim();
  const m = /【([^】]{1,30})】/.exec(s);
  const field = m ? m[1].trim() : '';
  const exp = (m ? s.slice(0, m.index) + s.slice(m.index + m[0].length) : s).trim();
  return { field, exp };
}

/* 4択のカード → { stem, opts, ans, field, exp }。形が合わなければ null */
function qzParse4(c) {
  const q = String(c && c.q || ''), a = String(c && c.a || '').trim();
  if (!q || !a) return null;
  const pos = [];
  for (const n of QZ_NUMS) { const p = q.indexOf(n, pos.length ? pos[pos.length - 1] + 1 : 0); if (p < 0) break; pos.push(p); }
  if (pos.length < 3) return null; // ①②③（④）が順に並んでいない
  const stem = q.slice(0, pos[0]).trim();
  const opts = pos.map((p, i) => q.slice(p + 1, i + 1 < pos.length ? pos[i + 1] : q.length).trim());
  if (!stem || opts.some((o) => !o)) return null;
  const [first, ...more] = a.split('\n');
  let ans = QZ_NUMS.findIndex((n) => first.trim().startsWith(n));
  if (ans < 0) ans = opts.findIndex((o) => rdNorm(o) === rdNorm(first)); // 番号なしで答えだけ書いてあるとき
  if (ans < 0 || ans >= opts.length) return null;
  return { stem, opts, ans, ...qzExp(more.join('\n')) };
}

/* 並べ替えのカード → { jp, words, sent, field, exp }。形が合わなければ null */
function qzParseOrd(c) {
  const q = String(c && c.q || '').trim(), a = String(c && c.a || '').trim();
  const h = /^並べ[替か]え\s*[:：]?\s*/.exec(q);
  if (!h || !a) return null;
  const body = q.slice(h[0].length);
  const m = /[（(]([^（）()]*[/／][^（）()]*)[)）]\s*$/.exec(body);
  if (!m) return null;
  const words = m[1].split(/[/／]/).map((w) => w.trim()).filter(Boolean).slice(0, 30);
  const jp = body.slice(0, m.index).trim();
  if (words.length < 2) return null;
  const [sent, ...more] = a.split('\n');
  if (!sent.trim()) return null;
  return { jp, words, sent: sent.trim(), ...qzExp(more.join('\n')) };
}
const qzParse = (c) => qzParse4(c) || qzParseOrd(c);

/* 「AIでまとめて作る」に貼った materials のうち、4択・並べ替えの形のカードを、4択ドリルとして分ける。
   全部がその形なら、その教材を丸ごと4択ドリルに。まざっていたら、4択ドリルと一問一答の2つに分ける */
function qzSplit(mats) {
  const out = [];
  for (const x of Array.isArray(mats) ? mats : []) {
    const k = rdClip(x && x.kind, 20);
    const deckish = x && Array.isArray(x.cards) && (k === QZ_KIND || k === '一問一答' || (!k && !Array.isArray(x.chapters)));
    if (!deckish || k === QZ_KIND) { out.push(x); continue; }
    const hit = [], rest = [];
    x.cards.forEach((c) => (qzParse(c) ? hit : rest).push(c));
    if (hit.length < 3) { out.push(x); continue; } // たまたま形が合っただけのカードでは分けない
    if (!rest.length) { out.push({ ...x, kind: QZ_KIND }); continue; }
    const name = rdClip(x.name, 60) || '4択';
    out.push({ ...x, kind: QZ_KIND, name: `${name}（4択・並べ替え）`, cards: hit });
    out.push({ ...x, cards: rest });
  }
  return out;
}

/* kind「4択」の materials → 4択ドリルの教材（sets＝分野） */
function qzFromJson(x, i) {
  const used = new Set();
  const fields = new Map();
  (Array.isArray(x.cards) ? x.cards : []).slice(0, 3000).forEach((c) => {
    const p4 = qzParse4(c), po = p4 ? null : qzParseOrd(c);
    if (!p4 && !po) return;
    const key = rdClip(c.q, 600);
    let id = `z${rdHash(key)}`, k = 1;
    while (used.has(id)) id = `z${rdHash(`${key}|${k++}`)}`;
    used.add(id);
    const field = rdClip((p4 || po).field, 30) || (po ? '並べ替え' : 'その他');
    const q = p4
      ? { id, type: 'qz4', q: rdClip(p4.stem, 600), opts: p4.opts.map((o) => rdClip(o, 200)), ans: p4.ans, a: `${QZ_NUMS[p4.ans]} ${rdClip(p4.opts[p4.ans], 200)}`, exp: rdClip(p4.exp, 600), ref: '', wrong: [], correct: [] }
      : { id, type: 'qzord', q: rdClip(po.jp, 300) || '正しい順に並べなさい。', words: po.words.map((w) => rdClip(w, 60)), a: rdClip(po.sent, 400), exp: rdClip(po.exp, 600), ref: '', wrong: [], correct: [] };
    if (!fields.has(field)) fields.set(field, []);
    fields.get(field).push(q);
  });
  const sets = [...fields.entries()].map(([title, qs]) => ({ id: `s${rdHash(title)}`, title, pages: '', qs }));
  if (!sets.length) return null;
  // 並べ替えの分野は最後に
  sets.sort((p, q) => (p.qs.every((z) => z.type === 'qzord') ? 1 : 0) - (q.qs.every((z) => z.type === 'qzord') ? 1 : 0));
  return { id: uid(), name: rdClip(x.name, 80) || `4択ドリル${i + 1}`, quiz: true, sets, res: {} };
}

/* ---------- 教材ページ（全体のバーと、始めるボタン） ---------- */
/* 分野ごとの正解率（「苦手な分野から」の並びに使う） */
function qzFieldStats(r) {
  const res = r.res || {};
  return r.sets.map((s) => {
    let ok = 0, done = 0;
    for (const q of s.qs) { const e = res[q.id]; if (e) { done++; if (e.ok) ok++; } }
    return { s, ok, done, rate: done ? ok / done : null };
  }).sort((a, b) => (a.rate === null) - (b.rate === null) || (a.rate ?? 0) - (b.rate ?? 0) || a.done - b.done);
}
/* 苦手な分野から（一問一答の「続き」と同じ流れ）：
   復習日が来た問題・間違えた問題 → まだ解いていない問題、の順に、苦手な分野から全部ならべる。
   10問ずつの画面で解き、間違えた問題は次の画面の先頭に戻る。次の画面の残りは新しい問題で埋まる */
function qzWeakQs(r) {
  const res = r.res || {}, M = qzM(r);
  const st = qzFieldStats(r).filter((x) => x.s.qs.some((q) => q.type === 'qz4'));
  const pick = (f) => st.flatMap((x) => rdShuffle(x.s.qs.filter((q) => q.type === 'qz4' && f(q))).map((q) => ({ ...q, work: x.s.title })));
  const again = (q) => qzIsDue(M, q.id) || (qzIsNew(M, q.id) && res[q.id] && !res[q.id].ok);
  return [...pick(again), ...pick((q) => !again(q) && qzIsNew(M, q.id) && !res[q.id])];
}
function qzHome(r) {
  const c = readCounts(r);
  const done = c.ok + c.ng;
  const nOrd = r.sets.reduce((n, s) => n + s.qs.filter((q) => q.type === 'qzord').length, 0);
  const n4 = c.total - nOrd;
  const weak = qzWeakQs(r).length;
  const due = qzDueN(r);
  const body = `
    <section class="card">
      <div class="mat-head"><div><div class="mat-name">${esc(r.name)}</div><div class="mute small">4択 ${n4}問${nOrd ? ` ・ 並べ替え ${nOrd}問` : ''} ・ ${r.sets.length}分野</div></div></div>
      ${bar({ auto: c.ok, ok: 0, weak: c.ng }, c.total)}
      <div class="legend small"><span><i class="dot auto"></i>正解 ${c.ok}</span><span><i class="dot weak"></i>間違い ${c.ng}</span><span><i class="dot new"></i>未回答 ${c.none}</span>${done ? `<span>正解率 ${Math.round((c.ok / done) * 100)}%</span>` : ''}</div></section>
    <div class="col" style="display:grid;gap:8px">
      <button class="btn primary block" data-act="qz-weak" data-r="${r.id}" ${weak ? '' : 'disabled'}>${weak ? '苦手な分野から解く' : '今は解く問題がありません'}</button>
      ${due ? `<a class="btn block" href="#/read/${r.id}/all/due">今日の復習 ${due}</a>` : '<button class="btn block" disabled>今日の復習 0</button>'}
      <a class="btn block" href="#/read/${r.id}/all">分野をえらんで解く</a>
      ${c.ng ? `<a class="btn block" href="#/read/${r.id}/all/ng">まちがえた問題 ${c.ng}</a>` : ''}
    </div>
    <p class="mute small" style="margin:10px 2px 0">4択は${QZ_SCREEN}問ずつ番号を選んで、まとめて答え合わせ。並べ替えは語をタップして並べます。「苦手な分野から解く」は一問一答の「続き」と同じで、間違えた問題は次の画面の先頭にもう一度出て、残りは新しい問題で埋まります。やめるときは左上の戻るで（答えはその都度記録されます）。復習日も一問一答と同じ決め方で、復習はこのページの「今日の復習」から（ホームの今日の復習には入りません）。</p>
    <div class="row center" style="margin-top:8px"><button class="btn sm danger" data-act="rd-del" data-r="${r.id}">この教材を削除</button></div>`;
  render({ title: r.name, back: '/mats', body });
}

/* ---------- 4択：1画面に10問まとめて ---------- */
function qzBatchRange(run) {
  const end = Math.min(run.qs.length, run.i + QZ_SCREEN);
  let n = 0;
  while (run.i + n < end && run.qs[run.i + n].type === 'qz4') n++;
  return n;
}
function qzBatch(r) {
  const run = rdRun;
  if (!run.bt || run.bt.i !== run.i) run.bt = { i: run.i, n: qzBatchRange(run), sel: {} };
  const bt = run.bt, done = run.stage === 'done';
  const qs = run.qs.slice(bt.i, bt.i + bt.n);
  const screens = Math.ceil(run.qs.filter((q) => q.type === 'qz4').length / QZ_SCREEN) || 1;
  const screenNo = Math.floor(run.qs.slice(0, bt.i).filter((q) => q.type === 'qz4').length / QZ_SCREEN) + 1;
  const pill = (q, k, o, i) => {
    let cls = '';
    if (done) cls = i === q.ans ? ' right' : bt.sel[k] === i ? ' miss' : ' dim';
    else if (bt.sel[k] === i) cls = ' on';
    return `<button type="button" class="chip qz-pill${cls}" ${done ? 'disabled' : `data-act="qz-pick" data-k="${k}" data-i="${i}"`}>${QZ_NUMS[i]} ${esc(o)}</button>`;
  };
  const rows = qs.map((q, k) => {
    const ok = done && bt.sel[k] === q.ans;
    const mine = done && bt.sel[k] !== undefined ? `${QZ_NUMS[bt.sel[k]]} ${q.opts[bt.sel[k]]}` : '';
    const res = !done ? '' : ok
      ? (q.exp ? `<details class="qz-exp"><summary class="mute small">解説</summary><div class="small">${esc(q.exp)}</div></details>` : '')
      : `<div class="qz-you small">あなた ${esc(mine)}　→　正解 ${esc(q.a)}</div>${q.exp ? `<details class="qz-exp" open><summary class="mute small">解説</summary><div class="small">${esc(q.exp)}</div></details>` : ''}`;
    return `<div class="qz-row">
      <div class="qz-head"><span class="qz-no ${done ? (ok ? 'ok' : 'ng') : ''}">${done ? (ok ? '〇' : '×') : k + 1}</span><div class="qz-stem">${esc(q.q)}</div>${done ? `<span class="badge s-new">${esc(q.work)}</span>` : ''}</div>
      <div class="chips qz-opts">${q.opts.map((o, i) => pill(q, k, o, i)).join('')}</div>${res}</div>`;
  }).join('');
  const left = qs.filter((_, k) => bt.sel[k] === undefined).length;
  const okN = done ? qs.filter((q, k) => bt.sel[k] === q.ans).length : 0;
  const ngFields = done ? qs.filter((q, k) => bt.sel[k] !== q.ans).reduce((m, q) => m.set(q.work, (m.get(q.work) || 0) + 1), new Map()) : new Map();
  // 次の画面の4択の数（戻す4択＋続きの4択）。4択がもう無くて並べ替えが残るときは「次へ」
  const held = done && run.pend ? [...run.pend.values()].map((x) => x.n) : [];
  const ids4 = new Set(r.sets.flatMap((s) => s.qs.filter((q) => q.type === 'qz4').map((q) => q.id)));
  let next4 = held.filter((id) => ids4.has(id)).length;
  for (let k = bt.i + bt.n; k < run.qs.length && run.qs[k].type === 'qz4'; k++) next4++;
  const after = run.qs.length - (bt.i + bt.n) + held.length;
  const foot = done
    ? `<button class="btn primary block" data-act="qz-next">${next4 ? `次の${Math.min(next4, QZ_SCREEN)}問へ` : after ? '次へ' : '結果を見る'}</button>`
    : `<button class="btn primary block" id="qz-check" data-act="qz-check" ${left ? 'disabled' : ''}>${left ? `あと${left}問` : '答え合わせ'}</button>`;
  const body = `
    <div class="progress"><i style="width:${(bt.i / run.qs.length) * 100}%"></i></div>
    <div class="mute small" style="text-align:center">${done ? `${qs.length}問中 ${okN}問 正解${ngFields.size ? `（× ${[...ngFields].map(([f, n]) => `${esc(f)}${n}`).join('・')}）` : ''}` : `番号を選んで、まとめて答え合わせ（${screenNo}/${screens}画面）`}</div>
    <section class="card qz-list">${rows}</section>
    <div class="dk-foot">${foot}</div>`;
  render({ title: done ? '答え合わせ' : '4択', back: `/read/${r.id}`, body });
}

/* ---------- 並べ替え：語をタップして並べる ---------- */
const qzNormWords = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[.,!?;:"“”]/g, ' ').replace(/\s+/g, ' ').trim();
/* 正解の英文から、語（チップ）の正しい並びを作る。英文にしかない語（最初から書いてある部分）は飛ばす */
function qzOrdKey(q) {
  const toks = qzNormWords(q.a).split(' ');
  const wt = q.words.map((w) => qzNormWords(w).split(' '));
  const used = new Array(q.words.length).fill(false);
  const seq = [];
  for (let t = 0; t < toks.length;) {
    let best = -1;
    wt.forEach((w, j) => { if (!used[j] && w.every((x, d) => toks[t + d] === x) && (best < 0 || w.length > wt[best].length)) best = j; });
    if (best < 0) { t++; continue; }
    used[best] = true; seq.push(best); t += wt[best].length;
  }
  return seq.length === q.words.length ? seq : null;
}
function qzOrdOk(q, placed) {
  if (placed.length !== q.words.length) return false;
  const mine = ` ${qzNormWords(placed.map((j) => q.words[j]).join(' '))} `;
  return ` ${qzNormWords(q.a)} `.includes(mine);
}
function qzOrder(r) {
  const run = rdRun, q = run.qs[run.i];
  if (!run.qp || run.qp.i !== run.i) run.qp = { i: run.i, placed: [] };
  const placed = run.qp.placed, done = run.stage === 'done';
  const head = `<div class="progress"><i style="width:${(run.i / run.qs.length) * 100}%"></i></div>
    <section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">
      <div>${q.work !== '並べ替え' ? `<div class="mute small">${esc(q.work)}</div>` : ''}<div class="rd-ref">日本語に合うように並べる</div></div><span class="badge s-new">並べ替え</span></div></section>
    <section class="card q-card"><div style="text-align:left;line-height:1.7">${esc(q.q)}</div></section>`;
  let body;
  if (!done) {
    const mine = placed.map((j, k) => `<button type="button" class="qz-w" data-act="qz-unplace" data-k="${k}">${esc(q.words[j])}</button>`).join('');
    const pool = q.words.map((w, j) => (placed.includes(j)
      ? `<span class="qz-w ghost" aria-hidden="true">${esc(w)}</span>`
      : `<button type="button" class="qz-w" data-act="qz-place" data-j="${j}">${esc(w)}</button>`)).join('');
    body = `${head}
      <section class="card qz-ans"><div class="mute small">あなたの答え</div><div class="qz-line">${mine || '<span class="mute small">下の語をタップ</span>'}</div></section>
      <div class="qz-pool">${pool}</div>
      <div class="mute small" style="text-align:center;margin:10px 0">語をタップで並べる。並べた語をタップすると戻る</div>
      <button class="btn primary block" data-act="qz-ord-check" ${placed.length === q.words.length ? '' : 'disabled'}>答え合わせ</button>`;
  } else {
    const key = qzOrdKey(q);
    const ok = run.lastOk;
    const mine = placed.map((j, k) => {
      const right = ok || (key ? qzNormWords(q.words[key[k]]) === qzNormWords(q.words[j]) : false);
      return `<span class="qz-w ${right ? 'right' : 'miss'}">${esc(q.words[j])}</span>`;
    }).join('');
    body = `${head}
      <section class="card qz-ans">
        <div class="rd-verdict ${ok ? 'ok' : 'ng'}">${ok ? '正解' : '不正解'}</div>
        <div class="mute small" style="margin-top:8px">あなたの答え</div><div class="qz-line">${mine}</div>
        <div class="mute small" style="margin-top:8px">正解</div><div class="qz-sent">${esc(q.a)}</div>
        ${q.exp ? `<div class="qz-sep"></div><span class="badge s-new">${esc(q.work)}</span><div class="small" style="margin-top:6px">${esc(q.exp)}</div>` : ''}
      </section>
      <button class="btn primary block" data-act="qz-ord-next">${run.i + 1 >= run.qs.length && !(run.pend && run.pend.size) ? '結果を見る' : '次へ'}</button>
      ${ok ? '' : '<div class="mute small" style="text-align:center;margin-top:10px">ずれた語だけ点線になる（前から順に比べる）</div>'}`;
  }
  render({ title: '並べ替え', back: `/read/${r.id}`, body });
}

/* 結果の画面に足す：分野ごとの間違いの数 */
function qzDoneNote(run) {
  const m = new Map();
  for (const x of run.log) if (!x.ok) { const q = run.qs.find((z) => z.id === x.id); if (q) m.set(q.work, (m.get(q.work) || 0) + 1); }
  return m.size ? `<p class="small">間違えた分野：${[...m].sort((a, b) => b[1] - a[1]).map(([f, n]) => `${esc(f)} ${n}`).join('・')}</p>` : '';
}
/* 解く順：4択をまとめて先に、並べ替えはあと（4択を10問ずつの画面にまとめるため） */
const qzSortRun = (qs) => [...qs.filter((q) => q.type !== 'qzord'), ...qs.filter((q) => q.type === 'qzord')];

/* ---------- 復習（一問一答と同じしくみ） ----------
   一問一答の判定（judge・FSRS・短期ステップ・卒業）をそのまま使うため、4択ドリルを一問一答の教材の形に見立てる。
   記録は r.sq（問題のid → 一問一答と同じ形の記録）。r.res（正解・間違い）もこれまでどおり残す */
const qzM = (r) => ({ id: `qz-${r.id}`, deck: true, count: 0, questions: (r.sq = r.sq && typeof r.sq === 'object' ? r.sq : {}) });
const qzIsNew = (M, id) => getQ(M, id).status === 'new';
const qzIsDue = (M, id) => { const q = getQ(M, id); return q.status !== 'new' && isDueQ(M, q); };
/* 範囲: next=続き（まだ解いていない＋復習日が来た）／due=今日の復習／fresh=未回答／ng=間違い／all=全部 */
function qzScope(r, qs, k) {
  const M = qzM(r), res = r.res || {};
  if (k === 'all') return qs;
  if (k === 'due') return qs.filter((q) => qzIsDue(M, q.id));
  if (k === 'next') return qs.filter((q) => qzIsNew(M, q.id) || qzIsDue(M, q.id));
  return qs.filter((q) => { const e = res[q.id]; return k === 'fresh' ? !e : !!e && !e.ok; });
}
const qzDueN = (r) => { const M = qzM(r); return r.sets.reduce((n, s) => n + s.qs.filter((q) => qzIsDue(M, q.id)).length, 0); };
/* 1問の判定。一問一答のテストと同じ決まり：
   その回のはじめての答えは判定する（正解＝理解、間違い＝未理解）。同じ回の2回目以降は、間違えたときだけ落とし、正解は短期ステップだけ進める。
   正解は「分かる」で正解（Good）、間違いは Again。短期ステップに入った問題は、少しあとの画面に戻す */
function qzJudge(r, run, q, ok) {
  const M = qzM(r);
  const rating = SRS ? SRS.toRating({ correct: ok, confidence: 'g' }) : undefined;
  run.judged = run.judged || new Set();
  if (!run.judged.has(q.id)) { judge(M, q.id, ok ? 'ok' : 'weak', undefined, { rating, fast: ok }); run.judged.add(q.id); }
  else if (!ok) judge(M, q.id, 'weak', undefined, { rating, fast: false });
  else srsStep(M, q.id, rating);
  run.pend = run.pend || new Map(); run.back = run.back || new Map();
  srsHold(run.pend, run.back, M, q.id, true);
}
/* 戻す時間が来た問題を、run.qs に差し込む（4択は次の画面の先頭に、並べ替えは最後に） */
function qzTakeBack(r, run, at4, atOrd) {
  if (!run.pend) return;
  const qOf = (id) => { for (const s of r.sets) { const q = s.qs.find((z) => z.id === id); if (q) return { ...q, work: s.title }; } return null; };
  const back = srsTake(run.pend, run.back).map((x) => qOf(x.n)).filter(Boolean);
  const b4 = back.filter((q) => q.type === 'qz4'), bo = back.filter((q) => q.type === 'qzord');
  if (bo.length) run.qs.splice(atOrd, 0, ...bo);
  if (b4.length) run.qs.splice(at4, 0, ...b4);
}

const qzActs = {
  'qz-weak'(el) {
    const r = rdFind(el.dataset.r); if (!r) return;
    const qs = qzWeakQs(r);
    if (!qs.length) return;
    rdRun = { key: `${r.id}/weak`, rid: r.id, qs, i: 0, stage: 'ask', okN: 0, log: [], opts: null, sel: [], typed: '', lastOk: null, bn: 0, bs: 0, bLog: 0 };
    window.scrollTo(0, 0);
    go(`/read/${r.id}/weak`);
  },
  'qz-pick'(el) {
    const run = rdRun; if (!run || !run.bt || run.stage !== 'ask') return;
    const k = +el.dataset.k, i = +el.dataset.i;
    run.bt.sel[k] = i;
    // 選んだ行だけ色を変える（全体を描き直すと、スクロールの位置がずれるため）
    el.parentElement.querySelectorAll('.qz-pill').forEach((b) => b.classList.toggle('on', b === el));
    const left = run.bt.n - Object.keys(run.bt.sel).length;
    const c = document.getElementById('qz-check');
    if (c) { c.disabled = left > 0; c.textContent = left > 0 ? `あと${left}問` : '答え合わせ'; }
  },
  'qz-check'() {
    const run = rdRun; if (!run || !run.bt || run.stage !== 'ask') return;
    const r = rdFind(run.rid); if (!r) return;
    const bt = run.bt;
    if (Object.keys(bt.sel).length < bt.n) return;
    r.res = r.res || {};
    run.qs.slice(bt.i, bt.i + bt.n).forEach((q, k) => {
      const ok = bt.sel[k] === q.ans;
      const e = r.res[q.id] || { n: 0, ng: 0 };
      e.n++; if (!ok) e.ng++;
      e.ok = ok; e.last = today();
      r.res[q.id] = e;
      run.okN += ok ? 1 : 0;
      run.log.push({ id: q.id, ok });
      qzJudge(r, run, q, ok);
    });
    save();
    run.stage = 'done';
    window.scrollTo(0, 0);
    qzBatch(r);
  },
  'qz-next'() {
    const run = rdRun; if (!run || !run.bt) return;
    run.i = run.bt.i + run.bt.n; run.bt = null;
    qzTakeBack(rdFind(run.rid), run, run.i, run.qs.length); // 間違えた問題を、次の画面の先頭に戻す
    run.stage = 'ask'; run.sel = []; run.lastOk = null;
    window.scrollTo(0, 0);
    readRun(rdFind(run.rid));
  },
  'qz-place'(el) {
    const run = rdRun; if (!run || !run.qp || run.stage !== 'ask') return;
    const j = +el.dataset.j;
    if (!run.qp.placed.includes(j)) run.qp.placed.push(j);
    qzOrder(rdFind(run.rid));
  },
  'qz-unplace'(el) {
    const run = rdRun; if (!run || !run.qp || run.stage !== 'ask') return;
    run.qp.placed.splice(+el.dataset.k, 1);
    qzOrder(rdFind(run.rid));
  },
  'qz-ord-check'() {
    const run = rdRun; if (!run || !run.qp || run.stage !== 'ask') return;
    const q = run.qs[run.i];
    if (run.qp.placed.length !== q.words.length) return;
    const ok = qzOrdOk(q, run.qp.placed);
    qzJudge(rdFind(run.rid), run, q, ok);
    rdRecord(ok);
  },
  'qz-ord-next'() {
    const run = rdRun; if (!run) return;
    qzTakeBack(rdFind(run.rid), run, run.i + 1, run.qs.length); // 間違えた並べ替えは、最後にもう一度
    readActs['rd-next']();
  },
};
Object.assign(readActs, qzActs);
