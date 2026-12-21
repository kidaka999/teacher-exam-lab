import test from "node:test";
import assert from "node:assert/strict";
import {
  ADAPTIVE_CONFIG,
  MEMORY_LEVEL_META,
  calculateItemWeight,
  combineMemorySummaries,
  computeMemorySummary,
  createEmptyRecord,
  recordAnswer,
  selectAdaptiveItems
} from "../js/adaptiveEngine.js";
import { selectVocabulary } from "../js/vocabEngine.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const BASE_NOW = Date.parse("2026-12-01T08:00:00.000Z");

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("1. unassessed item stays Level 0 with normal weight", () => {
  const empty = createEmptyRecord({ userId: "u1", itemId: "w1", itemType: "vocabulary" });
  assert.equal(empty.memoryLevel, 0);
  assert.equal(empty.totalAttempts, 0);
  assert.equal(calculateItemWeight(empty, { now: BASE_NOW }), ADAPTIVE_CONFIG.baseWeights[0]);
});

test("2. repeated wrong answers keep item at Level 1 and increase weight", () => {
  let rec = null;
  rec = recordAnswer(rec, { userId: "u1", itemId: "w1", itemType: "vocabulary", outcome: "wrong", now: BASE_NOW });
  const w1 = calculateItemWeight(rec, { now: BASE_NOW });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w1", itemType: "vocabulary", outcome: "wrong", now: BASE_NOW + 60_000 });
  const w2 = calculateItemWeight(rec, { now: BASE_NOW + 60_000 });
  assert.equal(rec.memoryLevel, 1);
  assert.equal(rec.wrongCount, 2);
  assert.equal(rec.correctStreak, 0);
  assert.ok(w2 > w1, "weight must increase after repeated wrong answers");
  assert.ok(w2 > ADAPTIVE_CONFIG.baseWeights[0], "wrong item must outweigh unassessed item");
});

test("3. 1-2 consecutive correct answers move item to Level 2", () => {
  let rec = recordAnswer(null, { userId: "u1", itemId: "w2", itemType: "vocabulary", outcome: "correct", now: BASE_NOW });
  assert.equal(rec.memoryLevel, 2);
  assert.equal(rec.correctCount, 1);
  assert.equal(rec.correctStreak, 1);

  rec = recordAnswer(rec, { userId: "u1", itemId: "w2", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 5 * 60_000 });
  assert.equal(rec.memoryLevel, 2);
  assert.equal(rec.correctCount, 2);
  assert.equal(rec.correctStreak, 2);
});

test("4 & 6. rapid-fire correct answers inside a few minutes never promote to Level 3 or 4", () => {
  let rec = null;
  for (let i = 0; i < 6; i += 1) {
    rec = recordAnswer(rec, { userId: "u1", itemId: "w3", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + i * 60_000 });
  }
  assert.equal(rec.correctStreak, 6);
  assert.equal(rec.spacedReviews, 0);
  assert.equal(rec.memoryLevel, 2, "must not promote past Level 2 without spaced intervals");
});

test("4 & 5. spaced correct answers promote to Level 3 (3+ streak) and Level 4 (5+ streak)", () => {
  let rec = recordAnswer(null, { userId: "u1", itemId: "w4", itemType: "vocabulary", outcome: "correct", now: BASE_NOW });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w4", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 10 * 60_000 });
  assert.equal(rec.memoryLevel, 2);

  // First spaced review (>= 6h later)
  rec = recordAnswer(rec, { userId: "u1", itemId: "w4", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 12 * HOUR });
  assert.equal(rec.correctStreak, 3);
  assert.equal(rec.spacedReviews, 1);
  assert.equal(rec.memoryLevel, 3);

  rec = recordAnswer(rec, { userId: "u1", itemId: "w4", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 13 * HOUR });
  assert.equal(rec.correctStreak, 4);
  assert.equal(rec.memoryLevel, 3);

  // Second spaced review (>= 6h later)
  rec = recordAnswer(rec, { userId: "u1", itemId: "w4", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 2 * DAY });
  assert.equal(rec.correctStreak, 5);
  assert.equal(rec.spacedReviews, 2);
  assert.equal(rec.memoryLevel, 4);
});

test("7. stale mastered item gains review weight after a long pause without dropping to zero", () => {
  let rec = recordAnswer(null, { userId: "u1", itemId: "w5", itemType: "vocabulary", outcome: "correct", now: BASE_NOW });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w5", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 8 * HOUR });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w5", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 16 * HOUR });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w5", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 24 * HOUR });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w5", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 32 * HOUR });
  assert.equal(rec.memoryLevel, 4);

  const freshWeight = calculateItemWeight(rec, { now: BASE_NOW + 33 * HOUR });
  const staleWeight = calculateItemWeight(rec, { now: BASE_NOW + 40 * DAY });
  assert.ok(freshWeight >= ADAPTIVE_CONFIG.minWeight, "mastered weight must never be zero");
  assert.ok(staleWeight > freshWeight, "long unreviewed item must rise in weight");
});

test("8. wrong answer after Level 4 demotes to Level 1 (never Level 0) and boosts weight", () => {
  let rec = recordAnswer(null, { userId: "u1", itemId: "w6", itemType: "vocabulary", outcome: "correct", now: BASE_NOW });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w6", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 10 * HOUR });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w6", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 20 * HOUR });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w6", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 30 * HOUR });
  rec = recordAnswer(rec, { userId: "u1", itemId: "w6", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + 40 * HOUR });
  assert.equal(rec.memoryLevel, 4);
  const weightBefore = calculateItemWeight(rec, { now: BASE_NOW + 41 * HOUR });

  rec = recordAnswer(rec, { userId: "u1", itemId: "w6", itemType: "vocabulary", outcome: "wrong", now: BASE_NOW + 42 * HOUR });
  const weightAfter = calculateItemWeight(rec, { now: BASE_NOW + 42 * HOUR });
  assert.equal(rec.memoryLevel, 1);
  assert.equal(rec.correctCount, 5);
  assert.equal(rec.wrongCount, 1);
  assert.equal(rec.correctStreak, 0);
  assert.ok(weightAfter > weightBefore);
});

test("9 & 10. weighted random sampling favors Needs Practice over Mastered while keeping diversity", () => {
  const rng = mulberry32(42);
  const items = [
    { id: "hard" },
    { id: "mastered" },
    { id: "fresh1" },
    { id: "fresh2" },
    { id: "fresh3" }
  ];
  const hardRec = recordAnswer(null, { userId: "u1", itemId: "hard", itemType: "vocabulary", outcome: "wrong", now: BASE_NOW });
  let masteredRec = recordAnswer(null, { userId: "u1", itemId: "mastered", itemType: "vocabulary", outcome: "correct", now: BASE_NOW });
  for (let i = 1; i <= 4; i += 1) {
    masteredRec = recordAnswer(masteredRec, { userId: "u1", itemId: "mastered", itemType: "vocabulary", outcome: "correct", now: BASE_NOW + i * 12 * HOUR });
  }
  const recordsMap = { hard: hardRec, mastered: masteredRec };

  let hardHits = 0;
  let masteredHits = 0;
  for (let trial = 0; trial < 300; trial += 1) {
    const picked = selectAdaptiveItems({ items, itemType: "vocabulary", count: 2, recordsMap, now: BASE_NOW + 49 * HOUR, random: rng });
    assert.equal(new Set(picked.map((x) => x.id)).size, picked.length, "no duplicates in one round");
    if (picked.some((x) => x.id === "hard")) hardHits += 1;
    if (picked.some((x) => x.id === "mastered")) masteredHits += 1;
  }
  assert.ok(hardHits > masteredHits, `hard (${hardHits}) should appear more often than mastered (${masteredHits})`);
  assert.ok(masteredHits > 0, "mastered item must still have non-zero chance to appear");
});

test("11. selectVocabulary uses adaptive records and honors exact count with no duplicates", () => {
  const bank = Array.from({ length: 12 }, (_, i) => ({ id: `a1-${i}`, word: `w${i}`, meaningTh: `m${i}`, cefrLevel: "A1" }));
  const adaptiveRecords = {
    "a1-0": recordAnswer(null, { userId: "u1", itemId: "a1-0", itemType: "vocabulary", outcome: "wrong", now: BASE_NOW })
  };
  const selected = selectVocabulary({ count: 5, level: "A1", bank, adaptiveRecords, recentIds: ["a1-1", "a1-2"], now: BASE_NOW, random: mulberry32(9) });
  assert.equal(selected.length, 5);
  assert.equal(new Set(selected.map((x) => x.id)).size, 5);
});

test("12 & 13. memory summary sums exactly to total and separates vocabulary from questions", () => {
  const vocab = [{ id: "v1" }, { id: "v2" }, { id: "v3" }];
  const qBank = [{ id: "q1" }, { id: "q2" }];
  const vRecords = {
    v1: recordAnswer(null, { userId: "u1", itemId: "v1", itemType: "vocabulary", outcome: "wrong", now: BASE_NOW })
  };
  const qRecords = {
    q1: recordAnswer(null, { userId: "u1", itemId: "q1", itemType: "question", outcome: "correct", now: BASE_NOW })
  };
  const vSum = computeMemorySummary(vocab, vRecords, "vocabulary");
  const qSum = computeMemorySummary(qBank, qRecords, "question");
  const all = combineMemorySummaries(vSum, qSum);

  assert.equal(vSum.counts.reduce((a, b) => a + b, 0), vocab.length);
  assert.equal(vSum.unassessed, 2);
  assert.equal(vSum.needsPractice, 1);
  assert.equal(qSum.counts.reduce((a, b) => a + b, 0), qBank.length);
  assert.equal(qSum.unassessed, 1);
  assert.equal(qSum.learning, 1);
  assert.equal(all.total, 5);
  assert.equal(all.counts.reduce((a, b) => a + b, 0), 5);
  assert.equal(all.assessed, 2);
  assert.equal(all.unassessed, 3);
  assert.equal(MEMORY_LEVEL_META.length, 5);
  assert.deepEqual(
    MEMORY_LEVEL_META.map((m) => m.color),
    ["#E2E5EB", "#F5C6CB", "#FFE0B2", "#C9DDF8", "#C8E6D5"]
  );
});
