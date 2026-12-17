'use strict';
/* 1日の量の計算（load.js）の単体テスト。実行: node --test */
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../load.js');

test('① 忘れ方: R(S) = 0.9、日がたつほど下がる', () => {
  assert.ok(Math.abs(L.recall(10, 10) - 0.9) < 1e-9);
  assert.ok(Math.abs(L.recall(3, 3) - 0.9) < 1e-9);
  assert.equal(L.recall(0, 5), 1);
  assert.ok(L.recall(20, 10) < 0.9);
  assert.ok(L.recall(5, 10) > 0.9);
});

test('⓪ 完成: S ≥ L かつ 2回続けて速く正解', () => {
  assert.equal(L.complete({ S: 30, L: 20, fc: 2 }), true);
  assert.equal(L.complete({ S: 30, L: 20, fc: 1 }), false);
  assert.equal(L.complete({ S: 10, L: 20, fc: 2 }), false);
});

test('② 回数: 伸びが一定なら ⌈log(L/S)/log g⌉、自動化の分 a より少なくならない', () => {
  for (const [S, Lx, g] of [[2, 30, 2.5], [1, 40, 3], [5, 6, 2], [3.3, 90, 2.2]]) {
    assert.equal(L.reviewsNeeded(S, Lx, L.constGrow(g)), Math.ceil(Math.log(Lx / S) / Math.log(g)));
  }
  assert.equal(L.reviewsNeeded(40, 30, L.constGrow(2)), 0); // もう届いている
  assert.equal(L.reviewsNeeded(40, 30, L.constGrow(2), 2), 2); // 自動化まであと2回
  assert.equal(L.reviewsNeeded(2, 30, L.constGrow(2.5), 1), 3);
});

test('② 固定の間隔（翌日→3→7→30日）は、30日で頭打ちになっても数えられる', () => {
  assert.equal(L.reviewsNeeded(1, 20, L.ladderGrow), 3); // 1→3→7→30
  assert.equal(L.reviewsNeeded(30, 100, L.ladderGrow), 3); // 30日ごとに3回
  assert.equal(L.reviewsNeeded(30, 25, L.ladderGrow), 0);
});

test('③ K = k/0.9 + f、新しいカードは はじめの1回を足す。試験日のあとは0', () => {
  const g = L.constGrow(2.5);
  const a = L.cardLoad({ S: 2, L: 30, grow: g, p: 0.1 });
  assert.equal(a.k, 3);
  assert.ok(Math.abs(a.K - 3 / 0.9) < 1e-9);
  const hard = L.cardLoad({ S: 2, L: 30, grow: g, p: 0.4 });
  assert.ok(Math.abs(hard.K - (3 / 0.9 + 3 * 0.3)) < 1e-9);
  const neu = L.cardLoad({ isNew: true, S: 2, L: 30, grow: g });
  assert.ok(Math.abs(neu.K - (1 + 3 / 0.9)) < 1e-9);
  assert.deepEqual(L.cardLoad({ S: 2, L: 0, grow: g }), { k: 0, K: 0 });
});

test('まちがえる割合: 記録がなければ 0.1、忘れた回数が多いほど上がる', () => {
  assert.ok(Math.abs(L.forgetRate(0, 0) - 0.1) < 1e-9);
  assert.ok(L.forgetRate(10, 0) < 0.1);
  assert.ok(L.forgetRate(6, 4) > 0.4);
});

test('⑤ 優先度 P = K / 残りの日数', () => {
  assert.equal(L.priority(4, 8), 0.5);
  assert.equal(L.priority(3, 0), 3);
});

test('1枚の時間: 中央値。一問一答は1分をこえた記録を数えない。少ないときは目安', () => {
  assert.deepEqual(L.secPerCard([8, 9, 100, 10, 7], true), { sec: 8.5, n: 4, measured: true });
  assert.deepEqual(L.secPerCard([200, 300, 250], false), { sec: 250, n: 3, measured: true });
  assert.deepEqual(L.secPerCard([9, 12], true), { sec: L.DEFAULT_SEC.deck, n: 2, measured: false });
  assert.equal(L.secPerCard([], false).sec, L.DEFAULT_SEC.question);
  assert.equal(L.isFast(60, 100), true);
  assert.equal(L.isFast(71, 100), false);
  assert.equal(L.isFast(60, null), null);
});

test('今日の分: 新規の分を取っておいて、期限の来た復習を優先度の順に、残りで新規', () => {
  const r = L.allot({
    reviews: [{ key: 'a', sec: 10, P: 0.2 }, { key: 'b', sec: 10, P: 0.9 }, { key: 'c', sec: 10, P: 0.5 }, { key: 'p', sec: 10, P: 1, pulled: true }],
    news: [{ key: 'x', sec: 10, want: 3 }],
    limitSec: 25,
  });
  // 新規のために上限の半分（12.5秒）を取っておくので、復習は b だけ。新規が1枚入る
  assert.deepEqual(r.rev, ['b']);
  assert.deepEqual(r.carried, ['c', 'a']); // 入らない復習は明日以降へ（優先度の順）。前に出す分（p）は回さない
  assert.equal(r.neu.x, 1);
  assert.ok(r.used <= 25);
  // 新規が少ない日は、余った時間に入らなかった復習を足す
  const r0 = L.allot({ reviews: [{ key: 'a', sec: 10, P: 0.2 }, { key: 'b', sec: 10, P: 0.9 }], news: [{ key: 'x', sec: 10, want: 0 }], limitSec: 25 });
  assert.deepEqual(r0.rev, ['b', 'a']);
  const r2 = L.allot({ reviews: [{ key: 'a', sec: 10, P: 1 }], news: [{ key: 'x', sec: 10, want: 6 }, { key: 'y', sec: 20, want: 3 }], limitSec: 70 });
  assert.deepEqual(r2.rev, ['a']);
  assert.ok(r2.used <= 70);
  assert.ok(r2.neu.x > 0 && r2.neu.y > 0); // 入れたい数の比で配る
  const r3 = L.allot({ reviews: [], news: [{ key: 'x', sec: 10, want: 3 }], limitSec: 600 });
  assert.equal(r3.neu.x, 3);
  // 1問で上限をこえる問題（物理の大問など）も、何もないなら1問は出す
  assert.deepEqual(L.allot({ reviews: [{ key: 'big', sec: 300, P: 1 }], limitSec: 200 }).rev, ['big']);
});

test('見通し: 上限をこえない。新規が予定どおり終わるなら足りない日数は0', () => {
  const grow = L.constGrow(2.5);
  const news = [{ left: 100, from: 0, to: 22, sec: 10, S0: 2, grow }];
  const f = L.forecast({ news, days: 32, limitSec: 60 * 60, revFrom: 23 });
  assert.equal(f.daily.length, 32);
  for (const d of f.daily) assert.ok(d.rev + d.neu <= 3600 + 1e-6);
  assert.equal(f.delay, 0);
  assert.ok(f.newEnd <= 23);
  assert.equal(f.leftRev, 0);
  // 復習だけの期間は、ならして同じ量
  const tail = f.daily.slice(23).map((d) => Math.round(d.rev));
  assert.ok(tail.every((x) => x === tail[0]));
  assert.ok(f.daily.slice(23).every((d) => d.neu === 0));
});

test('見通し: 上限が小さいと新規が予定に入りきらず、足りない日数が出る', () => {
  const grow = L.constGrow(2.5);
  const news = [{ left: 600, from: 0, to: 22, sec: 10, S0: 2, grow }];
  const small = L.forecast({ news, days: 32, limitSec: 5 * 60, revFrom: 23 });
  assert.ok(small.delay > 0);
  // 新規は入っても、復習が試験日までに回りきらないときも「足りない」に数える
  const mid = L.forecast({ news, days: 32, limitSec: 10 * 60, revFrom: 23 });
  assert.equal(mid.delay, 0);
  assert.ok(mid.leftRev > 0);
  const big = L.forecast({ news, days: 32, limitSec: 90 * 60, revFrom: 23 });
  assert.equal(big.delay, 0);
  // 割合を減らす（復習だけの期間を短くする）と、新規の期間がのびて足りない日数が減る
  const later = L.forecast({ news: [{ ...news[0], to: 25 }], days: 32, limitSec: 5 * 60, revFrom: 26 });
  assert.ok(later.delay < small.delay);
});

test('溜まった復習がドッと来ても、新規は0にならない（12-18 公開版の不具合）', () => {
  const reviews = Array.from({ length: 360 }, (_, i) => ({ key: `r${i}`, sec: 10, P: 1 - i / 1000 }));
  const news = [{ key: 'x', sec: 10, want: 12 }, { key: 'y', sec: 10, want: 12 }];
  const r = L.allot({ reviews, news, limitSec: 3600 });
  assert.equal(r.neu.x, 12);
  assert.equal(r.neu.y, 12);
  assert.equal(r.rev.length, 360 - 24); // 新規の分だけ、復習は明日へ
  assert.equal(r.carried.length, 24);
  assert.ok(r.used <= 3600);
  // 入れたい新規が上限より多くても、新規は上限の半分まで。復習も止まらない
  const big = L.allot({ reviews, news: [{ key: 'x', sec: 10, want: 1000 }], limitSec: 3600 });
  assert.equal(big.neu.x, 180);
  assert.equal(big.rev.length, 180);
  // 見通しでも、溜まった復習は数日にならして片付き、新規は毎日入る
  const grow = L.constGrow(2.5);
  const cards = Array.from({ length: 400 }, () => ({ due: -3, last: -5, S: 2, grow, sec: 10 }));
  const f = L.forecast({ cards, news: [{ left: 200, from: 0, to: 19, sec: 10, S0: 2, grow }], days: 30, limitSec: 3600, revFrom: 20 });
  assert.ok(f.daily.slice(0, 20).every((d) => d.neu > 0));
  assert.equal(f.delay, 0);
  assert.equal(f.leftRev, 0);
});

test('見通し: 予定の終わりが試験日の近くの教材（実戦など）は、それだけで「足りない」にしない', () => {
  const grow = L.constGrow(2.5);
  const f = L.forecast({ news: [{ left: 20, from: 0, to: 27, sec: 10, S0: 2, grow }], days: 30, limitSec: 4 * 3600, revFrom: 20 });
  assert.equal(f.delay, 0);
  const late = L.forecast({ news: [{ left: 300, from: 0, to: 9, sec: 60, S0: 2, grow }], days: 30, limitSec: 600, revFrom: 10 });
  assert.ok(late.delay > 0);
});

test('見通し: 試験日まで覚えていられるカードは数えない。期限が来たカードは復習に入る', () => {
  const grow = L.constGrow(2.5);
  const keep = L.forecast({ cards: [{ due: 40, last: -10, S: 50, grow, sec: 10 }], days: 30, limitSec: 600 });
  assert.equal(keep.daily.reduce((a, d) => a + d.rev, 0), 0);
  const due = L.forecast({ cards: [{ due: 0, last: -3, S: 3, grow, sec: 10 }], days: 30, limitSec: 600 });
  assert.equal(due.daily[0].rev, 10);
});

test('1つの教材の溜まった復習が、ほかの教材の復習を押し出さない（教材を順番に取る）', () => {
  const reviews = [];
  for (let n = 1; n <= 152; n++) reviews.push({ key: `0:${n}`, sec: 20, P: 0.5 });
  for (let n = 1; n <= 21; n++) reviews.push({ key: `1:${n}`, sec: 20, P: 0.4 });
  for (let n = 1; n <= 54; n++) reviews.push({ key: `2:${n}`, sec: 20, P: 0.3 });
  const a = L.allot({ reviews, news: [{ key: 9, sec: 20, want: 20 }], limitSec: 3600 });
  const cnt = (g) => a.rev.filter((k) => k.startsWith(`${g}:`)).length;
  assert.equal(cnt(1), 21);
  assert.ok(cnt(2) >= 40 && cnt(0) >= 40 && cnt(0) < 152);
  assert.equal(a.neu[9], 20);
  assert.ok(a.used <= 3600);
});

test('逆算: 要る回数の合計を残りの日数でならし、復習日のカードから出す', () => {
  // 古典: 152枚が全部今日、合計 500回が残り30日 → 1日17枚。残り135枚は次の日から
  assert.deepEqual(L.paceReviews({ W: 500, days: 30, due: 152 }), { n: 17, fromDue: 17, fromPull: 0, carried: 135 });
  // 復習日のカードが少ない日は、前に出してよいカードで埋める
  assert.deepEqual(L.paceReviews({ W: 300, days: 10, due: 5, pull: 100 }), { n: 30, fromDue: 5, fromPull: 25, carried: 0 });
  // 試験日の当日・あと（残り0日）は、復習日のカードをそのまま
  assert.equal(L.paceReviews({ W: 10, days: 0, due: 4 }).n, 4);
});
