'use strict';

/* ============================================================
   単位ラボ（物理の単位の隠し教材）
   電卓のようにキーで式を組み、単位が目標と一致するかを確かめる。
   - キーは分野チップ（基本・力学・熱・波・電磁気・原子）で入れ替わる。℃は掛け算の単位ではないので入れない
   - 問題はこのファイルに入っている自作の問題だけ（教科書や学校の問題・答えは使わない）
   - 種類: 分解（基本単位だけで書く）／式作り（決まったキーで目標の単位を作る）／微積（d/dt・∫dt などを使う）／公式ならべ（既存の並べ替え）
   - 教材タブ「AIでまとめて作る」に {"materials":[{"kind":"単位ラボ"}]} を貼ると、別枠教材として出る
   - 記録は state.reads の中だけ（一問一答のテスト・今日の復習・つまずきには混ざらない）
   read.js のあと、app.js より先に読み込む。
   ============================================================ */

const UL_KIND = '単位ラボ';
const UL_BASE = ['kg', 'm', 's', 'A', 'K', 'mol']; // 次元の並び（表示もこの順）
/* 単位: [記号, 読み, 基本単位での組み立て]。組み立ては前に書いた単位だけを使う */
const UL_DEFS = [
  ['m', 'メートル'], ['kg', 'キログラム'], ['s', '秒'], ['A', 'アンペア'], ['K', 'ケルビン'], ['mol', 'モル'],
  ['N', 'ニュートン', 'kg × m ÷ s ^2'], ['J', 'ジュール', 'N × m'], ['W', 'ワット', 'J ÷ s'], ['Pa', 'パスカル', 'N ÷ m ^2'], ['rad', 'ラジアン', ''],
  ['Hz', 'ヘルツ', 's ^-1'],
  ['C', 'クーロン', 'A × s'], ['V', 'ボルト', 'W ÷ A'], ['Ω', 'オーム', 'V ÷ A'], ['F', 'ファラド', 'C ÷ V'], ['Wb', 'ウェーバ', 'V × s'], ['T', 'テスラ', 'Wb ÷ m ^2'], ['H', 'ヘンリー', 'Wb ÷ A'],
  ['eV', '電子ボルト', 'J'], ['u', '原子質量単位', 'kg'], ['Bq', 'ベクレル', 's ^-1'], ['Gy', 'グレイ', 'J ÷ kg'], ['Sv', 'シーベルト', 'J ÷ kg'],
];
const UL_GROUPS = [
  ['基本', ['m', 'kg', 's', 'A', 'K', 'mol']],
  ['力学', ['N', 'J', 'W', 'Pa', 'rad']],
  ['熱', ['J', 'Pa', 'K', 'mol']],
  ['波', ['Hz', 'rad', 'm', 's']],
  ['電磁気', ['C', 'V', 'Ω', 'F', 'T', 'Wb', 'H', 'A']],
  ['原子', ['eV', 'u', 'Bq', 'Gy', 'Sv']],
];
const UL_CALC = { 'd/dt': ['s', -1], '∫dt': ['s', 1], 'd/dx': ['m', -1], '∫dx': ['m', 1] }; // 微分は ÷、積分は × と同じ
const UL_POST = { '^2': 2, '^3': 3, '^-1': -1 };
const UL_U = {};

/* ---------- 式の読み取り（トークンの並び → 次元） ---------- */
const ulZero = () => UL_BASE.map(() => 0);
const ulMul = (a, b, k = 1) => a.map((v, i) => v + k * b[i]);
const ulSame = (a, b) => !!a && !!b && a.every((v, i) => v === b[i]);
const ulToks = (s) => String(s || '').split(' ').filter(Boolean);
function ulDims(toks) {
  let p = 0;
  const atom = () => {
    const t = toks[p];
    if (UL_U[t]) { p++; return UL_U[t].d; }
    if (UL_CALC[t]) { p++; const [u, k] = UL_CALC[t]; return ulMul(ulZero(), UL_U[u].d, k); }
    if (t === '(') {
      p++;
      const e = expr();
      if (!e || toks[p] !== ')') return null;
      p++; return e;
    }
    return null;
  };
  const term = () => {
    let d = atom();
    while (d && UL_POST[toks[p]] !== undefined) { const k = UL_POST[toks[p++]]; d = d.map((v) => v * k); }
    return d;
  };
  const startsAtom = (t) => !!UL_U[t] || !!UL_CALC[t] || t === '(';
  const expr = () => {
    let d = term();
    while (d && p < toks.length) {
      const t = toks[p];
      if (t === '×' || t === '÷') {
        p++;
        const r = term();
        if (!r) return null;
        d = ulMul(d, r, t === '÷' ? -1 : 1);
      } else if (startsAtom(t)) { // 並べて書いたら掛け算
        const r = term();
        if (!r) return null;
        d = ulMul(d, r);
      } else break;
    }
    return d;
  };
  if (!toks.length) return null;
  const d = expr();
  return d && p === toks.length ? d : null;
}
for (const [sym, name, def] of UL_DEFS) {
  const base = UL_BASE.indexOf(sym);
  UL_U[sym] = { name, d: base >= 0 ? ulZero().map((_, i) => (i === base ? 1 : 0)) : def ? ulDims(ulToks(def)) : ulZero() };
}

/* ---------- 表示 ---------- */
const UL_SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const ulSupTxt = (n) => String(n).split('').map((c) => UL_SUP[c] || c).join('');
const ulSup = (n) => `<sup>${String(n).replace('-', '−')}</sup>`;
function ulDimsHtml(d, txt) {
  const parts = UL_BASE.map((u, i) => (d[i] ? `${u}${d[i] === 1 ? '' : txt ? ulSupTxt(d[i]) : ulSup(d[i])}` : '')).filter(Boolean);
  return parts.length ? parts.join(txt ? '·' : ' · ') : '1（単位なし）';
}
const ulEndsAtom = (t) => !!UL_U[t] || !!UL_CALC[t] || t === ')' || UL_POST[t] !== undefined;
function ulExprHtml(toks, txt) {
  const esc2 = txt ? (s) => s : esc;
  return toks.map((t, i) => {
    const after = i && ulEndsAtom(toks[i - 1]);
    const gap = after && UL_CALC[t] ? ' ' : after && (UL_U[t] || t === '(') ? (txt ? '·' : ' · ') : '';
    if (UL_POST[t] !== undefined) return txt ? ulSupTxt(UL_POST[t]) : ulSup(UL_POST[t]);
    if (t === '×' || t === '÷') return ` ${t} `;
    return gap + esc2(t);
  }).join('');
}

/* ---------- 自作の問題 ----------
   単位の問題: [種類, 問い, 目標（単位の記号か式）, 使えるキー（'base'＝基本単位6つ）, 答えの例, 単位のたどり方, ひとこと, 左辺]
   公式ならべ: ['公式ならべ', 問い, 正しい順の項目, ひとこと] */
const UL_BANK = [
  ['力学', [
    ['分解', '1 N（ニュートン）を、基本単位だけで書こう', 'N', 'base', 'kg × m ÷ s ^2', ['F = ma', 'N = kg × m/s²', 'N = kg·m·s⁻²'], '力は「質量 × 加速度」。加速度の単位 m/s² に kg を掛ける'],
    ['分解', '1 J（ジュール）を、基本単位だけで書こう', 'J', 'base', 'kg × m ^2 ÷ s ^2', ['W = Fx なので J = N·m', 'N = kg·m·s⁻²', 'J = kg·m²·s⁻²'], '仕事は「力 × 動いた距離」。N にもう1つ m を掛ける'],
    ['分解', '1 W（ワット）を、基本単位だけで書こう', 'W', 'base', 'kg × m ^2 ÷ s ^3', ['P = W/t なので W = J ÷ s', 'J = N × m', 'N = kg·m·s⁻²', 'W = kg·m²·s⁻³'], '仕事率は「1秒あたりの仕事」。J を s で割る'],
    ['分解', '1 Pa（パスカル）を、基本単位だけで書こう', 'Pa', 'base', 'kg ÷ m ÷ s ^2', ['p = F/S なので Pa = N ÷ m²', 'N = kg·m·s⁻²', 'Pa = kg·m⁻¹·s⁻²'], '圧力は「面積あたりの力」。N を m² で割ると m が1つ残って分母へ'],
    ['式作り', '仕事率 P = Fv の単位を、N・m・s で作ろう', 'W', 'N m s', 'N × m ÷ s', ['F → N', 'v → m ÷ s', 'P → N·m ÷ s = J ÷ s = W'], '力 × 速さでも仕事率になる。N·m が J なので J/s ＝ W', 'P'],
    ['式作り', '運動量 p = mv の単位を、kg・m・s で作ろう', 'kg m s ^-1', 'kg m s', 'kg × m ÷ s', ['m → kg', 'v → m ÷ s', 'p → kg·m·s⁻¹'], 'kg·m/s は N·s とも書ける（力積と同じ単位）', 'p'],
    ['式作り', '圧力 p = F/S の単位を、N と m で作ろう', 'Pa', 'N m', 'N ÷ m ^2', ['F → N', 'S → m²', 'p → N ÷ m² = Pa'], '面積は m²。□² のキーで2乗にできる', 'p'],
    ['式作り', '角速度 ω = θ/t の単位を、rad と s で作ろう', 'rad s ^-1', 'rad s', 'rad ÷ s', ['θ → rad', 't → s', 'ω → rad/s'], 'rad は「長さ ÷ 長さ」なので次元はなし。rad/s の次元は s⁻¹', 'ω'],
    ['公式ならべ', '1 J を基本単位まで分けていく順に並べよう', ['J = N × m', 'N = kg × m ÷ s²', 'J = kg × m² ÷ s²'], '組み立て単位を1つずつほどくと、最後は基本単位だけになる'],
    ['公式ならべ', '運動エネルギーの式を、仕事から作る順に並べよう', ['仕事 W = F x', '運動方程式 F = m a', '等加速度の式 v² − v₀² = 2 a x', 'まとめて W = ½ m v² − ½ m v₀²'], 'F = ma と等加速度の式を仕事の式に入れると、運動エネルギーの差になる'],
  ]],
  ['熱', [
    ['分解', '気体定数 R の単位を、基本単位だけで書こう', 'J ÷ ( mol × K )', 'base', 'kg × m ^2 ÷ s ^2 ÷ mol ÷ K', ['pV = nRT なので R = pV ÷ (nT)', 'pV → Pa·m³ = N·m = J なので R → J ÷ (mol·K)', 'J = N × m', 'N = kg·m·s⁻²', 'R = kg·m²·s⁻²·K⁻¹·mol⁻¹'], 'R の単位は状態方程式から出す。J の分解に、mol と K の割り算がつく', 'R'],
    ['式作り', '熱容量 C（Q = CΔT）の単位を、J と K で作ろう', 'J ÷ K', 'J K', 'J ÷ K', ['Q → J', 'ΔT → K', 'C = Q ÷ ΔT → J/K'], '1 K 上げるのに必要な熱量', 'C'],
    ['式作り', '比熱 c（Q = mcΔT）の単位を、J・kg・K で作ろう', 'J ÷ kg ÷ K', 'J kg K', 'J ÷ ( kg × K )', ['Q → J', 'm → kg、ΔT → K', 'c = Q ÷ (mΔT) → J/(kg·K)'], '1 kg を 1 K 上げるのに必要な熱量', 'c'],
    ['式作り', '気体がする仕事 W = pΔV の単位を、Pa と m で作ろう', 'J', 'Pa m', 'Pa × m ^3', ['p → Pa = N/m²', 'ΔV → m³', 'W → N/m² × m³ = N·m = J'], '圧力 × 体積はエネルギー。□³ で体積の m³', 'W'],
    ['式作り', '状態方程式 pV = nRT から、R の単位を Pa・m・mol・K で作ろう', 'J ÷ ( mol × K )', 'Pa m mol K', 'Pa × m ^3 ÷ mol ÷ K', ['R = pV ÷ (nT)', 'pV → Pa·m³ = J', 'R → J/(mol·K)'], 'pV が J になるので、R は J/(mol·K)', 'R'],
    ['式作り', '内部エネルギー U = (3/2)nRT の単位を、mol・J・K で作ろう', 'J', 'mol J K', 'mol × J ÷ ( mol × K ) × K', ['n → mol', 'R → J ÷ (mol·K)', 'T → K', 'U → J'], '数字の 3/2 には単位がない。mol と K が消えて J が残る', 'U'],
    ['公式ならべ', '状態方程式から R の単位を出す順に並べよう', ['pV = nRT', 'R = pV ÷ (nT)', 'R の単位は Pa·m³ ÷ (mol·K)', 'Pa·m³ = N·m = J なので J/(mol·K)'], '式を R について解いてから、単位を入れる'],
  ]],
  ['波', [
    ['分解', '1 Hz（ヘルツ）を、基本単位だけで書こう', 'Hz', 'base', 's ^-1', ['f = 1 ÷ T', 'T → s', 'Hz = s⁻¹'], '1秒あたりに振動する回数。回数には単位がない'],
    ['式作り', '波の速さ v = fλ の単位を、Hz と m で作ろう', 'm s ^-1', 'Hz m', 'Hz × m', ['f → Hz = s⁻¹', 'λ → m', 'v → m·s⁻¹'], 'Hz × m で m/s。速さの単位になる', 'v'],
    ['式作り', '周期 T = 1/f の単位を、Hz で作ろう', 's', 'Hz', 'Hz ^-1', ['f → Hz = s⁻¹', 'T = 1 ÷ f', 'T → s'], '□⁻¹ で逆数。Hz の逆数は s', 'T'],
    ['式作り', '波数 k = 2π/λ の単位を、rad と m で作ろう', 'rad m ^-1', 'rad m', 'rad ÷ m', ['2π → rad', 'λ → m', 'k → rad/m'], '1 m あたりに進む位相。次元は m⁻¹', 'k'],
    ['式作り', '角振動数 ω = 2πf の単位を、rad と Hz で作ろう', 'rad s ^-1', 'rad Hz', 'rad × Hz', ['2π → rad', 'f → Hz = s⁻¹', 'ω → rad/s'], '1秒あたりに進む位相。角速度と同じ単位', 'ω'],
    ['公式ならべ', 'v = fλ を作る順に並べよう', ['1周期 T のあいだに、波は λ 進む', '速さ = 進んだ距離 ÷ 時間 なので v = λ ÷ T', 'f = 1 ÷ T', 'v = f λ'], '1周期で1波長進む、から始まる'],
  ]],
  ['電磁気', [
    ['分解', '1 C（クーロン）を、基本単位だけで書こう', 'C', 'base', 'A × s', ['I = q/t なので q = I t', 'C = A × s', 'C = A·s'], '1 A の電流が 1 秒流れたときの電気量'],
    ['分解', '1 V（ボルト）を、基本単位だけで書こう', 'V', 'base', 'kg × m ^2 ÷ s ^3 ÷ A', ['P = VI なので V = W ÷ A', 'W = J ÷ s', 'J = N × m', 'N = kg·m·s⁻²', 'V = kg·m²·s⁻³·A⁻¹'], 'W を A で割る。W の分解を覚えていると速い'],
    ['分解', '1 Ω（オーム）を、基本単位だけで書こう', 'Ω', 'base', 'kg × m ^2 ÷ s ^3 ÷ A ^2', ['R = V/I なので Ω = V ÷ A', 'P = VI なので V = W ÷ A', 'W = J ÷ s、J = N × m', 'N = kg·m·s⁻²', 'Ω = kg·m²·s⁻³·A⁻²'], 'V をもう一度 A で割るので A⁻²'],
    ['分解', '1 T（テスラ）を、基本単位だけで書こう', 'T', 'base', 'kg ÷ s ^2 ÷ A', ['F = IBL なので T = N ÷ (A·m)', 'N = kg·m·s⁻²', 'T = kg·s⁻²·A⁻¹'], 'N を A と m で割ると、m が消える'],
    ['式作り', '抵抗 R = V/I の単位を、V と A で作ろう', 'Ω', 'V A', 'V ÷ A', ['V → V', 'I → A', 'R → V/A = Ω'], 'オームの法則そのもの', 'R'],
    ['式作り', '電気容量 C = Q/V の単位を、C と V で作ろう', 'F', 'C V', 'C ÷ V', ['Q → C', 'V → V', 'C → C/V = F'], '1 V あたりにためられる電気量'],
    ['式作り', '磁束 Φ = BS の単位を、T と m で作ろう', 'Wb', 'T m', 'T × m ^2', ['B → T', 'S → m²', 'Φ → T·m² = Wb'], '磁束密度 × 面積。T = Wb/m² の裏返し', 'Φ'],
    ['式作り', '自己インダクタンス L（V = L ΔI/Δt）の単位を、V・A・s で作ろう', 'H', 'V A s', 'V × s ÷ A', ['L = V ÷ (ΔI/Δt)', 'ΔI/Δt → A/s', 'L → V·s/A = H'], 'V·s は Wb なので H = Wb/A とも書ける', 'L'],
    ['式作り', '電力 P = VI の単位を、V と A で作ろう', 'W', 'V A', 'V × A', ['V → V', 'I → A', 'P → V·A = W'], '電圧 × 電流で仕事率', 'P'],
    ['式作り', 'ローレンツ力 f = qvB が N になるか、C・m・s・T で作って確かめよう', 'N', 'C m s T', 'C × m ÷ s × T', ['q → C = A·s', 'v → m/s', 'B → T = kg·s⁻²·A⁻¹', 'f → kg·m·s⁻² = N'], 'A と s が消えて、ちゃんと力の単位になる', 'f'],
    ['公式ならべ', '1 V を基本単位まで分けていく順に並べよう', ['V = W ÷ A', 'W = J ÷ s', 'J = N × m', 'N = kg × m ÷ s²', 'V = kg·m²·s⁻³·A⁻¹'], 'W → J → N と、組み立て単位を順にほどく'],
    ['公式ならべ', '1 T を N・A・m で表す順に並べよう', ['電流が磁場から受ける力 F = I B L', 'B = F ÷ (I L)', 'T = N ÷ (A·m)'], '力の式を B について解くと、T の中身がわかる'],
  ]],
  ['原子', [
    ['分解', '1 eV（電子ボルト）を、基本単位だけで書こう', 'eV', 'base', 'kg × m ^2 ÷ s ^2', ['1 eV = 電子1個を 1 V で加速した仕事', '仕事（エネルギー）なので J と同じ形', 'J = N × m', 'N = kg·m·s⁻²', 'eV → kg·m²·s⁻²'], '大きさは J よりずっと小さいけれど、単位の形は J と同じ'],
    ['分解', '1 Sv（シーベルト）を、基本単位だけで書こう', 'Sv', 'base', 'm ^2 ÷ s ^2', ['Sv = J ÷ kg', 'J = N × m', 'N = kg·m·s⁻²', 'Sv = m²·s⁻²'], 'kg が消えて、m² と s だけが残る（Gy も同じ形）'],
    ['式作り', 'eV を、C と V で作ろう', 'eV', 'C V', 'C × V', ['電圧 V で電気量 q を動かす仕事は W = qV', 'q → C、V → V', 'W → C·V = J'], '電気量 × 電圧は仕事。だからエネルギーの単位になる', 'W'],
    ['式作り', '光子のエネルギー E = hf から、プランク定数 h の単位を J と Hz で作ろう', 'J × s', 'J Hz', 'J ÷ Hz', ['h = E ÷ f', 'f → Hz = s⁻¹', 'h → J·s'], 'Hz で割るのは s を掛けるのと同じ', 'h'],
    ['式作り', '放射能（1秒あたりに崩れる原子の数）の単位 Bq を、s で作ろう', 'Bq', 's', 's ^-1', ['数には単位がない', '1秒あたり → ÷ s', 'Bq = s⁻¹'], 'Hz と同じ形だけど、意味は「崩れる回数」'],
    ['式作り', '吸収線量（吸収したエネルギー ÷ 質量）の単位 Gy を、J と kg で作ろう', 'Gy', 'J kg', 'J ÷ kg', ['E → J', 'm → kg', 'D → J/kg = Gy'], '1 kg あたりに吸収したエネルギー', 'D'],
    ['式作り', 'E = mc² が J になるか、u・m・s で作って確かめよう', 'J', 'u m s', 'u × ( m ÷ s ) ^2', ['m → u（質量）', 'c → m/s', 'E → kg·m²·s⁻² = J'], '質量 × 速さ² はエネルギーの形', 'E'],
    ['公式ならべ', '物質波 λ = h/(mv) の単位が m になるのを確かめる順に並べよう', ['h の単位は J·s', 'mv の単位は kg·m·s⁻¹', 'J·s = kg·m²·s⁻¹', 'λ = kg·m²·s⁻¹ ÷ (kg·m·s⁻¹) = m'], 'h と mv を基本単位にそろえると、m だけが残る'],
  ]],
  ['微積', [
    ['微積', '速度 v = dx/dt の単位を、m と d/dt で作ろう', 'm s ^-1', 'm d/dt', 'm d/dt', ['x → m', 'd/dt → ÷ s', 'v → m/s'], '時間で微分すると、単位は ÷ s', 'v'],
    ['微積', '加速度 a = d²x/dt² の単位を、m と d/dt で作ろう', 'm ÷ s ^2', 'm d/dt', 'm d/dt d/dt', ['x → m', 'd/dt を2回 → ÷ s²', 'a → m/s²'], '2回微分なので s で2回割る', 'a'],
    ['微積', '力積 ∫F dt の単位を、N と ∫dt で作ろう', 'kg m s ^-1', 'N ∫dt', 'N ∫dt', ['F → N', '∫…dt → × s', '力積 → N·s = kg·m·s⁻¹'], '時間で積分すると、単位は × s。運動量と同じ単位になる', 'I'],
    ['微積', '仕事 W = ∫F dx の単位を、N と ∫dx で作ろう', 'J', 'N ∫dx', 'N ∫dx', ['F → N', '∫…dx → × m', 'W → N·m = J'], '位置で積分すると × m', 'W'],
    ['微積', '電流 I = dq/dt の単位を、C と d/dt で作ろう', 'A', 'C d/dt', 'C d/dt', ['q → C', 'd/dt → ÷ s', 'I → C/s = A'], '1秒あたりに通る電気量', 'I'],
    ['微積', '電荷 q = ∫I dt の単位を、A と ∫dt で作ろう', 'C', 'A ∫dt', 'A ∫dt', ['I → A', '∫…dt → × s', 'q → A·s = C'], '電流を時間で足し合わせると電気量', 'q'],
    ['微積', '誘導起電力 V = −dΦ/dt の単位を、Wb と d/dt で作ろう', 'V', 'Wb d/dt', 'Wb d/dt', ['Φ → Wb', 'd/dt → ÷ s', 'V → Wb/s = V'], 'マイナスは向きの話で、単位には関係しない', 'V'],
    ['微積', '仕事率 P = dW/dt の単位を、J と d/dt で作ろう', 'W', 'J d/dt', 'J d/dt', ['W → J', 'd/dt → ÷ s', 'P → J/s = W'], '仕事を時間で微分すると仕事率', 'P'],
    ['公式ならべ', 'v-t グラフの面積が変位になる流れを、順に並べよう', ['v = dx/dt', 'dx = v dt', 'x = ∫v dt', '単位は m·s⁻¹ × s = m'], '微分の式を、積分の式に書き直す'],
    ['公式ならべ', '仕事と運動エネルギーを、微積でつなぐ順に並べよう', ['W = ∫F dx', 'F = m dv/dt', 'dx = v dt なので W = ∫m v dv', 'W = ½ m v² − ½ m v₀²'], 'dt を消して v で積分すると、½mv² が出てくる'],
  ]],
];
/* 分解の問題で、組み立て単位をほどく順（答え合わせの画面に出す）。キーは左辺の記号 */
const UL_CHAIN = {
  N: 'N → 基本単位', J: 'J → N → 基本単位', W: 'W → J → N → 基本単位', Pa: 'Pa → N → 基本単位',
  R: 'R → J → N → 基本単位', Hz: 'Hz → 基本単位', C: 'C → 基本単位',
  V: 'V → W → J → N → 基本単位', Ω: 'Ω → V → W → J → N → 基本単位', T: 'T → N → 基本単位',
  eV: 'eV → J → N → 基本単位', Sv: 'Sv → J → N → 基本単位',
};
const UL_MODE = { 分解: '単位を分解する', 式作り: '単位から式を作る', 微積: '微積で単位を作る', 公式ならべ: '公式をならべる' };

/* 「AIでまとめて作る」に貼ったJSONから、単位ラボの教材を作る（問題はこのファイルの中のものだけ） */
function ulFromJson(x) {
  const used = new Set();
  const sets = UL_BANK.map(([field, list]) => {
    const qs = list.map((row) => {
      const [mode, q] = row;
      let id = `u${rdHash(`${field}|${q}`)}`, k = 1;
      while (used.has(id)) id = `u${rdHash(`${field}|${q}|${k++}`)}`;
      used.add(id);
      if (mode === '公式ならべ') {
        const [, , items, exp] = row;
        return { id, type: 'order', q, items, a: items.join('→'), wrong: [], correct: [], ref: mode, exp };
      }
      const [, , target, keys, ans, steps, exp, lhs] = row;
      const tk = ulToks(target);
      const lhsTxt = lhs || (tk.length === 1 ? target : '');
      return {
        id, type: 'unit', mode, q, target, keys: keys === 'base' ? [...UL_BASE] : ulToks(keys), ans, steps, exp, lhs: lhsTxt, ref: mode, ...(mode === '分解' && UL_CHAIN[lhsTxt] ? { chain: UL_CHAIN[lhsTxt] } : {}),
        a: `${lhsTxt ? `${lhsTxt} = ` : ''}${ulExprHtml(ulToks(ans), true)}（${ulDimsHtml(ulDims(tk), true)}）`, wrong: [], correct: [],
      };
    });
    return { id: `s${rdHash(field)}`, title: field, pages: '', qs };
  });
  return { id: uid(), name: rdClip(x && x.name, 80) || UL_KIND, unit: true, sets, res: {} };
}

/* ---------- 解く画面（電卓） ---------- */
function ulStart(q) {
  const allowed = new Set(q.keys);
  let best = 0, bestN = -1;
  UL_GROUPS.forEach(([, keys], i) => { const n = keys.filter((k) => allowed.has(k)).length; if (n > bestN) { best = i; bestN = n; } });
  return { id: q.id, toks: [], tab: best };
}
function ulHead(r, run, q) {
  return `<div class="progress"><i style="width:${(run.i / run.qs.length) * 100}%"></i></div>
    <section class="card" style="padding:10px 14px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">
      <div><div class="mute small">物理・${esc(q.work)}</div><div class="rd-ref">${UL_MODE[q.mode] || ''}</div></div>
      <span class="badge s-new">${esc(q.mode)}</span></div></section>`;
}
function ulStrip(q, toks) {
  const d = ulDims(toks), goal = ulDims(ulToks(q.target));
  if (!toks.length) return '<span class="mute">キーを押して式を作ろう</span>';
  if (!d) return '<span class="mute">今</span><span class="ul-now mute">式がとちゅう</span>';
  return `<span class="mute">今</span><span class="ul-now">${ulDimsHtml(d)}</span>${ulSame(d, goal) ? '<span class="badge s-auto">目標と一致</span>' : ''}`;
}
function ulExprBox(q, toks) {
  return `${q.lhs ? `<span class="ul-lhs">${esc(q.lhs)} =</span> ` : ''}${toks.length ? ulExprHtml(toks) : ''}<i class="ul-caret"></i>`;
}
function ulKeys(q, tab) {
  const allowed = new Set(q.keys);
  return UL_GROUPS[tab][1].map((k) => `<button type="button" class="ul-key${UL_BASE.includes(k) ? ' base' : ''}" data-act="ul-key" data-k="${esc(k)}" ${allowed.has(k) ? '' : 'disabled'}><b>${esc(k)}</b><span>${UL_U[k].name}</span></button>`).join('');
}
function ulRun(r) {
  const run = rdRun, q = run.qs[run.i];
  if (run.stage === 'done') return ulDone(r);
  if (!run.ul || run.ul.id !== q.id) run.ul = ulStart(q);
  const u = run.ul, allowed = new Set(q.keys);
  const calc = Object.keys(UL_CALC).filter((k) => allowed.has(k));
  const op = (k, label, cls = 'op') => `<button type="button" class="ul-key ${cls}" data-act="ul-key" data-k="${k}"><b>${label}</b></button>`;
  const body = `${ulHead(r, run, q)}
    <section class="card ul-display">
      <div class="ul-q">${esc(q.q)}</div>
      <div class="ul-expr" id="ul-expr">${ulExprBox(q, u.toks)}</div>
      <div class="ul-strip" id="ul-strip">${ulStrip(q, u.toks)}</div>
    </section>
    <div class="chips ul-tabs">${UL_GROUPS.map(([name], i) => `<button class="chip ${i === u.tab ? 'on' : ''}" data-act="ul-tab" data-t="${i}">${name}</button>`).join('')}</div>
    <div class="ul-keys" id="ul-keys">${ulKeys(q, u.tab)}</div>
    <div class="ul-sep"></div>
    <div class="ul-keys">
      ${op('×', '×')}${op('÷', '÷')}${op('(', '(')}${op(')', ')')}
      ${op('^2', '□<sup>2</sup>')}${op('^3', '□<sup>3</sup>')}${op('^-1', '□<sup>−1</sup>')}<button type="button" class="ul-key sub" data-act="ul-del">消す</button>
      ${calc.map((k) => op(k, esc(k), 'op calc')).join('')}
    </div>
    <div class="row grow"><button class="btn" data-act="ul-clear">クリア</button><button class="btn primary" data-act="ul-check">答え合わせ</button></div>
    <p class="mute small" style="text-align:center;margin:0">分野をタップするとキーが入れかわる<br>使えるキーだけが押せる・基本単位は濃い枠</p>
    <div class="row center"><button class="btn sm" data-act="ul-give">わからないので答えを見る</button></div>`;
  render({ title: `単位ラボ ${run.i + 1}/${run.qs.length}`, back: `/read/${r.id}`, body });
}
function ulRefresh() {
  const run = rdRun, q = run && run.qs[run.i];
  if (!q || !run.ul) return;
  const e = document.getElementById('ul-expr'), s = document.getElementById('ul-strip');
  if (e) e.innerHTML = ulExprBox(q, run.ul.toks);
  if (s) s.innerHTML = ulStrip(q, run.ul.toks);
}

/* 答え合わせの画面 */
function ulDone(r) {
  const run = rdRun, q = run.qs[run.i];
  const mine = run.ulMine || [];
  const md = ulDims(mine), goal = ulDims(ulToks(q.target));
  const lhs = q.lhs ? `${esc(q.lhs)} = ` : '';
  const body = `${ulHead(r, run, q)}
    <section class="card"><div style="text-align:left;line-height:1.7">${esc(q.q)}</div></section>
    <div class="rd-verdict ${run.lastOk ? 'ok' : 'ng'}" style="margin:2px 2px 0">${run.lastOk ? '正解（単位が目標と一致）' : run.ulGave ? '答えを見た' : '不正解（単位が目標とちがう）'}</div>
    ${mine.length ? `<section class="card ul-res"><div class="mute small">あなたの式</div><div class="ul-res-expr">${lhs}${ulExprHtml(mine)}</div>
      <div class="mute small" style="margin-top:4px">${md ? `→ ${ulDimsHtml(md)}` : '式がとちゅう'}</div></section>` : ''}
    ${run.lastOk && mine.join(' ') === q.ans ? '' : `<section class="card ul-res"><div class="mute small">${run.lastOk ? 'ほかの正解の例' : '答えの例'}</div><div class="ul-res-expr">${lhs}${ulExprHtml(ulToks(q.ans))}</div>
      <div class="mute small" style="margin-top:4px">目標 → ${ulDimsHtml(goal)}</div></section>`}
    <div class="panel-title" style="font-size:15px;margin:4px 2px -4px">単位のたどり方</div>
    ${q.chain ? `<section class="card ul-chain"><div class="mute small">ほどく順</div><div class="ul-chain-row">${esc(q.chain)}</div></section>` : ''}
    <div class="rd-opts">${(q.steps || []).map((s, i, a) => `<div class="rd-opt ul-step ${i === a.length - 1 ? 'right' : 'plain'}"><span class="rd-num on">${i + 1}</span><span>${esc(s)}</span></div>`).join('')}</div>
    ${q.exp ? `<section class="card" style="text-align:left;padding:14px 16px"><div class="small">${esc(q.exp)}</div></section>` : ''}
    <button class="btn primary block" data-act="rd-next">${run.i + 1 >= run.qs.length ? '結果を見る' : '次へ'}</button>`;
  render({ title: `単位ラボ ${run.i + 1}/${run.qs.length}`, back: `/read/${r.id}`, body });
}

const ulActs = {
  'ul-key'(el) {
    const run = rdRun; if (!run || !run.ul || run.stage !== 'ask') return;
    const q = run.qs[run.i], k = el.dataset.k;
    if ((UL_U[k] || UL_CALC[k]) && !q.keys.includes(k)) return;
    if (run.ul.toks.length >= 40) return toast('式が長すぎます');
    run.ul.toks.push(k);
    ulRefresh();
  },
  'ul-del'() { const run = rdRun; if (!run || !run.ul) return; run.ul.toks.pop(); ulRefresh(); },
  'ul-clear'() { const run = rdRun; if (!run || !run.ul) return; run.ul.toks = []; ulRefresh(); },
  'ul-tab'(el) {
    const run = rdRun; if (!run || !run.ul) return;
    run.ul.tab = Math.max(0, Math.min(UL_GROUPS.length - 1, +el.dataset.t || 0));
    const q = run.qs[run.i];
    document.querySelectorAll('.ul-tabs .chip').forEach((c, i) => c.classList.toggle('on', i === run.ul.tab));
    const box = document.getElementById('ul-keys');
    if (box) box.innerHTML = ulKeys(q, run.ul.tab);
  },
  'ul-check'() {
    const run = rdRun; if (!run || !run.ul || run.stage !== 'ask') return;
    const q = run.qs[run.i], d = ulDims(run.ul.toks);
    if (!run.ul.toks.length) return toast('キーを押して式を作ろう');
    if (!d) return toast('式がとちゅうです（かっこや ×・÷ の後ろを確かめよう）');
    run.ulMine = run.ul.toks; run.ulGave = false; run.ul = null;
    window.scrollTo(0, 0);
    rdRecord(ulSame(d, ulDims(ulToks(q.target))));
  },
  'ul-give'() {
    const run = rdRun; if (!run || !run.ul || run.stage !== 'ask') return;
    run.ulMine = run.ul.toks; run.ulGave = true; run.ul = null;
    window.scrollTo(0, 0);
    rdRecord(false);
  },
};
Object.assign(readActs, ulActs);
