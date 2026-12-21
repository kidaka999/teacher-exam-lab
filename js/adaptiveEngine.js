// Central Adaptive Learning & Memory Level Engine.
// Pure, DOM-free module designed to work with any storage provider (LocalStorage now, Supabase later).

export const MEMORY_LEVEL_META = Object.freeze([
  Object.freeze({
    level: 0,
    key: "unassessed",
    labelTh: "ยังไม่เคยประเมิน",
    labelEn: "Unassessed",
    color: "#E2E5EB",
    description: "ยังไม่มีประวัติการตอบ ไม่นับเป็นรายการที่จำไม่ได้"
  }),
  Object.freeze({
    level: 1,
    key: "needs_practice",
    labelTh: "จำไม่ได้",
    labelEn: "Needs Practice",
    color: "#F5C6CB",
    description: "ตอบผิดหรือยังไม่รู้ ระบบจะเพิ่มโอกาสสุ่มเพื่อทบทวน"
  }),
  Object.freeze({
    level: 2,
    key: "learning",
    labelTh: "กำลังเรียนรู้",
    labelEn: "Learning",
    color: "#FFE0B2",
    description: "เริ่มตอบถูกได้ แต่ยังต้องทบทวนต่อเนื่องให้จำแม่น"
  }),
  Object.freeze({
    level: 3,
    key: "remembered",
    labelTh: "จำได้",
    labelEn: "Remembered",
    color: "#C9DDF8",
    description: "ตอบถูกติดต่อกันอย่างน้อย 3 ครั้งและผ่านช่วงเวลาทบทวน"
  }),
  Object.freeze({
    level: 4,
    key: "mastered",
    labelTh: "จำได้แม่น",
    labelEn: "Mastered",
    color: "#C8E6D5",
    description: "ตอบถูกติดต่อกันอย่างน้อย 5 ครั้งข้ามหลายช่วงเวลา"
  })
]);

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MINUTE_MS = 60 * 1000;

export const ADAPTIVE_CONFIG = Object.freeze({
  minWeight: 0.25,
  baseWeights: Object.freeze({
    0: 3.0,   // Unassessed
    1: 8.0,   // Needs Practice
    2: 4.5,   // Learning
    3: 1.5,   // Remembered
    4: 0.45   // Mastered
  }),
  wrongBoostPerCount: 1.4,
  maxWrongBoost: 7.0,
  streakDecayFactor: 0.22,
  overdueBaseBoost: 1.5,
  overdueDailyBoost: 0.5,
  maxOverdueBoost: 4.0,
  staleThresholdDays: 7,
  staleDailyBoost: 0.15,
  maxStaleBoost: 2.5,
  recentCooldownMs: 5 * MINUTE_MS,
  recentCooldownMultiplier: 0.55,
  recentRoundPenalty: 0.35,
  // Promotion rules (Spaced Repetition guards prevent rapid-fire farming to Level 3/4).
  minReviewSpacingMs: 6 * HOUR_MS,
  level3MinStreak: 3,
  level3MinSpacedReviews: 1,
  level4MinStreak: 5,
  level4MinSpacedReviews: 2,
  // Demotion level on wrong/unknown answer (never returns to Level 0).
  demoteToLevelOnWrong: 1,
  // Review intervals (ms) scheduled after each outcome.
  intervalsMs: Object.freeze({
    wrong: 10 * MINUTE_MS,
    streak1: 12 * HOUR_MS,
    streak2: 24 * HOUR_MS,
    streak3: 3 * DAY_MS,
    streak4: 7 * DAY_MS,
    streak5: 14 * DAY_MS,
    maxMastered: 30 * DAY_MS
  }),
  // Balanced target proportions when selecting a practice set.
  selectionRatios: Object.freeze({
    review: 0.45, // Level 1 or due/overdue items
    fresh: 0.35,  // Level 0 unassessed items
    known: 0.20   // Level 2-4 items not yet overdue
  })
});

function toTimestamp(value) {
  if (!value) return null;
  const ts = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(ts) ? ts : null;
}

export function createEmptyRecord({ userId = "profile-default", itemId, itemType } = {}) {
  return {
    userId,
    profileId: userId,
    itemId,
    itemType,
    totalAttempts: 0,
    correctCount: 0,
    wrongCount: 0,
    unknownCount: 0,
    correctStreak: 0,
    spacedReviews: 0,
    memoryLevel: 0,
    lastResult: null,
    lastAnsweredAt: null,
    nextReviewAt: null,
    lastReviewInterval: 0,
    updatedAt: null
  };
}

export function getRecordForItem(recordsMap, itemId, itemType, userId = "profile-default") {
  const existing = recordsMap && recordsMap[itemId];
  if (existing && typeof existing === "object") {
    return {
      ...createEmptyRecord({ userId, itemId, itemType }),
      ...existing,
      userId: existing.userId || userId,
      profileId: existing.profileId || existing.userId || userId,
      itemId: existing.itemId || itemId,
      itemType: existing.itemType || itemType
    };
  }
  return createEmptyRecord({ userId, itemId, itemType });
}

export function computeNextReviewIntervalMs(record, config = ADAPTIVE_CONFIG) {
  const intervals = config.intervalsMs;
  if (record.lastResult !== "correct" || record.memoryLevel <= 1) {
    return intervals.wrong;
  }
  if (record.correctStreak <= 1) return intervals.streak1;
  if (record.correctStreak === 2) return intervals.streak2;
  if (record.correctStreak === 3) return intervals.streak3;
  if (record.correctStreak === 4) return intervals.streak4;
  if (record.memoryLevel === 4) {
    const extraDays = Math.min(record.correctStreak - 5, 4) * 4 * DAY_MS;
    return Math.min(intervals.streak5 + extraDays, intervals.maxMastered);
  }
  return intervals.streak2;
}

export function resolveMemoryLevel(record, config = ADAPTIVE_CONFIG) {
  if (!record || record.totalAttempts === 0) return 0;
  if (record.lastResult !== "correct") {
    return Math.max(1, config.demoteToLevelOnWrong);
  }
  if (
    record.correctStreak >= config.level4MinStreak &&
    record.spacedReviews >= config.level4MinSpacedReviews
  ) {
    return 4;
  }
  if (
    record.correctStreak >= config.level3MinStreak &&
    record.spacedReviews >= config.level3MinSpacedReviews
  ) {
    return 3;
  }
  return 2;
}

/**
 * Computes the next adaptive memory record after a single answer.
 * outcome: "correct" | "wrong" | "unknown"
 */
export function recordAnswer(existingRecord, {
  userId = "profile-default",
  itemId,
  itemType,
  outcome,
  now = Date.now(),
  config = ADAPTIVE_CONFIG
} = {}) {
  if (!["correct", "wrong", "unknown"].includes(outcome)) {
    throw new Error(`Invalid adaptive outcome: ${outcome}`);
  }
  const nowMs = toTimestamp(now) ?? Date.now();
  const base = existingRecord
    ? { ...createEmptyRecord({ userId, itemId, itemType }), ...existingRecord }
    : createEmptyRecord({ userId, itemId, itemType });

  const prevTs = toTimestamp(base.lastAnsweredAt);
  const elapsedMs = prevTs !== null ? Math.max(0, nowMs - prevTs) : 0;

  const updated = {
    ...base,
    userId: base.userId || userId,
    profileId: base.profileId || base.userId || userId,
    itemId: base.itemId || itemId,
    itemType: base.itemType || itemType,
    totalAttempts: base.totalAttempts + 1,
    lastResult: outcome,
    lastReviewInterval: prevTs !== null ? elapsedMs : 0,
    lastAnsweredAt: new Date(nowMs).toISOString(),
    updatedAt: new Date(nowMs).toISOString()
  };

  if (outcome === "correct") {
    updated.correctCount += 1;
    updated.correctStreak += 1;
    const isSpaced = prevTs !== null && elapsedMs >= config.minReviewSpacingMs;
    if (isSpaced) {
      updated.spacedReviews = (base.spacedReviews || 0) + 1;
    } else if (base.lastResult !== "correct") {
      // Starting a fresh streak right after a miss does not count as spaced mastery yet.
      updated.spacedReviews = 0;
    } else {
      updated.spacedReviews = base.spacedReviews || 0;
    }
  } else if (outcome === "wrong") {
    updated.wrongCount += 1;
    updated.correctStreak = 0;
    updated.spacedReviews = 0;
  } else {
    // Explicit "unknown" (e.g., option E "ไม่รู้"): track separately from wrong guesses,
    // reset streak, and treat as Needs Practice so it gets scheduled for review.
    updated.unknownCount = (base.unknownCount || 0) + 1;
    updated.correctStreak = 0;
    updated.spacedReviews = 0;
  }

  updated.memoryLevel = resolveMemoryLevel(updated, config);
  const intervalMs = computeNextReviewIntervalMs(updated, config);
  updated.nextReviewAt = new Date(nowMs + intervalMs).toISOString();
  return updated;
}

export function isItemDueForReview(record, now = Date.now()) {
  if (!record || record.totalAttempts === 0) return false;
  if (record.memoryLevel === 1) return true;
  const nextTs = toTimestamp(record.nextReviewAt);
  if (nextTs === null) return false;
  const nowMs = toTimestamp(now) ?? Date.now();
  return nextTs <= nowMs;
}

export function calculateItemWeight(record, {
  now = Date.now(),
  recentIds = null,
  itemId = null,
  config = ADAPTIVE_CONFIG
} = {}) {
  const nowMs = toTimestamp(now) ?? Date.now();
  const level = record && Number.isInteger(record.memoryLevel) ? record.memoryLevel : 0;
  let weight = config.baseWeights[level] ?? config.baseWeights[0];

  if (record && record.totalAttempts > 0) {
    const wrongFactor = (record.wrongCount || 0) + (record.unknownCount || 0) * 0.75;
    weight += Math.min(wrongFactor * config.wrongBoostPerCount, config.maxWrongBoost);

    if (level >= 2 && record.correctStreak > 0) {
      weight *= 1 / (1 + record.correctStreak * config.streakDecayFactor);
    }

    const nextTs = toTimestamp(record.nextReviewAt);
    if (nextTs !== null && nextTs <= nowMs) {
      const overdueDays = (nowMs - nextTs) / DAY_MS;
      weight += Math.min(config.overdueBaseBoost + overdueDays * config.overdueDailyBoost, config.maxOverdueBoost);
    }

    const lastTs = toTimestamp(record.lastAnsweredAt);
    if (lastTs !== null) {
      const elapsedMs = Math.max(0, nowMs - lastTs);
      const elapsedDays = elapsedMs / DAY_MS;
      if (elapsedDays > config.staleThresholdDays) {
        weight += Math.min((elapsedDays - config.staleThresholdDays) * config.staleDailyBoost, config.maxStaleBoost);
      }
      if (level >= 2 && elapsedMs < config.recentCooldownMs) {
        weight *= config.recentCooldownMultiplier;
      }
    }
  }

  const resolvedId = itemId ?? (record ? record.itemId : null);
  if (resolvedId && recentIds && recentIds.has(resolvedId)) {
    weight *= config.recentRoundPenalty;
  }

  return Math.max(config.minWeight, Number(weight.toFixed(4)));
}

function weightedSampleWithoutReplacement(entries, takeCount, random = Math.random) {
  const pool = [...entries];
  const selected = [];
  const limit = Math.min(takeCount, pool.length);
  while (selected.length < limit && pool.length > 0) {
    let totalWeight = 0;
    for (const entry of pool) totalWeight += entry.weight;
    let pick = random() * totalWeight;
    let chosenIndex = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      pick -= pool[i].weight;
      if (pick <= 0) {
        chosenIndex = i;
        break;
      }
    }
    selected.push(pool.splice(chosenIndex, 1)[0]);
  }
  return selected;
}

/**
 * Weighted Random Sampling with balanced review/fresh/known proportions.
 * Prevents duplicates in a single round and gently avoids repeating recentIds back-to-back.
 */
export function selectAdaptiveItems({
  items = [],
  itemType = "vocabulary",
  count = items.length,
  recordsMap = {},
  now = Date.now(),
  recentIds = [],
  ratios = ADAPTIVE_CONFIG.selectionRatios,
  random = Math.random,
  config = ADAPTIVE_CONFIG
} = {}) {
  if (!items.length) return [];
  const targetCount = count === "all" ? items.length : Math.min(Math.max(0, Number(count) || 0), items.length);
  if (targetCount === 0) return [];

  const recentSet = new Set(recentIds);
  const annotated = items.map((item) => {
    const record = getRecordForItem(recordsMap, item.id, itemType);
    const weight = calculateItemWeight(record, { now, recentIds: recentSet, itemId: item.id, config });
    const due = isItemDueForReview(record, now);
    const bucket = record.totalAttempts === 0 ? "fresh" : due ? "review" : "known";
    return { item, record, weight, bucket };
  });

  if (targetCount >= annotated.length) {
    return weightedSampleWithoutReplacement(annotated, targetCount, random).map((entry) => entry.item);
  }

  const buckets = {
    review: annotated.filter((entry) => entry.bucket === "review"),
    fresh: annotated.filter((entry) => entry.bucket === "fresh"),
    known: annotated.filter((entry) => entry.bucket === "known")
  };

  const ratioSum = (ratios.review || 0) + (ratios.fresh || 0) + (ratios.known || 0) || 1;
  const targets = {
    review: Math.round(targetCount * ((ratios.review || 0) / ratioSum)),
    fresh: Math.round(targetCount * ((ratios.fresh || 0) / ratioSum)),
    known: Math.round(targetCount * ((ratios.known || 0) / ratioSum))
  };
  // Correct rounding drift so sum matches targetCount.
  let diff = targetCount - (targets.review + targets.fresh + targets.known);
  const order = ["review", "fresh", "known"];
  let idx = 0;
  while (diff !== 0) {
    const key = order[idx % order.length];
    if (diff > 0) {
      targets[key] += 1;
      diff -= 1;
    } else if (targets[key] > 0) {
      targets[key] -= 1;
      diff += 1;
    }
    idx += 1;
  }

  const picked = [];
  const pickedIds = new Set();
  for (const key of order) {
    const chosen = weightedSampleWithoutReplacement(buckets[key], targets[key], random);
    for (const entry of chosen) {
      picked.push(entry);
      pickedIds.add(entry.item.id);
    }
  }

  // Backfill any remaining slots from unselected items using weighted random sampling.
  if (picked.length < targetCount) {
    const remaining = annotated.filter((entry) => !pickedIds.has(entry.item.id));
    const extra = weightedSampleWithoutReplacement(remaining, targetCount - picked.length, random);
    picked.push(...extra);
  }

  // Lightly shuffle selected order by weighted draw so buckets are interleaved naturally.
  return weightedSampleWithoutReplacement(picked, picked.length, random).map((entry) => entry.item);
}

export function computeMemorySummary(items = [], recordsMap = {}, itemType = "vocabulary") {
  const levels = [0, 1, 2, 3, 4].map(() => []);
  const seen = new Set();

  for (const item of items) {
    if (!item || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    const record = getRecordForItem(recordsMap, item.id, itemType);
    const lvl = record.totalAttempts === 0 ? 0 : Math.min(4, Math.max(1, record.memoryLevel || 1));
    levels[lvl].push({ item, itemType, record });
  }

  const counts = levels.map((list) => list.length);
  const total = counts.reduce((sum, n) => sum + n, 0);
  const assessed = total - counts[0];
  const knownTotal = counts[3] + counts[4];
  const needsPractice = counts[1];
  const toPct = (n) => (total ? (n / total) * 100 : 0);

  return {
    scope: itemType,
    total,
    assessed,
    unassessed: counts[0],
    needsPractice,
    learning: counts[2],
    remembered: counts[3],
    mastered: counts[4],
    knownTotal,
    counts,
    levelPercents: counts.map(toPct),
    assessedPercent: toPct(assessed),
    knownPercent: toPct(knownTotal),
    needsPracticePercent: toPct(needsPractice),
    itemsByLevel: levels
  };
}

export function combineMemorySummaries(vocabSummary, questionSummary) {
  const counts = [0, 1, 2, 3, 4].map((lvl) => (vocabSummary.counts[lvl] || 0) + (questionSummary.counts[lvl] || 0));
  const itemsByLevel = [0, 1, 2, 3, 4].map((lvl) => [
    ...(vocabSummary.itemsByLevel[lvl] || []),
    ...(questionSummary.itemsByLevel[lvl] || [])
  ]);
  const total = counts.reduce((sum, n) => sum + n, 0);
  const assessed = total - counts[0];
  const knownTotal = counts[3] + counts[4];
  const needsPractice = counts[1];
  const toPct = (n) => (total ? (n / total) * 100 : 0);

  return {
    scope: "all",
    total,
    assessed,
    unassessed: counts[0],
    needsPractice,
    learning: counts[2],
    remembered: counts[3],
    mastered: counts[4],
    knownTotal,
    counts,
    levelPercents: counts.map(toPct),
    assessedPercent: toPct(assessed),
    knownPercent: toPct(knownTotal),
    needsPracticePercent: toPct(needsPractice),
    itemsByLevel
  };
}
