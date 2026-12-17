'use strict';

/* ============================================================
   Orbit の「1日の量」の計算（計画モード）。画面・保存には関わらない、数だけの関数。
   決めたこと（ゆづちゃん 2026-12-17）:
   - 1日の上限は「分」で決める。復習を先に数えて、残りの時間で新規を入れる
     （12-18 公開版で、溜まった復習で新規が0になったので、新規の分（上限の半分まで）は先に取っておく形に直した）
   - 1枚・1問の時間は、教材ごとに解いた時間のまん中の値（中央値）。一問一答は1分をこえたものは数えない
   - 試験までの最後の何割か（標準3割）は復習だけ。その期間も上限はこえないように、ならす
   - 足りなくなりそうなら早めに知らせて、本人が「上限を上げる／割合を変える」を選ぶ（勝手に上げない）

   カードの「完成」＝試験日に思い出せる確率が 9割以上 かつ 直近2回を速く正解（自動化）。
   ① 忘れ方は FSRS の R(t) = (1 + 19/81 · t/S)^(−1/2)。R(S) = 0.9 なので、条件は S ≥ L
      （S＝記憶の安定度（日）、L＝最後に解いた日から試験日までの日数）
   ② あと何回いるか k = max(⌈log(L/S) / log g⌉, a)
      （g＝正解したときの S の伸び、a＝自動化まであと何回速く正解がいるか 0〜2）
   ③ まちがえる分も入れた回数 K = k / 0.9 + f（f＝そのカードの忘れやすさからの、やり直しの見込み）
   ④ 残りの時間 W = Σ K·s / 60（分）。1日に要る分 = W / 残りの日数
   ⑤ 優先度 P = K / c（c＝試験まで入れられる残りの回数＝残りの日数）。1に近い（大きい）順に出す
   ⑥ 復習だけの期間は、まだ完成していないカードを、強いカードから先に（弱いカードほど試験日の近くに）ならして出す
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OrbitLoad = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  /* ---------- 変えやすい定数 ---------- */
  const FACTOR = 19 / 81; // 忘れ方の式の係数（R(S) = 0.9 になる値）
  const DECAY = -0.5;
  const TARGET_R = 0.9; // 試験日に思い出せる確率の目標
  const FAST_RATIO = 0.7; // 「速い」＝その教材の正解時間の中央値 × 0.7 以内
  const FAST_NEED = 2; // 自動化に要る、続けて速く正解した回数
  const DECK_MAX_SEC = 60; // 一問一答で、1枚にこれより長くかかった記録は数えない（よそ見など）
  const MIN_SAMPLES = 3; // これより記録が少ないときは、目安の時間を使う
  const DEFAULT_SEC = { deck: 20, question: 180 }; // 記録が少ないときの目安（一問一答 20秒＝答える前と答え合わせの2回色を付ける分・問題 3分）
  const BASE_FORGET = 0.1; // 目標 0.9 のときに見込んでいる、まちがえる割合
  const NEW_SHARE = 0.5; // 溜まった復習が多い日も、上限のこの割合までは新規のために取っておく（入れたい分が少なければ、その分だけ）

  /* ---------- 忘れ方 ---------- */
  const recall = (t, S) => (S > 0 ? Math.pow(1 + (FACTOR * Math.max(0, t)) / S, DECAY) : 0);
  const median = (xs) => {
    const a = xs.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((x, y) => x - y);
    if (!a.length) return null;
    const i = a.length >> 1;
    return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
  };

  /* 1枚・1問の時間（秒）。samples は解いた時間の記録。
     { sec, n（数えた記録の数）, measured（記録で決めたか。少ないときは目安） } */
  function secPerCard(samples, deck) {
    const xs = (samples || []).filter((x) => x > 0 && (!deck || x <= DECK_MAX_SEC));
    const m = xs.length >= MIN_SAMPLES ? median(xs) : null;
    return { sec: m || (deck ? DEFAULT_SEC.deck : DEFAULT_SEC.question), n: xs.length, measured: !!m };
  }
  // 今回の時間が「速い」か。中央値がまだないときは null（呼ぶ側で判定から決める）
  const isFast = (sec, med) => (med && sec > 0 ? sec <= med * FAST_RATIO : null);

  /* 伸び方 */
  const constGrow = (g) => (s) => s * g;
  // 一問一答以外の教材の、これまでの固定の間隔（翌日 → 3日 → 7日 → 30日 → 30日…）
  const ladderGrow = (s) => (s < 2 ? 3 : s < 5 ? 7 : 30);

  /* ② あと何回いるか。S から伸ばして L に届くまでの回数（伸びが一定なら ⌈log(L/S)/log g⌉）。
     伸びが止まる（30日で頭打ちの固定の間隔）ときは、その間隔ごとに解くので、残りの日数を縮めながら数える */
  function reviewsNeeded(S, L, grow, a = 0) {
    let k = 0, s = Math.max(0.1, S), rem = L;
    while (s < rem && k < 60) {
      const n = grow(s);
      if (n <= s * 1.01) rem -= s;
      s = n; k++;
    }
    return Math.max(k, a);
  }
  // まちがえる割合（復習の回数と、忘れた回数から。記録がないうちは 0.1 から始まる）
  const forgetRate = (reps = 0, lapses = 0) => (lapses + 0.2) / (reps + 2);

  /* ③ 1枚の、試験日までの残りの回数の見込み。
     card: { isNew, S, L, grow, a, p（まちがえる割合） }
     新しいカードは、はじめて解く1回 ＋ そのあとの復習。L が 0 以下（試験日の当日・あと）は 0 */
  function cardLoad({ isNew = false, S, L, grow, a = 0, p = BASE_FORGET }) {
    if (!(L > 0)) return { k: 0, K: 0 };
    const k = reviewsNeeded(S, L, grow, a);
    const f = k * Math.max(0, p - BASE_FORGET);
    return { k, K: (isNew ? 1 : 0) + k / TARGET_R + f };
  }
  // ⑤ 優先度
  const priority = (K, daysLeft) => K / Math.max(1, daysLeft);
  // ⓪ 完成したか
  const complete = ({ S, L, fc = 0 }) => S >= L && fc >= FAST_NEED;

  /* 逆算（12-18〜）: 試験日までに要る復習の回数の合計 W を、残りの日数でならした今日の枚数。
     due＝今日が復習日のカード、pull＝前に出してよいカード（新規が終わった教材だけ）。
     今日の枚数 n を、まず復習日のカードから、足りなければ前に出すカードで埋める。入らない復習日のカードは次の日から（carried） */
  function paceReviews({ W, days, due = 0, pull = 0 }) {
    const n = days > 0 ? Math.ceil(Math.max(0, W) / days) : due;
    const fromDue = Math.min(due, n);
    return { n, fromDue, fromPull: Math.max(0, Math.min(pull, n - fromDue)), carried: due - fromDue };
  }

  /* 新規を、使える時間の中で、入れたい数の比で配る。{ neu: { key: 数 }, used } */
  function fillNews(news, budget) {
    const wantSec = news.reduce((a, x) => a + x.want * x.sec, 0);
    const neu = {};
    let used = 0;
    if (wantSec <= budget) for (const x of news) neu[x.key] = x.want;
    else {
      const ratio = wantSec ? Math.max(0, budget) / wantSec : 0;
      let rest = Math.max(0, budget);
      for (const x of news) { const n = Math.min(x.want, Math.floor(x.want * ratio)); neu[x.key] = n; rest -= n * x.sec; }
      // 切り捨てで余った時間に、1枚ずつ足していく（入れたい数の多い順）
      for (const x of [...news].sort((a, b) => b.want - a.want)) if (neu[x.key] < x.want && x.sec <= rest) { neu[x.key]++; rest -= x.sec; }
    }
    for (const x of news) used += neu[x.key] * x.sec;
    return { neu, used };
  }
  // 新規のために取っておく時間。入れたい分か、上限の NEW_SHARE か、少ない方
  const newReserve = (wantSec, limitSec) => Math.min(Math.max(0, wantSec), Math.max(0, limitSec) * NEW_SHARE);

  /* 今日の分を決める。
     reviews: [{ key, sec, P, pulled }]（pulled＝復習日はまだだけど、ならすために前に出す分）
     news: [{ key, sec, want }]（今日入れたい新規の数）
     limitSec: 今日使える残りの秒数
     1. 新規のための時間（入れたい分か、上限の半分の少ない方）を取っておく
     2. 期限の来た復習を、優先度の高い順に、残りの時間まで（溜まった復習がドッと来ても、新規が0にならない）
     3. 新規を入れる
     4. まだ時間が余ったら、入らなかった復習 → 前に出す分 の順に足す
     入らなかった復習は、明日以降に回す（毎日少しずつ、ならして片付く）。
     { rev: [key], carried: [key]（上限をこえて明日以降に回す分）, neu: { key: 数 }, used } */
  // 復習は、教材ごとに優先度の高い順に並べてから、教材を順番に1枚ずつ取る（1つの教材の溜まった復習が、ほかの教材の復習を全部押し出さないように）。
  // 教材は g、なければ key の「:」の前で分ける
  const groupOf = (r) => (r.g != null ? r.g : String(r.key).split(':')[0]);
  function interleave(reviews) {
    const byG = new Map();
    for (const r of [...reviews].sort((x, y) => y.P - x.P)) { const g = groupOf(r); if (!byG.has(g)) byG.set(g, []); byG.get(g).push(r); }
    const out = [];
    for (const list of byG.values()) list.forEach((r, k) => out.push({ r, k }));
    return out.sort((a, b) => a.k - b.k || b.r.P - a.r.P).map((x) => x.r);
  }
  function allot({ reviews = [], news = [], limitSec }) {
    const rs = [...interleave(reviews.filter((r) => !r.pulled)), ...interleave(reviews.filter((r) => r.pulled))];
    const wantSec = news.reduce((a, x) => a + x.want * x.sec, 0);
    const revCap = Math.max(0, limitSec) - newReserve(wantSec, limitSec);
    const rev = [], rest = [];
    let used = 0;
    for (const r of rs) {
      if (!r.pulled && (used + r.sec <= revCap || (!used && revCap > 0))) { rev.push(r.key); used += r.sec; }
      else rest.push(r);
    }
    const nw = fillNews(news, limitSec - used);
    used += nw.used;
    const carried = [];
    for (const r of rest) {
      if (used + r.sec <= limitSec) { rev.push(r.key); used += r.sec; }
      else if (!r.pulled) carried.push(r.key);
    }
    return { rev, carried, neu: nw.neu, used };
  }

  /* ③④ これからの1日の量の見通し。日は「今日＝0」からの番号。試験日は days（その日は数えない）。
     cards: [{ due, last, S, grow, sec }]（いま復習中のカード。due＝次の復習の日、last＝最後に解いた日。どちらも番号）
     news: [{ left, from, to, sec, S0, grow }]（まだ解いていない新規。from〜to の日に入れる予定）
     limitSec: 1日の上限（秒）。revFrom: 復習だけの期間が始まる日
     1日ずつ、今日の分（allot）と同じ決め方で、復習と新規を上限の中に入れる（入らない復習は次の日へ）。
     新規は、残りの数 ÷ 予定の残りの日数 を1日の目安にする（期間を過ぎたら、残りを入るだけ）。
     復習だけの期間は、その期間の合計を日数でならして見せる。
     { daily: [{ rev, neu }]（秒）, newEnd（新規が全部入る日の次の日。入りきらなければ null）,
       delay（教材ごとの予定の終わりより、何日おくれるか。いちばん大きい教材の日数）, leftRev（試験日までに回りきらない復習の数） } */
  function forecast({ cards = [], news = [], days, limitSec, revFrom = days }) {
    const D = Math.max(0, Math.floor(days));
    const H = D + 120; // 新規が入りきらないときに、何日かかるかを見るため、試験日のあとも少し数える
    const buckets = Array.from({ length: H + 1 }, () => []);
    const daily = Array.from({ length: D }, () => ({ rev: 0, neu: 0 }));
    const push = (c, day) => { const d = Math.max(0, Math.round(day)); if (d < D) buckets[d].push(c); };
    for (const c of cards) if (!(c.S >= D - c.last)) push({ ...c }, c.due); // 試験日まで覚えていられるカードは、もう数えない
    const items = news.filter((x) => x.left > 0).map((x) => ({ ...x, end: null }));
    let carry = [], newEnd = items.length ? null : 0, leftRev = 0;
    const study = (c, d) => { daily[d].rev += c.sec; c.last = d; c.S = c.grow(c.S); if (!(c.S >= D - d)) push(c, d + Math.max(1, c.S)); };
    for (let d = 0; d < H; d++) {
      const queue = carry.concat(d < D ? buckets[d] : []);
      carry = [];
      const act = items.filter((x) => x.left > 0 && x.from <= d);
      const want = act.map((x) => Math.min(x.left, Math.ceil(x.left / Math.max(1, x.to - d + 1))));
      const wantSec = act.reduce((a, x, i) => a + want[i] * x.sec, 0);
      let used = 0;
      const rest = [];
      if (d < D) {
        const revCap = limitSec - newReserve(wantSec, limitSec);
        for (const c of queue) {
          if (used + c.sec <= revCap || (!used && revCap > 0)) { used += c.sec; study(c, d); } else rest.push(c);
        }
      } else leftRev += queue.length;
      if (act.length) {
        let budget = Math.max(0, limitSec - used);
        const ratio = wantSec <= budget ? 1 : wantSec ? budget / wantSec : 0;
        act.forEach((x, i) => {
          let n = Math.min(x.left, Math.floor(want[i] * ratio));
          if (!n && want[i] && x.sec <= budget) n = 1;
          if (n * x.sec > budget) n = Math.floor(budget / x.sec);
          x.left -= n; budget -= n * x.sec; used += n * x.sec;
          if (d < D) daily[d].neu += n * x.sec;
          for (let j = 0; j < n; j++) push({ S: x.S0, grow: x.grow, sec: x.revSec || x.sec, last: d }, d + Math.max(1, x.S0));
          if (x.left <= 0 && x.end == null) x.end = d + 1;
        });
      }
      for (const c of rest) { if (used + c.sec <= limitSec) { used += c.sec; study(c, d); } else carry.push(c); }
      if (newEnd == null && items.every((x) => x.left <= 0)) newEnd = d + (act.length ? 1 : 0);
      if (d >= D && newEnd != null) break;
    }
    leftRev += carry.length;
    // 復習だけの期間は、ならして見せる（毎日、前に出して同じくらいの量にするので）
    const from = Math.max(0, Math.min(D, revFrom));
    if (from < D) {
      const sum = daily.slice(from).reduce((a, x) => a + x.rev, 0);
      const avg = Math.min(limitSec, sum / (D - from));
      for (let d = from; d < D; d++) daily[d].rev = avg;
    }
    // おくれ: 教材ごとに、予定の終わり（to の次の日）より何日あとに入れ終わるか。入りきらない教材は、見た日の終わりまで
    const delay = items.reduce((a, x) => Math.max(a, (x.end ?? H) - (x.to + 1)), 0);
    return { daily, newEnd, delay, leftRev };
  }

  return {
    FACTOR, DECAY, TARGET_R, FAST_RATIO, FAST_NEED, DECK_MAX_SEC, MIN_SAMPLES, DEFAULT_SEC, BASE_FORGET, NEW_SHARE,
    recall, median, secPerCard, interleave, paceReviews, isFast, constGrow, ladderGrow, reviewsNeeded, forgetRate, cardLoad, priority, complete, fillNews, newReserve, allot, forecast,
  };
});
