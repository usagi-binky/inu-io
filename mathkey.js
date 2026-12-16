'use strict';

/* ============================================================
   数学キー（数学の問題文の「キー」を読み解く隠し教材）
   問題文の中の決まった言い回し（キー）に色がついていて、最初の一手を4つから選ぶ。
   答え合わせで、キーの意味・最初の一手・ほかの選択肢がなぜ違うかが出る。
   - 問題・説明はこのファイルの中の自作のものだけ（教科書や参考書・入試の文は使わない）
   - 並びは やさしい順（基本 → 標準 → 応用）。「順番」で解くとこの順に出る
   - 教材タブ「AIでまとめて作る」に {"materials":[{"kind":"数学キー"}]} を貼ると、別枠教材として出る
   - 記録は state.reads の中だけ（一問一答のテスト・今日の復習・つまずきには混ざらない）
   - 問題文の【 】がキー。$...$ は KaTeX で描く（分数・積分・ベクトルだけ）
   read.js・unit.js のあと、app.js より先に読み込む。
   ============================================================ */

const MX_KIND = '数学キー';
/* [分野, 問題文, キーの名前, キーの意味, 最初の一手(正解), [[ちがう一手, なぜ違うか]×3], 答え] */
const MX_BANK = [
  ['基本', [
    ['数学Ⅰ・2次関数', '2次方程式 x² − 4x + k = 0 が【異なる2つの実数解をもつ】ような、定数 k の値の範囲を求めよ。',
      '異なる2つの実数解をもつ', 'グラフが x 軸と2点で交わる', '判別式 D > 0 にする', [
        ['判別式 D ≧ 0 にする', '等号を入れると重解（解が1つ）も入ってしまう'],
        ['解と係数の関係で、2つの解の和を出す', '和がわかっても、解が実数かどうかは決まらない'],
        ['x = 0 を代入して k を出す', 'x = 0 が解になるかを聞いている問題ではない'],
      ], '$\\frac{D}{4}$ = 4 − k > 0 より k < 4'],
    ['数学A・確率', 'さいころを3回投げるとき、【少なくとも1回】6の目が出る確率を求めよ。',
      '少なくとも1回', '「1回も出ない」以外ぜんぶ', '余事象「1回も6が出ない」の確率を1から引く', [
        ['$\\frac{1}{6}$ を3倍する', '2回・3回出る場合を重ねて数えてしまい、確率が大きくなりすぎる'],
        ['$\\left(\\frac{1}{6}\\right)^3$ を計算する', 'これは「3回とも6」の確率'],
        ['6が出る回数で、1回・2回・3回に分けて足す', 'これでも出せるが、場合が3つに分かれて遠回り'],
      ], '1 − $\\left(\\frac{5}{6}\\right)^3$ = $\\frac{91}{216}$'],
    ['数学Ⅱ・式と証明', '等式 a(x + 1)² + b(x + 1) + c = x² + 3x + 5 が【x についての恒等式】となるように、定数 a, b, c の値を定めよ。',
      'x についての恒等式', 'どんな x を入れても両辺が等しい', '左辺を展開して、両辺の係数を比べる', [
        ['x = 0 だけを代入する', '式が1本しかできず、a, b, c の3つは決まらない'],
        ['判別式を使う', '実数解の有無を調べる問題ではない'],
        ['両辺が等しくなる x を、方程式として解く', '「どんな x でも等しい」なので、x を求める問題ではない'],
      ], 'a = 1, b = 1, c = 3'],
    ['数学Ⅱ・微分', '曲線 y = x³ − 3x 上の【点 (2, 2) における接線】の方程式を求めよ。',
      '点 (2, 2) における接線', '(2, 2) は接点そのもの', '微分して、x = 2 での傾きを出す', [
        ['2点を通る直線の式を使う', '通る点は (2, 2) の1つしかわかっていない'],
        ['y = x³ − 3x と y = 2 を連立する', 'y = 2 は接線ではなく、ただの横の直線'],
        ['判別式 D = 0 を使う', '3次関数との接し方は、2次の判別式では調べられない'],
      ], 'y′ = 3x² − 3 より傾き 9。y = 9x − 16'],
    ['数学C・ベクトル', '3点 A(1, 2), B(3, 5), C(7, t) が【一直線上にある】ような t の値を求めよ。',
      '一直線上にある', '向きが同じ（または逆）', '$\\overrightarrow{AC} = k\\overrightarrow{AB}$（k は実数）とおく', [
        ['AB = AC（長さが等しい）とおく', '長さが同じでも、向きがちがえば一直線にならない'],
        ['内積 $\\overrightarrow{AB}\\cdot\\overrightarrow{AC} = 0$ とおく', 'これは垂直になる条件'],
        ['三角形 ABC の面積を正にする', '面積が0のときが一直線。正にすると逆になる'],
      ], '(6, t − 2) = k(2, 3) より k = 3, t = 11'],
    ['数学B・数列', '数列 {aₙ} の初項から第 n 項までの【和 Sₙ が Sₙ = n² + 2n で表される】とき、一般項 aₙ を求めよ。',
      '和 Sₙ が式で表される', '1項ずつではなく、和だけがわかっている', 'n ≧ 2 で aₙ = Sₙ − Sₙ₋₁、a₁ = S₁ を別に出す', [
        ['Sₙ を n で割る', 'これは平均で、n 番目の項ではない'],
        ['aₙ = Sₙ − Sₙ₋₁ を n = 1 にもそのまま使う', 'S₀ はないので、n = 1 は S₁ で別に確かめる'],
        ['Sₙ を n で微分する', '数列は n が飛び飛びなので、微分は使えない'],
      ], 'a₁ = 3、n ≧ 2 で aₙ = 2n + 1（n = 1 でも成り立つ）より aₙ = 2n + 1'],
  ]],
  ['標準', [
    ['数学Ⅰ・2次関数', '【すべての実数 x に対して】x² − 2ax + a + 6 > 0 が成り立つような、定数 a の値の範囲を求めよ。',
      'すべての実数 x に対して', 'グラフ全体が x 軸より上', '「最小値 > 0」に言いかえる', [
        ['「最大値 > 0」に言いかえる', '下に凸なので最大値はない。あっても一部が上なだけ'],
        ['x = 0 を代入して a を出す', '1つの x で成り立っても、すべての x とは限らない'],
        ['判別式 D ≧ 0 を使う', '逆。x 軸と交わらないので D < 0'],
      ], '下に凸なので D < 0。a² − a − 6 < 0 より −2 < a < 3'],
    ['数学Ⅰ・2次関数', '0 ≦ x ≦ 2 の範囲で、x² − 2x + a > 0 を満たす x が【少なくとも1つ存在する】ような、定数 a の値の範囲を求めよ。',
      '満たす x が存在する', '区間のどこか1か所で上に出ればよい', '区間での「最大値 > 0」に言いかえる', [
        ['区間での「最小値 > 0」に言いかえる', 'これは「すべての x で成り立つ」ときの条件'],
        ['判別式 D > 0 にする', '区間の外で交わる場合も入ってしまう'],
        ['頂点 x = 1 を代入して > 0 にする', '頂点は区間でいちばん低い所。一番高い所を見る'],
      ], '最大値は f(0) = f(2) = a より a > 0'],
    ['数学Ⅰ・2次関数', '関数 f(x) = x² − 2ax の【0 ≦ x ≦ 2 における最小値】を求めよ。',
      '0 ≦ x ≦ 2 における最小値', '区間の中だけで一番低い所', '軸 x = a が区間の左・中・右のどこにあるかで場合分け', [
        ['頂点の y 座標 −a² を答える', '軸が区間の外だと、頂点は区間に入らない'],
        ['両端の f(0) と f(2) を比べる', '軸が区間の中だと、頂点がいちばん低い'],
        ['判別式で x 軸との交点を調べる', '交点ではなく、一番低い所を聞いている'],
      ], 'a < 0 で 0、0 ≦ a ≦ 2 で −a²、a > 2 で 4 − 4a'],
    ['数学Ⅰ・2次関数', '実数 x, y が x² + y² = 2 を満たすとき、【x + y の取りうる値の範囲】を求めよ。',
      'x + y の取りうる値', 'x + y = k となる実数 x, y がある k', 'x + y = k とおき、y を消した x の2次方程式が実数解をもつ条件', [
        ['x = y として 2x² = 2 を解く', '一部の場合しか見ていない'],
        ['x, y にいろいろな値を入れて試す', '範囲の端が決まらない'],
        ['y を消した式で D > 0 にする', 'x = y = 1 のように、重解のときも実数なので D ≧ 0'],
      ], '2x² − 2kx + k² − 2 = 0 の $\\frac{D}{4}$ = 4 − k² ≧ 0 より −2 ≦ k ≦ 2'],
    ['数学Ⅱ・図形と方程式', '点 A(2, 0) からの距離と、y 軸からの距離が等しい【点 P の軌跡】を求めよ。',
      '点 P の軌跡', 'P が動いてできる図形の式', 'P(X, Y) とおいて、条件を X, Y の式にする', [
        ['図をかいて円だと決める', '見た目で形を決めると、ちがう図形を答えてしまう'],
        ['A を通る直線の式をおく', '軌跡が直線とは限らない'],
        ['y = ax² + bx + c とおく', '答えは横向きの放物線で、この形では表せない'],
      ], '(X − 2)² + Y² = X² より 放物線 y² = 4x − 4'],
    ['数学Ⅱ・微分', '方程式 x³ − 3x − a = 0 の【異なる実数解の個数】を、定数 a の値によって調べよ。',
      '実数解の個数', 'グラフどうしの共有点の個数', 'x³ − 3x = a と分けて、y = x³ − 3x と y = a の共有点を数える', [
        ['判別式を使う', '3次方程式には、2次の判別式は使えない'],
        ['解と係数の関係を使う', '解の和や積からは、実数解の個数はわからない'],
        ['x = a を代入する', 'a は x の値ではなく、式の中の定数'],
      ], '極大2、極小−2 より |a| > 2 で1個、a = ±2 で2個、|a| < 2 で3個'],
  ]],
  ['応用', [
    ['数学Ⅱ・微分', '点 (1, −3) から放物線 y = x² に【引いた接線】の方程式を求めよ。',
      '点 (1, −3) から引いた接線', '(1, −3) は曲線の上にない。接点は別にある', '接点を (t, t²) とおいて接線を作り、(1, −3) を通る条件で t を出す', [
        ['x = 1 で微分した値を傾きにする', '(1, −3) は曲線の上にないので、そこは接点ではない'],
        ['(1, −3) と原点を結ぶ', '原点で接するとは限らない'],
        ['y = x² と y = −3 を連立する', 'y = −3 は接線ではない'],
      ], 't² − 2t − 3 = 0 より t = 3, −1。y = 6x − 9 と y = −2x − 1'],
    ['数学Ⅰ・2次関数', '2次方程式 x² − 2ax + a + 2 = 0 が【異なる2つの正の解】をもつような、定数 a の値の範囲を求めよ。',
      '異なる2つの正の解', 'x > 0 の所で x 軸と2回交わる', 'グラフで、判別式 > 0・軸 > 0・f(0) > 0 の3つを並べる', [
        ['判別式 D > 0 だけにする', '負の解が2つの場合も入ってしまう'],
        ['2つの解の和 > 0 だけにする', '実数かどうかと、片方だけ負の場合が見えない'],
        ['f(0) > 0 だけにする', '解がない場合や、2つとも負の場合も入る'],
      ], 'a < −1 または a > 2、a > 0、a > −2 より a > 2'],
    ['数学Ⅱ・微分', '【x ≧ 0 のすべての x に対して】x³ − 3x + a ≧ 0 が成り立つような、定数 a の値の範囲を求めよ。',
      'x ≧ 0 のすべての x に対して', 'x ≧ 0 の部分だけ、グラフが x 軸以上', '増減表を作り、x ≧ 0 での最小値 ≧ 0 にする', [
        ['判別式 D < 0 にする', '3次式には2次の判別式は使えない'],
        ['x = 0 を代入して a ≧ 0 にする', 'x = 0 より x = 1 のほうが低い'],
        ['最大値 ≧ 0 にする', '一部が上でも、すべての x とは限らない'],
      ], 'x = 1 で最小値 a − 2 より a ≧ 2'],
    ['数学Ⅱ・指数関数', '方程式 4ˣ + 2ˣ⁺¹ − a = 0 が【実数解をもつ】ような、定数 a の値の範囲を求めよ。',
      '実数解をもつ', '2ˣ = t とおいたとき、t > 0 の解がある', 't = 2ˣ（t > 0）とおき、t の2次方程式が t > 0 の解をもつ条件にする', [
        ['t = 2ˣ とおいて D ≧ 0 だけにする', 't が負の解しかない場合も入る。t > 0 が必要'],
        ['x = 0 を代入して a を出す', '1つの a しか出てこない'],
        ['両辺の対数をとる', '足し算の式なので、対数でまとめられない'],
      ], 't² + 2t = a で、t > 0 のとき t² + 2t > 0 より a > 0'],
    ['数学Ⅱ・三角関数', '0 ≦ θ < 2π のとき、関数 y = 【cos 2θ + 2 sin θ】の最大値と最小値を求めよ。',
      'cos 2θ と sin θ がまざった式', '2倍角で sin θ だけの式にできる', '2倍角で sin θ にそろえ、t = sin θ（−1 ≦ t ≦ 1）とおく', [
        ['t = sin θ とおいて、t の範囲を考えない', 't は −1 から 1 までしか動かない'],
        ['cos 2θ と 2 sin θ の最大値をそれぞれ足す', '最大になる θ がちがうので、足しても最大値にならない'],
        ['θ = 0 を代入する', '1つの θ の値しかわからない'],
      ], 'y = −2t² + 2t + 1 より 最大値 $\\frac{3}{2}$、最小値 −3'],
    ['数学Ⅱ・積分', '放物線 y = x² 上の点 (1, 1) における接線を ℓ とする。【放物線と接線 ℓ および y 軸で囲まれた図形】の面積を求めよ。',
      '放物線と接線 ℓ および y 軸で囲まれた図形', '3本の線で囲まれた部分', 'ℓ の式を出し、接点と y 軸の x 座標で区間を決め、上下を見て積分', [
        ['$\\int_0^1 \\{(2x-1)-x^2\\}\\,dx$ を計算する', '上下が逆。放物線のほうが上なので、負の値が出る'],
        ['放物線と ℓ の交点を判別式で出す', '接しているので交点は接点の1つだけ。区間の片方は y 軸'],
        ['ℓ と x 軸・y 軸の三角形を出す', '囲む線に x 軸は入っていない'],
      ], 'ℓ は y = 2x − 1。$\\int_0^1 (x-1)^2\\,dx = \\frac{1}{3}$'],
  ]],
];
const MX_LETTERS = ['A', 'B', 'C', 'D'];

/* $...$ を KaTeX で描く（テーマの数式設定とは別に、この教材では常に描く）。【 】はキーの色づけ */
function mxTex(s) {
  return String(s ?? '').split(/(\$[^$\n]+?\$)/g).map((p) => {
    const m = p.match(/^\$([^$\n]+?)\$$/);
    if (!m) return esc(p);
    if (!window.katex) return esc(m[1]);
    try { return window.katex.renderToString(`\\displaystyle ${m[1]}`, { throwOnError: false }); } catch (e) { return esc(m[1]); }
  }).join('');
}
const mxText = (s) => String(s ?? '').split(/【|】/).map((p, i) => (i % 2 ? `<mark class="mx-key">${mxTex(p)}</mark>` : mxTex(p))).join('');
const mxPlain = (s) => String(s ?? '').replace(/\$([^$\n]+?)\$/g, '$1').replace(/\\overrightarrow\{(\w+)\}/g, '$1→');

/* 「AIでまとめて作る」に貼ったJSONから、数学キーの教材を作る（問題はこのファイルの中のものだけ） */
function mxFromJson(x) {
  const used = new Set();
  const sets = MX_BANK.map(([level, list]) => {
    const qs = list.map(([area, q, key, mean, move, wrongs, ans]) => {
      let id = `m${rdHash(`${level}|${q}`)}`, k = 1;
      while (used.has(id)) id = `m${rdHash(`${level}|${q}|${k++}`)}`;
      used.add(id);
      return { id, type: 'mkey', q, key, mean, move, wrongs, ans, ref: area, a: mxPlain(move), wrong: [], correct: [] };
    });
    return { id: `s${rdHash(level)}`, title: level, pages: '', qs };
  });
  return { id: uid(), name: rdClip(x && x.name, 80) || '問題文のキー（数学）', mkey: true, sets, res: {} };
}

/* ---------- 解く画面（一手えらび） ---------- */
function mxHead(run, q) {
  return `<div class="progress"><i style="width:${(run.i / run.qs.length) * 100}%"></i></div>
    <section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">
      <div><div class="mute small">${esc(q.ref)} ・ ${esc(q.work)}</div><div class="rd-ref">このキーの最初の一手は？</div></div>
      <span class="badge s-new">一手えらび</span></div></section>
    <section class="card mx-q">${mxText(q.q)}</section>`;
}
const mxOptText = (q, k) => (k === 0 ? q.move : q.wrongs[k - 1][0]);
function mxRun(r) {
  const run = rdRun, q = run.qs[run.i];
  if (!run.opts) run.opts = rdShuffle([0, 1, 2, 3]);
  const done = run.stage === 'done', pick = run.sel[0];
  const opt = (k, i) => {
    let cls = !done && pick === i ? ' sel' : '';
    let mk = MX_LETTERS[i];
    if (done) { cls = k === 0 ? ' right' : pick === i ? ' miss' : ''; if (k === 0) mk = '〇'; else if (pick === i) mk = '×'; }
    return `<button type="button" class="rd-opt${cls}" ${done ? 'disabled' : `data-act="mx-pick" data-i="${i}"`}><span class="mx-lt">${mk}</span><span>${mxTex(mxOptText(q, k))}</span></button>`;
  };
  let body = `${mxHead(run, q)}<div class="rd-opts" id="mx-opts">${run.opts.map(opt).join('')}</div>`;
  if (!done) {
    body += `<button class="btn primary block" id="mx-check" data-act="mx-check" ${pick === undefined ? 'disabled' : ''}>答え合わせ</button>
      <p class="mute small" style="text-align:center;margin:0">色のついた言い回しが「キー」。キーを読みかえると、最初にやることが決まる</p>`;
  } else {
    const others = run.opts.filter((k) => k !== 0);
    body += `<section class="card mx-res">
      <div class="rd-verdict ${run.lastOk ? 'ok' : 'ng'}">${run.lastOk ? '正解' : '不正解'}</div>
      <div class="mx-row"><span class="mx-lab">キー</span><span><mark class="mx-key">${mxTex(q.key)}</mark></span></div>
      <div class="mx-row"><span class="mx-lab">意味</span><span>${mxTex(q.mean)}</span></div>
      <div class="mx-row"><span class="mx-lab">一手</span><b>${mxTex(q.move)}</b></div>
      ${q.ans ? `<div class="mx-row"><span class="mx-lab">答え</span><span>${mxTex(q.ans)}</span></div>` : ''}</section>
    <section class="card mx-res"><div class="mute small">ほかの選択肢がちがう理由</div>
      ${others.map((k) => { const i = run.opts.indexOf(k); return `<div class="mx-why"><div><span class="mx-lt">${MX_LETTERS[i]}</span>${mxTex(q.wrongs[k - 1][0])}</div><div class="mute small">${mxTex(q.wrongs[k - 1][1])}</div></div>`; }).join('')}</section>
    <button class="btn primary block" data-act="rd-next">${run.i + 1 >= run.qs.length ? '結果を見る' : '次のキーへ'}</button>`;
  }
  render({ title: `問題文のキー ${run.i + 1}/${run.qs.length}`, back: `/read/${r.id}`, body });
}

const mxActs = {
  'mx-pick'(el) {
    const run = rdRun; if (!run || run.stage !== 'ask') return;
    run.sel = [+el.dataset.i];
    document.querySelectorAll('#mx-opts .rd-opt').forEach((b, i) => b.classList.toggle('sel', i === run.sel[0]));
    const c = document.getElementById('mx-check'); if (c) c.disabled = false;
  },
  'mx-check'() {
    const run = rdRun; if (!run || run.stage !== 'ask' || !run.sel.length) return;
    rdRecord(run.opts[run.sel[0]] === 0);
  },
};
Object.assign(readActs, mxActs);
