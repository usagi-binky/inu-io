'use strict';

/* ============================================================
   Orbit の復習スケジュール（FSRS）。一問一答の教材だけで使う
   （演習・本番モードなど、ほかの教材はこれまでの固定の間隔のまま。app.js の schedule()）。
   「次にいつそのカードを出すか」だけを受け持つ。画面・文言には関わらない。
   ライブラリは vendor/ts-fsrs/ts-fsrs.umd.js（ts-fsrs 6.0.1、MIT）を使う。

   - モデルは FSRS-6。FSRS-7（ts-fsrs 6 の既定）は間隔が日の途中の端数になり、
     また履歴のないカードに推定の状態を作ることが公式に非推奨のため、日付で復習日を決める
     このアプリと、旧データからの移行に合う FSRS-6 を明示して使う。
   - 同じ日のうちの短い間隔は、ライブラリの learningSteps / relearningSteps（enableShortTerm）を1段（1分）だけ使う。
     Orbit のテストは10〜20問を1画面ずつ解くので、短期ステップ中のカードは時刻を待たずに「次の画面」に戻す（app.js の srsHold）。
     1段なので、初めてのカードを「分かる」で正解（Good）したら、その日はもう出さずに日単位の間隔になる。
     間違えたカード（Again）と、初めてのカードを「曖昧」「分からない」で正解（Hard）したものだけが、次の画面にもう一度出る。
     1日以降は FSRS の計算に任せる。

   保存の形（問題ごと）: q.fsrs = {
     v, due, stability, difficulty, state, reps, lapses, last_review,
     scheduled_days, learning_steps, schedule_status, card_id }
   （due・last_review は ISO 8601 の文字列。state は 0=New 1=Learning 2=Review 3=Relearning）
   q.due（'YYYY-MM-DD'）は、これまでどおり「復習日」として残し、画面と古いコードはそれを読む。
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./vendor/ts-fsrs/ts-fsrs.umd.js'));
  else root.OrbitSRS = factory(root.FSRS);
})(typeof self !== 'undefined' ? self : this, function (FSRS) {
  /* ---------- 変えやすい定数 ---------- */
  const REQUEST_RETENTION = 0.9; // 目標の想起確率。上げると復習が増え、下げると間隔が伸びる
  const LEARNING_STEPS = ['1m']; // 初めてのカード: Again・Hard なら次の画面にもう一度。Good なら1日以降は FSRS
  const RELEARNING_STEPS = ['1m']; // 間違えたカード: 次の画面にもう一度 → 合っていたら1日以降は FSRS
  const MAXIMUM_INTERVAL = 36500; // 間隔の上限（日）
  const ENABLE_FUZZ = false; // 間隔のゆらぎ。オフにして、見えている間隔と実際の復習日をそろえる
  const SESSION_RETURN_MAX = 3; // 1回のテスト・演習の中で、短期ステップのカードを戻す回数の上限（「曖昧で正解（Hard）」を続けたときに終わらなくならないように）

  const { Rating, State } = FSRS;
  const DAY = 864e5;
  const STORE_V = 1;

  let scheduler = null;
  const whenReady = FSRS.DefaultScheduler({
    version: 'FSRS-6',
    desiredRetention: REQUEST_RETENTION,
    enableShortTerm: true,
    learningSteps: LEARNING_STEPS,
    relearningSteps: RELEARNING_STEPS,
    enableFuzz: ENABLE_FUZZ,
    maximumInterval: MAXIMUM_INTERVAL,
  }).then((s) => { scheduler = s; return s; });
  const isReady = () => !!scheduler;

  /* ---------- 日付 ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // 'YYYY-MM-DD' を、その日のローカル正午の時刻にする（時差・夏時間で日付がずれないように）
  const noonOf = (s) => new Date(`${s}T12:00:00`);
  const validDate = (d) => d instanceof Date && !Number.isNaN(d.getTime());
  // 今日から見て何日後か（日付の差。時刻は見ない）
  const daysFrom = (now, due) => Math.round((noonOf(ymd(due)) - noonOf(ymd(now))) / DAY);

  /* ---------- 評価の変換 ----------
     答える前の自信（confidence: 'g'=分かる / 'y'=曖昧 / 'r'=分からない）と、実際に正解できたか（correct）を、
     FSRS の4段階にする。fast は回答時間を測っていて、目安時間以内だったときだけ true（測っていなければ null）。
     - 不正解 → Again
     - 「分からない」で正解（まぐれの疑い）→ Hard
     - 「曖昧」で正解 → Hard
     - 「分かる」で正解 → Good（時間を測っていて素早ければ Easy。測っていなければ Easy は使わない） */
  function toRating({ correct, confidence, fast = null }) {
    if (!correct) return Rating.Again;
    if (confidence === 'g') return fast === true ? Rating.Easy : Rating.Good;
    return Rating.Hard; // 'y'（曖昧）・'r'（分からない＝まぐれの疑い）・自信の記録なし
  }
  /* 一問一答のカードを、テスト以外（問題の詳細で判定を選ぶ・演習画面で1枚ずつ解く）で判定したときの読みかえ。
     答える前の自信の入力がないので、判定の意味から上と同じ物差しに乗せる（README「判定の目安」）。
     - 未理解（解けなかった）→ 不正解 → Again
     - 理解（解けたが、少し迷った・時間がかかった）→「曖昧」で正解 → Hard
     - 自動化（見た瞬間に解けた）→「分かる」で正解 → Good（測っていて目安時間以内なら Easy） */
  function ratingForJudge(status, fast = null) {
    if (status === 'weak') return toRating({ correct: false });
    if (status === 'ok') return toRating({ correct: true, confidence: 'y' });
    return toRating({ correct: true, confidence: 'g', fast });
  }

  /* ---------- 保存・復元 ---------- */
  function toStored(card) {
    return {
      v: STORE_V,
      due: new Date(card.dueAt).toISOString(),
      stability: card.stability,
      difficulty: card.difficulty,
      state: card.state,
      reps: card.reps,
      lapses: card.lapses,
      last_review: card.lastReviewAt ? new Date(card.lastReviewAt).toISOString() : null,
      scheduled_days: card.scheduledDays,
      learning_steps: card.learningStep,
      schedule_status: card.scheduleStatus,
      card_id: card.cardId,
    };
  }
  const STATUS_OF = { [State.New]: 'new', [State.Learning]: 'learning', [State.Review]: 'review', [State.Relearning]: 'relearning' };
  // 保存した q.fsrs を、ライブラリのカードに戻す。壊れていたら null（そのときは旧形式として移行し直す）
  function fromStored(f, now) {
    if (!f || typeof f !== 'object') return null;
    const due = new Date(f.due);
    const last = f.last_review ? new Date(f.last_review) : null;
    const nums = [f.stability, f.difficulty, f.reps, f.lapses];
    if (!validDate(due) || (last && !validDate(last)) || !(f.state in STATUS_OF) || nums.some((x) => typeof x !== 'number' || !Number.isFinite(x))) return null;
    return {
      ...scheduler.newCard({ now }),
      dueAt: due,
      lastReviewAt: last,
      stability: f.stability,
      difficulty: f.difficulty,
      state: f.state,
      reps: f.reps,
      lapses: f.lapses,
      scheduledDays: Number(f.scheduled_days) || 0,
      learningStep: Number(f.learning_steps) || 0,
      scheduleStatus: f.schedule_status || STATUS_OF[f.state],
      ...(f.card_id ? { cardId: f.card_id } : {}),
    };
  }

  /* ---------- 旧データからの移行 ----------
     これまでの保存データ（q.status / q.due / q.last / q.n、間隔は「翌日・3日・7日・30日」の固定）には
     FSRS の状態がない。初めて FSRS で評価する（または次の間隔を表示する）ときに、ここで状態を作る。
     元の q.status・q.due・q.last は書き換えない（評価したときに q.fsrs を足し、q.due を新しい復習日にする）。
     - まだ一度も判定していない（未着手・演習0回・最終演習なし）→ 新しいカード（New）として始める
     - 判定したことがある → 復習中（Review）のカードとして作る
       - 前回の復習 = q.last（その日の正午）
       - 予定の間隔 = q.last から q.due までの日数。復習日がない卒業カード（一問一答の自動化）は、これまでの 30日
       - 記憶の安定度（stability）= 予定の間隔。目標の想起確率 0.9 では、FSRS の間隔は安定度とほぼ同じになるため、
         これまでの間隔がそのまま「その間隔で9割思い出せる」状態として引き継がれる
       - 難しさ（difficulty, 1〜10）= 判定から決める（未理解 7 / 理解 5 / 自動化 3）
       - 復習回数 = 演習回数（q.n）。間違えた回数は記録がないので 0
     こうして作った状態で今回の評価を計算するので、復習日の前後に解いても、遅れ・早さが FSRS に反映される。 */
  const LEGACY_DIFFICULTY = { weak: 7, ok: 5, auto: 3 };
  const LEGACY_AUTO_DAYS = 30;
  function migrateLegacy(q, now) {
    const card = scheduler.newCard({ now });
    if (!q || !q.last || q.status === 'new' || !q.n) return card;
    const last = noonOf(q.last);
    if (!validDate(last)) return card;
    let due = q.due ? noonOf(q.due) : null;
    if (!validDate(due)) due = new Date(last.getTime() + (q.status === 'auto' ? LEGACY_AUTO_DAYS : 1) * DAY);
    const days = Math.max(1, Math.round((due - last) / DAY));
    return {
      ...card,
      state: State.Review,
      scheduleStatus: 'review',
      dueAt: due,
      lastReviewAt: last,
      stability: days,
      difficulty: LEGACY_DIFFICULTY[q.status] || 5,
      reps: Math.max(1, q.n || 1),
      lapses: 0,
      scheduledDays: days,
      learningStep: 0,
    };
  }
  // 問題の記録から、ライブラリのカードを作る（新しい形があればそれを、なければ旧形式から移行する）
  const cardOf = (q, now) => fromStored(q && q.fsrs, now) || migrateLegacy(q, now);

  /* ---------- 評価・下見 ---------- */
  function result(card, now) {
    return { fsrs: toStored(card), due: ymd(card.dueAt), days: daysFrom(now, card.dueAt), dueAt: new Date(card.dueAt), state: card.state };
  }
  // 評価して、新しい状態を返す（保存は呼ぶ側）。{ fsrs, due:'YYYY-MM-DD', days, dueAt, state }
  function review(q, rating, now = new Date()) {
    const { card } = scheduler.review({ card: cardOf(q, now), grade: rating, now });
    return result(card, now);
  }
  // 評価したらどうなるかだけを見る（保存しない）
  function preview(q, rating, now = new Date()) {
    for (const p of scheduler.preview({ card: cardOf(q, now), now })) if (p.grade === rating) return result(p.card, now);
    return null;
  }

  /* ---------- 出題の判定 ---------- */
  // 短期ステップ中（その日のうちにもう一度出す段階）か
  const inSteps = (q) => !!(q && q.fsrs && (q.fsrs.state === State.Learning || q.fsrs.state === State.Relearning));
  // 今出してよいか。短期ステップ中は時刻まで見る。それ以外は日付（復習日が今日以前）で見る
  function isDue(q, now = new Date()) {
    if (!q || !q.due) return false;
    if (inSteps(q)) return new Date(q.fsrs.due).getTime() <= now.getTime();
    return q.due <= ymd(now);
  }
  // 並べるときの時刻（早いものから）
  const dueTime = (q) => (q && q.fsrs ? new Date(q.fsrs.due).getTime() : q && q.due ? noonOf(q.due).getTime() : Infinity);

  return {
    REQUEST_RETENTION, LEARNING_STEPS, RELEARNING_STEPS, MAXIMUM_INTERVAL, SESSION_RETURN_MAX,
    Rating, State, whenReady, isReady,
    toRating, ratingForJudge, review, preview, migrateLegacy, fromStored, toStored,
    inSteps, isDue, dueTime, ymd,
  };
});
