'use strict';

/* ============================================================
   読んで覚える（一問一答のインプット）
   一問一答の教材ページから開く。カードを内容の「まとまり」に分け、まとまりごとに
     ① 流れのページ（流れの文。カードの答えの語に色とカード番号）を読む
     ② めくってテストのページ。そのまとまりのカードを「タップで答え」→「思い出せた／まだ」で確かめる。
        迷ったら「流れを見る」で、流れを下から引き出して見られる
   をくり返す。ここで押したものは記録に入れない（バー・今日の復習・FSRS・計画には触らない）。
   残すのは、読み終わったまとまり（done）と、続きの位置（at）だけ。
   流れの文は「AIでまとめて作る」と同じ手順で入れる：お願い文（カード入り）をコピー → AIに送る →
   返ってきた JSON {"kind":"流れ","units":[{"title","text","cards"}]} を貼る。
   保存先は一問一答の教材の m.nagare = { units: [{ t, x, n:[カード番号] }], done: { まとまりの番号: 日付 }, at }。
   app.js より先に読み込む（関数と ngActs を定義するだけ。state などは呼ばれたときに参照する）。
   ============================================================ */

const NG_KIND = '流れ';
const NG_PROMPT_MAX = 400; // お願い文に入れるカードの数の上限（多いと AI が途中で切れやすい）

let ng = null; // 今のまとまりの状態 { mid, u, phase: 'read'|'test', open: {番号:true}, j: {番号:'ok'|'ng'} }
let ngIn = { mid: null, text: '', from: 1, to: 0, rows: null, err: '' }; // 流れを入れる画面の状態

const ngData = (m) => (m && m.nagare && Array.isArray(m.nagare.units) && m.nagare.units.length ? m.nagare : null);
const ngUnits = (m) => (ngData(m) ? m.nagare.units : []);
// 続きのまとまり: まだ読み終わっていない最初のまとまり（全部読んだら、最後に開いたまとまり）
function ngNext(m) {
  const d = ngData(m); if (!d) return 0;
  const done = d.done || {};
  const i = d.units.findIndex((_, k) => !done[k]);
  return i >= 0 ? i : Math.min(d.at || 0, d.units.length - 1);
}
const ngDoneN = (m) => { const d = ngData(m); return d ? d.units.filter((_, k) => (d.done || {})[k]).length : 0; };

/* 教材ページの入口ボタン（一問一答の「カードを追加」の上） */
function ngEntry(m) {
  const d = ngData(m);
  const sub = !d ? '流れの文を読んで、見ながら解く・バーには入りません'
    : ngDoneN(m) >= d.units.length ? `全${d.units.length}まとまり 読みました・バーには入りません`
      : `続きは まとまり${ngNext(m) + 1}「${esc(d.units[ngNext(m)].t)}」から`;
  return `<a class="btn block" href="#/flow/${m.id}"><span style="display:block;text-align:center">読んで覚える<span style="display:block;font-size:11.5px;font-weight:400;opacity:.75;margin-top:2px">${sub}</span></span></a>`;
}

/* ---- 流れの文: [[語|番号]] に色と番号を付ける（ほかの文字はそのまま逃がす） ---- */
function ngText(s, m) {
  return String(s || '').split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => {
    const html = p.split(/(\[\[[^\]|]+\|\s*\d+\s*\]\])/g).map((x) => {
      const k = /^\[\[([^\]|]+)\|\s*(\d+)\s*\]\]$/.exec(x);
      if (!k) return esc(x);
      const n = +k[2];
      const ok = m && n >= 1 && n <= m.count;
      // 短い語は途中で折り返さない（長い語だけ、画面からはみ出さないように折り返す）
      return ok ? `<span class="ng-mk${[...k[1]].length <= 10 ? ' nb' : ''}">${esc(k[1])}<sup>${n}</sup></span>` : esc(k[1]);
    }).join('');
    return `<p>${html}</p>`;
  }).join('');
}

/* ---- お願い文 ---- */
function ngPrompt(m, from, to) {
  const a = Math.max(1, Math.min(from, m.count)), b = Math.max(a, Math.min(to, m.count));
  const lines = [];
  for (let n = a; n <= b; n++) {
    const c = dkCard(m, n);
    lines.push(`No.${n}｜${String(c.q || '').replace(/\s*\n\s*/g, ' ')}｜${String(c.a || '').replace(/\s*\n\s*/g, ' ')}`);
  }
  return `あなたは学習アプリ「Moon Orbit」で、一問一答のカードを「流れ」で覚えるための文章を作ります。
下のカード（No.番号｜問い｜答え）を、内容のつながりで「まとまり」に分け、まとまりごとに、流れがつかめる短い文章を書いてください。
出力は次の形のJSONだけにしてください。説明文は不要です。

{"kind":"${NG_KIND}","units":[{"title":"承久の乱と執権政治","text":"[[源頼朝|41]]が開いた鎌倉幕府では、頼朝が亡くなったあと、北条氏が[[執権|46]]として力をにぎった。\\n1221年、後鳥羽上皇が兵を挙げたのが[[承久の乱|42]]。…","cards":[41,46,42]}]}

## 守ること
- 1つのまとまりは、カード3〜8枚くらい。番号が近いカードどうしでまとめる（内容のつながりを優先して、多少前後してよい）
- すべてのカードを、どれか1つのまとまりに必ず入れる。同じカードを2つのまとまりに入れない
- cards には、そのまとまりのカード番号を、文章に出てくる順に書く
- text は、そのまとまりの「流れ」（原因→できごと→結果、時代の順、しくみのつながり など）が分かる文章。3〜6文、全体で250字くらいまで。段落は \\n で区切る
- 各カードの答えの語が文章に出てくるところを [[答えの語|カード番号]] で囲む。1枚につき1回だけ。答えが長いときや文に入れにくいときは、答えの要点の語を囲む
- カードの問い・答えにないことは、教科書でふつうに習う範囲の確かなことだけ書く。自信がないことは書かない
- 英単語のように流れのない教材のときは、意味や使う場面が近い語どうしでまとめ、短いお話や場面でつなぐ
- title は、まとまりの内容が分かる短い見出し（20字以内）

## 教材
- 名前: ${m.name}
- カード: No.${a}〜No.${b}（${b - a + 1}枚）

## カード
${lines.join('\n')}`;
}

/* ---- AIの返事を読む → { rows: [{ t, x, n }], err } ---- */
function ngParse(text, m) {
  const s = String(text || '');
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i < 0 || j <= i) return { rows: [], err: 'JSONが見つかりませんでした。AIの返事を、そのまま全部貼り付けてください。' };
  let o;
  try { o = JSON.parse(s.slice(i, j + 1)); } catch (e) { return { rows: [], err: 'JSONの形が崩れていて読めませんでした。AIに「JSONだけで出し直して」と送ってみてください。' }; }
  const us = Array.isArray(o && o.units) ? o.units : [];
  const seen = new Set();
  const rows = [];
  for (const u of us.slice(0, 500)) {
    const x = String(u && u.text || '').slice(0, 3000).trim();
    if (!x) continue;
    const marks = [...x.matchAll(/\[\[[^\]|]+\|\s*(\d+)\s*\]\]/g)].map((k) => +k[1]);
    const list = (Array.isArray(u.cards) && u.cards.length ? u.cards : marks).map((n) => parseInt(n, 10));
    const n = [];
    for (const k of [...list, ...marks]) if (k >= 1 && k <= m.count && !seen.has(k)) { seen.add(k); n.push(k); }
    if (!n.length) continue;
    rows.push({ t: String(u.title || '').trim().slice(0, 40) || `まとまり${rows.length + 1}`, x, n });
  }
  return { rows, err: rows.length ? '' : 'まとまりを読み取れませんでした。units の中に title・text・cards があるか確かめてください。' };
}

// お願い文に入れた範囲のカードのうち、どのまとまりにも入らなかった枚数
function ngMiss(m, rows) {
  const got = new Set(rows.flatMap((r) => r.n));
  let k = 0;
  for (let n = ngIn.from; n <= Math.min(ngIn.to, m.count); n++) if (!got.has(n)) k++;
  return k;
}
/* 入れる: 新しいまとまりと同じカードを持つ、前のまとまりは入れかえる。カード番号の小さい順に並べる */
function ngSave(m, rows) {
  const cur = ngUnits(m);
  const nums = new Set(rows.flatMap((r) => r.n));
  const keep = cur.filter((u) => !u.n.some((k) => nums.has(k)));
  const all = [...keep, ...rows].sort((p, q) => Math.min(...p.n) - Math.min(...q.n));
  // 読み終わった印は、同じまとまり（同じカードの組）だけ引きつぐ
  const old = ngData(m), done = {};
  if (old) for (const [k, d] of Object.entries(old.done || {})) {
    const u = old.units[+k]; if (!u) continue;
    const i = all.findIndex((x) => x === u);
    if (i >= 0) done[i] = d;
  }
  m.nagare = { units: all.map((u) => ({ t: u.t, x: u.x, n: u.n })), done, at: 0 };
  save();
}

/* ---- 画面 ---- */
function ngView(p) {
  const m = find(p[1]);
  if (!m || !m.deck) return go('/');
  if (p[2] === 'in' || !ngData(m)) return ngImport(m);
  if (p[2] !== undefined && p[2] !== '') {
    const u = parseInt(p[2], 10);
    if (!(u >= 0 && u < m.nagare.units.length)) return go(`/flow/${m.id}`);
    if (!ng || ng.mid !== m.id || ng.u !== u) ng = { mid: m.id, u, phase: 'read', open: {}, j: {} };
    m.nagare.at = u; save();
    return ng.phase === 'test' ? ngTest(m, u) : ngRead(m, u);
  }
  ng = null;
  ngList(m);
}

function ngList(m) {
  const d = m.nagare, done = d.done || {}, next = ngNext(m);
  const rows = d.units.map((u, k) => {
    const lo = Math.min(...u.n), hi = Math.max(...u.n);
    const on = k === next && !done[k];
    return `<a class="ng-unit ${on ? 'on' : ''}" href="#/flow/${m.id}/${k}">
      <span class="ng-num ${done[k] ? 'done' : ''}">${done[k] ? '✓' : k + 1}</span>
      <span class="ng-main"><b>${esc(u.t)}</b><span class="mute small">カード ${lo === hi ? `No.${lo}` : `No.${lo}〜${hi}`}・${u.n.length}枚</span></span>
      ${on ? '<span class="ng-go small">続きから</span>' : ''}</a>`;
  }).join('');
  const body = `
    <p class="mute small" style="margin:0 0 10px">まとまりごとに、流れを読む → めくってテスト をくり返します。ここで答えたものは、バーにも今日の復習にも入りません。✓ は読み終わったまとまりです。</p>
    <section class="card ng-units">${rows}</section>
    <div class="row grow" style="margin-top:12px"><a class="btn" href="#/flow/${m.id}/in">流れを足す・入れ直す</a><button class="btn" data-act="ng-reset" data-m="${m.id}">✓を外す</button></div>
    <div class="row" style="margin-top:8px"><button class="chip" data-act="ng-del" data-m="${m.id}">流れを消す</button></div>`;
  render({ title: '読んで覚える', back: `/m/${m.id}`, body });
}

function ngHead(m, u, step) {
  const n = m.nagare.units.length;
  const strip = [u - 1, u, u + 1].filter((k) => k >= 0 && k < n).map((k) => `<span class="ng-step ${k === u ? 'on' : ''}">${esc(m.nagare.units[k].t)}</span>`).join('<span class="ng-arrow">→</span>');
  return `<div class="progress"><i style="width:${((u + (step === 2 ? 0.5 : 0)) / n) * 100}%"></i></div>
    <div class="mute small" style="text-align:center;margin:6px 0 8px">まとまり ${u + 1} / ${n}・${step === 1 ? '① 流れを読む' : '② テスト'}</div>
    <div class="ng-strip">${u > 1 ? '<span class="ng-arrow">…</span>' : ''}${strip}${u < n - 2 ? '<span class="ng-arrow">…</span>' : ''}</div>`;
}

function ngRead(m, u) {
  const x = m.nagare.units[u];
  const lo = Math.min(...x.n), hi = Math.max(...x.n);
  const body = `${ngHead(m, u, 1)}
    <section class="card ng-flow">
      <div class="panel-title" style="margin-bottom:0">${esc(x.t)}</div>
      <div class="mute small">カード ${lo === hi ? `No.${lo}` : `No.${lo}〜${hi}`}</div>
      <div class="ng-text">${ngText(x.x, m)}</div>
    </section>
    <p class="mute small" style="margin:10px 4px 0">読んだら、このまとまりのカード${x.n.length}枚を解きます。色の付いた語がカードの答えで、小さい数字がカードの番号です。</p>
    <div class="dk-foot"><button class="btn primary block" data-act="ng-flip">めくってテストへ</button></div>`;
  render({ title: '読んで覚える', back: `/flow/${m.id}`, body });
}

function ngTest(m, u) {
  const x = m.nagare.units[u];
  const rows = x.n.map((n) => {
    const c = dkCard(m, n);
    const j = ng.j[n];
    let tail;
    if (!ng.open[n]) tail = `<button class="ng-reveal" data-act="ng-open" data-n="${n}">タップで答え</button>`;
    else {
      const ans = `<div class="dk-a">${c.a ? mathHtml(c.a) : '<span class="mute">（答えが空です）</span>'}</div>`;
      tail = j
        ? `<div class="ng-ans">${ans}<button class="ng-j ${j}" data-act="ng-undo" data-n="${n}" aria-label="付け直す">${j === 'ok' ? '思い出せた' : 'まだ'}</button></div>`
        : `<div class="ng-ans">${ans}<span class="ng-jb"><button class="chip" data-act="ng-j" data-n="${n}" data-v="ok">思い出せた</button><button class="chip" data-act="ng-j" data-n="${n}" data-v="ng">まだ</button></span></div>`;
    }
    return `<div class="ng-row"><div class="mute small">No.${n}</div><div class="ng-q">${mathHtml(c.q)}</div>${tail}</div>`;
  }).join('');
  const left = x.n.filter((n) => !ng.j[n]).length;
  const nots = x.n.filter((n) => ng.j[n] === 'ng').length;
  const last = u >= m.nagare.units.length - 1;
  const foot = left
    ? `<button class="btn primary block" disabled>あと${left}枚</button>`
    : `${nots ? `<button class="btn block" data-act="ng-again" style="margin-bottom:8px">まだの${nots}枚をもう一度</button>` : ''}<button class="btn primary block" data-act="ng-done">${last ? 'おわる' : '次のまとまりへ'}</button>`;
  const body = `${ngHead(m, u, 2)}
    <div class="row" style="justify-content:center;margin-bottom:10px"><button class="chip ng-peek" data-act="ng-peek">流れを見る ▲</button></div>
    <section class="card ng-test">${rows}</section>
    <p class="mute small" style="margin:10px 4px 0">ここで押したものは記録に入りません。色が付くのは一問一答テストのときだけです。</p>
    <div class="dk-foot">${foot}</div>`;
  render({ title: '読んで覚える', back: `/flow/${m.id}`, body });
}

/* 流れを下から引き出す（テストの途中で見返す） */
function ngPeek(m, u) {
  const x = m.nagare.units[u];
  const o = document.createElement('div');
  o.className = 'modal sheet ng-sheet';
  o.innerHTML = `<div class="modal-box sheet-box" role="dialog" aria-modal="true">
    <div class="ng-grab" aria-hidden="true"></div>
    <div class="sheet-h"><b>流れ</b><button class="chip" data-ng-close>テストにもどる</button></div>
    <div class="ng-text">${ngText(x.x, m)}</div></div>`;
  o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('[data-ng-close]')) o.remove(); });
  // 下に引っぱったら閉じる
  const box = o.querySelector('.sheet-box');
  let y0 = null;
  box.addEventListener('touchstart', (e) => { y0 = box.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  box.addEventListener('touchend', (e) => { if (y0 !== null && e.changedTouches[0].clientY - y0 > 70) o.remove(); y0 = null; });
  document.body.appendChild(o);
}

function ngImport(m) {
  const s = ngIn;
  if (s.mid !== m.id) { ngIn = { mid: m.id, text: '', from: 1, to: Math.min(m.count, NG_PROMPT_MAX), rows: null, err: '' }; return ngImport(m); }
  const have = ngData(m);
  const big = m.count > NG_PROMPT_MAX;
  const prev = s.rows ? (s.rows.length ? `<section class="card"><div class="panel-title" style="font-size:15px">④ 確認して入れる</div>
      <p class="mute small" style="margin:4px 0 8px">${s.rows.length}まとまり・カード${s.rows.reduce((a, r) => a + r.n.length, 0)}枚。${ngMiss(m, s.rows) ? `お願い文のカードのうち${ngMiss(m, s.rows)}枚が、どのまとまりにも入っていません（入れたあとも、そのカードは流れに出ません）。` : ''}${have ? '同じカードを持つ前のまとまりは、入れかわります。' : ''}</p>
      <div class="ng-prev">${s.rows.slice(0, 40).map((r) => `<div><b>${esc(r.t)}</b> <span class="mute small">${r.n.length}枚（No.${Math.min(...r.n)}〜${Math.max(...r.n)}）</span></div>`).join('')}${s.rows.length > 40 ? `<div class="mute small">ほか${s.rows.length - 40}まとまり</div>` : ''}</div>
      <div class="row" style="margin-top:12px"><button class="btn primary" data-act="ng-save">この内容で入れる</button></div></section>`
    : `<div class="warn">${esc(s.err)}</div>`) : '';
  const body = `
    <p class="mute small" style="margin:0 0 10px">${esc(m.name)}（${m.count}枚）のカードを、AIに「まとまり」と「流れの文」にしてもらいます。${have ? `いまは ${have.units.length}まとまり 入っています。` : ''}カードと記録はそのままです。</p>
    <section class="card">
      <div class="panel-title" style="font-size:15px">① お願い文をコピー</div>
      <p class="mute small" style="margin:4px 0 10px">この教材のカードが入った文です。${big ? `カードが多いので、1回に${NG_PROMPT_MAX}枚までにしています。番号を変えて、何回かに分けて入れてください（入れた分は足されていきます）。` : ''}</p>
      ${big ? `<div class="row ng-range"><span class="small">No.</span><input class="inp" type="number" min="1" max="${m.count}" data-ng="from" value="${s.from}" aria-label="はじめの番号"><span class="small">〜</span><input class="inp" type="number" min="1" max="${m.count}" data-ng="to" value="${s.to}" aria-label="おわりの番号"></div>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn primary" data-act="ng-copy" data-m="${m.id}">お願い文をコピー</button></div>
      <details style="margin-top:10px"><summary class="mute small">お願い文の中身を見る</summary>
        <textarea id="ng-prompt" class="ai-prompt" readonly>${esc(ngPrompt(m, s.from, s.to))}</textarea></details>
    </section>
    <section class="card"><div class="panel-title" style="font-size:15px">② AIアプリに貼って送る</div>
      <p class="mute small" style="margin:4px 0 0">ChatGPT・Claude・Geminiなど</p></section>
    <section class="card">
      <div class="panel-title" style="font-size:15px">③ 返ってきた文を貼る</div>
      <textarea id="ng-input" style="margin-top:8px;min-height:140px" placeholder='{"kind":"流れ","units":[{"title":"…","text":"…","cards":[1,2,3]}]}'>${esc(s.text)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn" data-act="ng-parse" data-m="${m.id}">読み取る</button></div>
    </section>
    ${prev}`;
  render({ title: '流れを入れる', back: have ? `/flow/${m.id}` : `/m/${m.id}`, body });
}

const ngCur = () => (ng ? find(ng.mid) : null);
// 同じ画面のままのときも描き直す（location.hash が同じだと hashchange が起きないため）
const ngGo = (h) => { if (location.hash === '#' + h) { window.scrollTo(0, 0); route(); } else go(h); };
const ngActs = {
  'ng-flip'() { if (!ng) return; ng.phase = 'test'; window.scrollTo(0, 0); route(); },
  'ng-open'(el) { if (!ng) return; ng.open[+el.dataset.n] = true; const y = window.scrollY; route(); window.scrollTo(0, y); },
  'ng-j'(el) { if (!ng) return; ng.j[+el.dataset.n] = el.dataset.v === 'ok' ? 'ok' : 'ng'; const y = window.scrollY; route(); window.scrollTo(0, y); },
  'ng-undo'(el) { if (!ng) return; delete ng.j[+el.dataset.n]; const y = window.scrollY; route(); window.scrollTo(0, y); },
  'ng-again'() {
    if (!ng) return;
    for (const [n, v] of Object.entries(ng.j)) if (v === 'ng') { delete ng.j[n]; delete ng.open[n]; }
    window.scrollTo(0, 0); route();
  },
  'ng-peek'() { const m = ngCur(); if (m && ngData(m)) ngPeek(m, ng.u); },
  'ng-done'() {
    const m = ngCur(); if (!m || !ngData(m)) return;
    m.nagare.done = m.nagare.done || {};
    m.nagare.done[ng.u] = today();
    const nx = ng.u + 1;
    save(); ng = null;
    if (nx < m.nagare.units.length) go(`/flow/${m.id}/${nx}`);
    else { toast('全部のまとまりを読みました'); ngGo(`/flow/${m.id}`); }
  },
  async 'ng-reset'(el) {
    const m = find(el.dataset.m); if (!m || !ngData(m)) return;
    if (!(await ask('読み終わった印（✓）を全部外しますか？カードの記録はそのままです。', '外す'))) return;
    m.nagare.done = {}; m.nagare.at = 0; save(); route();
  },
  async 'ng-del'(el) {
    const m = find(el.dataset.m); if (!m || !ngData(m)) return;
    if (!(await ask('流れの文をすべて消しますか？カードと記録はそのままです。'))) return;
    delete m.nagare; save(); go(`/m/${m.id}`);
  },
  async 'ng-copy'(el) {
    const m = find(el.dataset.m); if (!m) return;
    const s = ngIn;
    try { await navigator.clipboard.writeText(ngPrompt(m, s.from, s.to)); toast('お願い文をコピーしました'); }
    catch (e) {
      const d = document.getElementById('ng-prompt')?.closest('details'); if (d) d.open = true;
      const t = document.getElementById('ng-prompt'); if (t) { t.focus(); t.select(); }
      toast('自動でコピーできませんでした。表示した文章を選んでコピーしてください');
    }
  },
  'ng-parse'(el) {
    const m = find(el.dataset.m); if (!m) return;
    ngIn.text = document.getElementById('ng-input').value;
    const r = ngParse(ngIn.text, m);
    ngIn.rows = r.rows; ngIn.err = r.err;
    route();
    setTimeout(() => document.querySelector('.ng-prev, .warn')?.scrollIntoView({ behavior: 'smooth' }), 50);
  },
  'ng-save'() {
    const m = find(ngIn.mid); if (!m || !ngIn.rows || !ngIn.rows.length) return;
    ngSave(m, ngIn.rows);
    ngIn = { mid: null, text: '', from: 1, to: 0, rows: null, err: '' };
    toast('流れを入れました'); ngGo(`/flow/${m.id}`);
  },
};

// 画面が変わったら（戻るボタンなど）、下から出した流れは閉じる
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => document.querySelectorAll('.ng-sheet').forEach((e) => e.remove()));
// 番号の範囲を変えたら、お願い文の中身も変える
if (typeof document !== 'undefined') document.addEventListener('change', (e) => {
  const el = e.target; if (!el.dataset || !el.dataset.ng) return;
  const m = find(ngIn.mid); if (!m) return;
  let v = parseInt(el.value, 10); if (!(v >= 1)) v = 1; if (v > m.count) v = m.count;
  ngIn[el.dataset.ng] = v;
  if (ngIn.to < ngIn.from) ngIn.to = ngIn.from;
  if (ngIn.to - ngIn.from + 1 > NG_PROMPT_MAX) ngIn.to = ngIn.from + NG_PROMPT_MAX - 1;
  ngIn.text = document.getElementById('ng-input')?.value ?? ngIn.text;
  route();
});
