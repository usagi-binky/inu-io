'use strict';
/* 復習スケジュール（srs.js / FSRS）の単体テスト。実行: node --test tests/ */
process.env.TZ = 'Asia/Tokyo';
const test = require('node:test');
const assert = require('node:assert/strict');
const SRS = require('../srs.js');

const { Rating, State } = SRS;
const MIN = 60e3, DAY = 864e5;
const T0 = new Date('2026-12-01T09:00:00+09:00');
const at = (ms) => new Date(T0.getTime() + ms);
const minutesUntil = (r, now) => Math.round((r.dueAt - now) / MIN);

test.before(() => SRS.whenReady);

// 問題の記録（app.js の q）に評価を反映する。app.js の judge() と同じく、q.fsrs と q.due を書き換える
function apply(q, rating, now) {
  const r = SRS.review(q, rating, now);
  return { q: { ...q, fsrs: r.fsrs, due: r.due }, r };
}

test('定数: 目標の想起確率は 0.9、短期ステップは 1分 → 10分', () => {
  assert.equal(SRS.REQUEST_RETENTION, 0.9);
  assert.deepEqual(SRS.LEARNING_STEPS, ['1m', '10m']);
  assert.deepEqual(SRS.RELEARNING_STEPS, ['1m', '10m']);
});

test('変換ルール: 自信 × 正解か → FSRS の4段階', () => {
  // 不正解は、自信に関係なく Again
  for (const confidence of ['g', 'y', 'r']) assert.equal(SRS.toRating({ correct: false, confidence }), Rating.Again);
  assert.equal(SRS.toRating({ correct: true, confidence: 'r' }), Rating.Hard); // 分からないで正解（まぐれの疑い）
  assert.equal(SRS.toRating({ correct: true, confidence: 'y' }), Rating.Hard); // 曖昧で正解
  assert.equal(SRS.toRating({ correct: true, confidence: 'g' }), Rating.Good); // 分かるで正解
  // Easy は、回答時間を測っていて素早いときだけ
  assert.equal(SRS.toRating({ correct: true, confidence: 'g', fast: true }), Rating.Easy);
  assert.equal(SRS.toRating({ correct: true, confidence: 'g', fast: false }), Rating.Good);
  assert.equal(SRS.toRating({ correct: true, confidence: 'g', fast: null }), Rating.Good); // 計測なし
  assert.equal(SRS.toRating({ correct: true, confidence: 'y', fast: true }), Rating.Hard); // 素早くても曖昧は Hard
  assert.equal(SRS.toRating({ correct: false, confidence: 'g', fast: true }), Rating.Again);
});

test('変換ルール: 一問一答をテスト以外で判定したとき（未理解／理解／自動化）', () => {
  assert.equal(SRS.ratingForJudge('weak'), Rating.Again);
  assert.equal(SRS.ratingForJudge('ok'), Rating.Hard);
  assert.equal(SRS.ratingForJudge('ok', true), Rating.Hard);
  assert.equal(SRS.ratingForJudge('auto'), Rating.Good);
  assert.equal(SRS.ratingForJudge('auto', null), Rating.Good);
  assert.equal(SRS.ratingForJudge('auto', false), Rating.Good);
  assert.equal(SRS.ratingForJudge('auto', true), Rating.Easy);
});

test('初見で間違える → 1分後 → 10分後 → 1日以降', () => {
  let q = {};
  let { q: q1, r } = apply(q, Rating.Again, T0);
  assert.equal(r.state, State.Learning);
  assert.equal(minutesUntil(r, T0), 1);
  assert.ok(SRS.inSteps(q1));

  const t1 = at(1 * MIN);
  ({ q: q1, r } = apply(q1, Rating.Good, t1));
  assert.equal(r.state, State.Learning);
  assert.equal(minutesUntil(r, t1), 10);

  const t2 = at(11 * MIN);
  ({ q: q1, r } = apply(q1, Rating.Good, t2));
  assert.equal(r.state, State.Review);
  assert.ok(r.days >= 1, `1日以降になる（${r.days}日）`);
  assert.ok(!SRS.inSteps(q1));
});

test('初見で正解（Good）→ 10分後 → 1日以降。Easy はすぐに日単位', () => {
  let { q, r } = apply({}, Rating.Good, T0);
  assert.equal(r.state, State.Learning);
  assert.equal(minutesUntil(r, T0), 10);
  ({ q, r } = apply(q, Rating.Good, at(10 * MIN)));
  assert.equal(r.state, State.Review);
  assert.ok(r.days >= 1);

  const easy = SRS.review({}, Rating.Easy, T0);
  assert.equal(easy.state, State.Review);
  assert.ok(easy.days > r.days, 'Easy は Good より先になる');
});

test('Good を続けると間隔が伸びる', () => {
  let { q, r } = apply({}, Rating.Good, T0);
  ({ q, r } = apply(q, Rating.Good, r.dueAt)); // 10分後
  const gaps = [];
  for (let i = 0; i < 5; i++) {
    const now = r.dueAt; // 復習日ちょうどに解く
    ({ q, r } = apply(q, Rating.Good, now));
    gaps.push(r.days);
  }
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1], `間隔が伸びる: ${gaps.join(' → ')}`);
});

test('間隔が伸びたカードを間違えると、短い間隔（1分後）に戻り、lapses が増える', () => {
  let { q, r } = apply({}, Rating.Good, T0);
  ({ q, r } = apply(q, Rating.Good, r.dueAt));
  for (let i = 0; i < 3; i++) ({ q, r } = apply(q, Rating.Good, r.dueAt));
  assert.ok(r.days > 5);
  const before = q.fsrs;
  const now = r.dueAt;
  ({ q, r } = apply(q, Rating.Again, now));
  assert.equal(r.state, State.Relearning);
  assert.equal(minutesUntil(r, now), 1);
  assert.equal(q.fsrs.lapses, before.lapses + 1);
  assert.ok(q.fsrs.stability < before.stability, '安定度が下がる');
  // 10分後 → 1日以降に戻る
  const t1 = r.dueAt;
  ({ q, r } = apply(q, Rating.Good, t1));
  assert.equal(minutesUntil(r, t1), 10);
  assert.equal(r.state, State.Relearning);
  ({ q, r } = apply(q, Rating.Good, r.dueAt));
  assert.equal(r.state, State.Review);
  assert.ok(r.days >= 1);
});

test('Hard は Good より短く、Again より長い（復習中のカード）', () => {
  let { q, r } = apply({}, Rating.Good, T0);
  ({ q, r } = apply(q, Rating.Good, r.dueAt));
  ({ q, r } = apply(q, Rating.Good, r.dueAt));
  const now = r.dueAt;
  const again = SRS.preview(q, Rating.Again, now);
  const hard = SRS.preview(q, Rating.Hard, now);
  const good = SRS.preview(q, Rating.Good, now);
  const easy = SRS.preview(q, Rating.Easy, now);
  assert.ok(again.dueAt < hard.dueAt && hard.dueAt < good.dueAt && good.dueAt < easy.dueAt);
  // preview は保存しない（同じ評価の review と同じ結果になる）
  assert.deepEqual(SRS.review(q, Rating.Good, now).fsrs.due, good.fsrs.due);
});

test('保存の形: JSON にして戻しても続きから計算できる', () => {
  const { q } = apply({}, Rating.Good, T0);
  const saved = JSON.parse(JSON.stringify(q));
  for (const k of ['due', 'stability', 'difficulty', 'state', 'reps', 'lapses', 'last_review', 'scheduled_days', 'learning_steps']) assert.ok(k in saved.fsrs, k);
  assert.equal(typeof saved.fsrs.due, 'string');
  assert.equal(saved.fsrs.reps, 1);
  const r = SRS.review(saved, Rating.Good, at(10 * MIN));
  assert.equal(r.fsrs.reps, 2);
  assert.equal(r.state, State.Review);
});

test('出題の判定: 短期ステップ中は時刻が来てから、それ以外は復習日（日付）で', () => {
  const { q } = apply({}, Rating.Again, T0); // 1分後
  assert.equal(SRS.isDue(q, T0), false);
  assert.equal(SRS.isDue(q, at(59e3)), false);
  assert.equal(SRS.isDue(q, at(1 * MIN)), true);

  // 復習中のカードは、復習日の朝から出す（時刻は見ない）
  const review = { status: 'ok', due: '2026-12-05', fsrs: { ...q.fsrs, state: State.Review, due: '2026-12-05T20:00:00+09:00' } };
  assert.equal(SRS.isDue(review, new Date('2026-12-04T23:00:00+09:00')), false);
  assert.equal(SRS.isDue(review, new Date('2026-12-05T07:00:00+09:00')), true);
  assert.equal(SRS.isDue({ status: 'new', due: null }, T0), false);
});

/* ---------- 旧データからの移行 ---------- */
test('移行: 旧形式（理解・3日後）のカードは、その間隔を安定度として引き継ぐ', () => {
  const legacy = { status: 'ok', streak: 1, due: '2026-12-04', last: '2026-12-01', n: 1, memo: 'メモ' };
  const card = SRS.migrateLegacy(legacy, T0);
  assert.equal(card.state, State.Review);
  assert.equal(card.scheduledDays, 3);
  assert.equal(card.stability, 3);
  assert.equal(card.difficulty, 5);
  assert.equal(card.reps, 1);
  // 旧データのままでも、出題の判定は日付で動く
  assert.equal(SRS.isDue(legacy, new Date('2026-12-03T12:00:00+09:00')), false);
  assert.equal(SRS.isDue(legacy, new Date('2026-12-04T08:00:00+09:00')), true);
  // 初めて FSRS で評価すると、新しい形が足される（元の記録は消さない）
  const now = new Date('2026-12-04T10:00:00+09:00');
  const r = SRS.review(legacy, Rating.Good, now);
  assert.ok(r.days > 3, `Good で 3日より伸びる（${r.days}日）`);
  assert.equal(r.state, State.Review);
  assert.equal(legacy.memo, 'メモ');
  assert.equal(legacy.fsrs, undefined, '入力の q は書き換えない');
});

test('移行: 旧形式の未理解カードを間違えると、1分後に戻る', () => {
  const legacy = { status: 'weak', streak: 0, due: '2026-12-02', last: '2026-12-01', n: 2 };
  const now = new Date('2026-12-02T09:00:00+09:00');
  const r = SRS.review(legacy, Rating.Again, now);
  assert.equal(r.state, State.Relearning);
  assert.equal(minutesUntil(r, now), 1);
  assert.equal(r.fsrs.reps, 3);
});

test('移行: 一問一答の卒業カード（復習日なし）は 30日の間隔として扱う', () => {
  const card = SRS.migrateLegacy({ status: 'auto', streak: 3, due: null, last: '2026-11-01', n: 5 }, T0);
  assert.equal(card.state, State.Review);
  assert.equal(card.scheduledDays, 30);
  assert.equal(card.difficulty, 3);
});

test('移行: 未着手・一度も解いていない記録は、新しいカードから', () => {
  for (const q of [{}, { status: 'new', streak: 0, due: null, last: null, n: 0 }, { status: 'ok', last: null, n: 0 }]) {
    const card = SRS.migrateLegacy(q, T0);
    assert.equal(card.state, State.New);
  }
});

test('移行: 壊れた q.fsrs は無視して、旧形式から作り直す', () => {
  const q = { status: 'ok', due: '2026-12-08', last: '2026-12-01', n: 2, fsrs: { due: 'こわれた', stability: 'x' } };
  assert.equal(SRS.fromStored(q.fsrs, T0), null);
  const r = SRS.review(q, Rating.Good, new Date('2026-12-08T09:00:00+09:00'));
  assert.equal(r.state, State.Review);
  assert.ok(r.days > 7);
});

test('Hard を続けると短期ステップから出ない（セッションで戻す回数に上限がある理由）', () => {
  let { q, r } = apply({}, Rating.Hard, T0);
  for (let i = 0; i < 4; i++) ({ q, r } = apply(q, Rating.Hard, r.dueAt));
  assert.ok(SRS.inSteps(q));
  assert.ok(SRS.SESSION_RETURN_MAX >= 1);
});
