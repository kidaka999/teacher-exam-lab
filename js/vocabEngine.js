
import { cefrLevelAvailability, cefrVocabulary } from "./cefrVocabulary.js";
import { selectAdaptiveItems } from "./adaptiveEngine.js";

// ============================================================
// BASIC UTILITIES
// ============================================================

export function shuffle(list, random = Math.random) {
  const copy = [...list];

  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

function normalized(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("th-TH")
    .replace(/\s+/g, " ");
}

// ============================================================
// PART OF SPEECH NORMALIZATION
// Supports English abbreviations, full English names and Thai POS.
// ============================================================

const POS_ALIASES = {
  n: "noun",
  noun: "noun",
  nouns: "noun",

  v: "verb",
  vb: "verb",
  verb: "verb",
  verbs: "verb",

  adj: "adjective",
  adjective: "adjective",

  adv: "adverb",
  adverb: "adverb",

  prep: "preposition",
  preposition: "preposition",

  pron: "pronoun",
  pronoun: "pronoun",

  conj: "conjunction",
  conjunction: "conjunction",

  det: "determiner",
  determiner: "determiner",

  num: "numeral",
  numeral: "numeral",

  int: "interjection",
  interjection: "interjection",

  aux: "auxiliary verb",
  auxiliary: "auxiliary verb",
  "auxiliary verb": "auxiliary verb",

  modal: "modal verb",
  "modal verb": "modal verb",

  article: "article",

  "คำนาม": "noun",
  "คำกริยา": "verb",
  "คำคุณศัพท์": "adjective",
  "คำกริยาวิเศษณ์": "adverb",
  "คำบุพบท": "preposition",
  "คำสรรพนาม": "pronoun",
  "คำสันธาน": "conjunction",
  "คำกำหนด": "determiner",
  "คำนำหน้านาม": "article",
  "คำอุทาน": "interjection",
  "คำช่วย": "auxiliary verb",
  "กริยาช่วย": "auxiliary verb"
};

function getPosSet(entry) {
  // Read both POS and POS_TH to support different CSV formats.
  const raw = [entry?.pos, entry?.posThai]
    .filter(
      (value) =>
        value !== null &&
        value !== undefined &&
        String(value).trim()
    )
    .join(";");

  return new Set(
    raw
      .split(/[;,/|]+/)
      .map((part) => normalized(part).replace(/\./g, ""))
      .filter(Boolean)
      .map((part) => POS_ALIASES[part] || part)
  );
}

function hasSamePos(posA, posB) {
  if (!posA?.size || !posB?.size) return false;

  for (const pos of posA) {
    if (posB.has(pos)) return true;
  }

  return false;
}

// ============================================================
// VOCABULARY METADATA
// Prepare searchable data once per question-generation round.
// ============================================================

function createVocabularyMeta(item) {
  const word = String(item?.word ?? "").trim();
  const meaning = String(item?.meaningTh ?? "").trim();

  return {
    item,
    id: item?.id,
    word,
    meaning,

    wordKey: normalized(word),
    meaningKey: normalized(meaning),

    levelKey: normalized(item?.cefrLevel),
    categoryKey: normalized(item?.category),

    posSet: getPosSet(item)
  };
}

// ============================================================
// DISTRACTOR RELEVANCE
//
// Priority 0 = strongest match
// Priority 7 = broadest fallback
// ============================================================

function getDistractorPriority(candidate, target) {
  const sameLevel = Boolean(
    target.levelKey &&
    candidate.levelKey &&
    target.levelKey === candidate.levelKey
  );

  const sameCategory = Boolean(
    target.categoryKey &&
    candidate.categoryKey &&
    target.categoryKey === candidate.categoryKey
  );

  const samePos = hasSamePos(
    candidate.posSet,
    target.posSet
  );

  if (sameLevel && sameCategory && samePos) return 0;
  if (sameLevel && samePos) return 1;
  if (sameLevel && sameCategory) return 2;
  if (sameCategory && samePos) return 3;
  if (sameLevel) return 4;
  if (sameCategory) return 5;
  if (samePos) return 6;

  return 7;
}

// ============================================================
// VOCABULARY COUNTS
// ============================================================

export function getVocabularyCount(
  level = "all",
  bank = cefrVocabulary
) {
  return level === "all"
    ? bank.length
    : bank.filter((word) => word.cefrLevel === level).length;
}

export function getVocabularyCounts(bank = cefrVocabulary) {
  return [
    "A1",
    "A2",
    "B1",
    "B2",
    "C1",
    "C2"
  ].reduce((counts, level) => {
    counts[level] = getVocabularyCount(level, bank);
    return counts;
  }, { all: bank.length });
}

export function getLevelAvailability() {
  return { ...cefrLevelAvailability };
}

// ============================================================
// VOCABULARY SELECTION
// Preserves adaptive learning, retry and recent-selection logic.
// ============================================================

export function selectVocabulary({
  count = 20,
  level = "all",
  retryIds = [],
  bank = cefrVocabulary,
  adaptiveRecords = null,
  recentIds = [],
  now = Date.now(),
  random = Math.random
} = {}) {
  // Retry mode: select only previously incorrect or unknown items.
  if (retryIds.length) {
    const retrySet = new Set(retryIds);

    return shuffle(
      bank.filter((item) => retrySet.has(item.id)),
      random
    );
  }

  // Restrict vocabulary to the selected CEFR level.
  const scopedBank = level === "all"
    ? bank
    : bank.filter((item) => item.cefrLevel === level);

  // Adaptive selection.
  if (adaptiveRecords && typeof adaptiveRecords === "object") {
    return selectAdaptiveItems({
      items: scopedBank,
      itemType: "vocabulary",
      count,
      recordsMap: adaptiveRecords,
      recentIds,
      now,
      random
    });
  }

  // Standard random selection.
  const shuffled = shuffle(scopedBank, random);

  return count === "all"
    ? shuffled
    : shuffled.slice(
        0,
        Math.min(Number(count) || 20, scopedBank.length)
      );
}

// ============================================================
// QUESTION GENERATOR
//
// Creates:
// - English -> Thai questions
// - Thai -> English questions
// - 1 correct answer
// - Up to 3 relevant distractors
//
// Distractors are selected using:
// CEFR + Category + Part of Speech
// ============================================================

export function createVocabQuestions(
  words,
  random = Math.random,
  bank = cefrVocabulary
) {
  // Prepare metadata once instead of repeatedly parsing
  // POS and categories for every candidate.
  const indexedBank = bank
    .filter(Boolean)
    .map((item) => createVocabularyMeta(item));

  const metadataByItem = new Map();
  const metadataById = new Map();

  for (const meta of indexedBank) {
    metadataByItem.set(meta.item, meta);

    if (meta.id && !metadataById.has(meta.id)) {
      metadataById.set(meta.id, meta);
    }
  }

  return words.map((word) => {
    // Randomize question direction.
    const direction = random() < 0.5
      ? "en-th"
      : "th-en";

    const optionKey = direction === "en-th"
      ? "meaning"
      : "word";

    const answerText = String(
      direction === "en-th"
        ? word.meaningTh ?? ""
        : word.word ?? ""
    ).trim();

    const answerKey = normalized(answerText);

    // Find the target word's prepared metadata.
    const target =
      metadataByItem.get(word) ||
      (word?.id ? metadataById.get(word.id) : null) ||
      createVocabularyMeta(word);

    // Eight priority levels.
    const buckets = Array.from(
      { length: 8 },
      () => []
    );

    // Find and classify candidate distractors.
    for (const candidate of indexedBank) {
      // Exclude the question word itself.
      if (candidate.item === word) continue;

      if (word?.id && candidate.id === word.id) {
        continue;
      }

      const candidateText = candidate[optionKey];
      const candidateKey = candidate[`${optionKey}Key`];

      // Exclude blank choices and duplicate correct answers.
      if (
        !candidateText ||
        !candidateKey ||
        candidateKey === answerKey
      ) {
        continue;
      }

      const priority = getDistractorPriority(
        candidate,
        target
      );

      buckets[priority].push({
        text: candidateText,
        key: candidateKey
      });
    }

    // Select three unique distractors.
    const distractors = [];

    const usedOptions = new Set(
      answerKey ? [answerKey] : []
    );

    // Use the strongest matching candidates first.
    // Fall back to broader groups only when necessary.
    for (const bucket of buckets) {
      if (distractors.length >= 3) break;

      const randomizedCandidates = shuffle(
        bucket,
        random
      );

      for (const candidate of randomizedCandidates) {
        if (usedOptions.has(candidate.key)) {
          continue;
        }

        usedOptions.add(candidate.key);
        distractors.push(candidate.text);

        if (distractors.length >= 3) {
          break;
        }
      }
    }

    // Combine the correct answer with distractors.
    // Randomize the correct answer position.
    const optionPool = shuffle(
      [...distractors, answerText],
      random
    );

    return {
      id: word.id,
      word,
      direction,

      prompt: direction === "en-th"
        ? word.word
        : word.meaningTh,

      promptLabel: direction === "en-th"
        ? "คำศัพท์ภาษาอังกฤษนี้หมายถึงอะไร?"
        : "คำภาษาไทยนี้ตรงกับคำศัพท์ภาษาอังกฤษข้อใด?",

      options: optionPool,

      answerIndex: optionPool.findIndex(
        (option) => option === answerText
      )
    };
  });
}

// ============================================================
// ANSWER SCORING
// Correct = +1
// Wrong   = -0.5
// Unknown =  0
// ============================================================

export function scoreVocabAnswers(questions, answers) {
  const details = questions.map((question, index) => {
    const selected = answers[index] ?? null;

    const status = selected === null || selected === 4
      ? "unknown"
      : selected === question.answerIndex
        ? "correct"
        : "wrong";

    return {
      id: question.id,
      direction: question.direction,
      prompt: question.prompt,
      promptLabel: question.promptLabel,
      word: question.word,
      options: question.options,
      selected,
      answerIndex: question.answerIndex,
      status
    };
  });

  const correct = details.filter(
    (item) => item.status === "correct"
  ).length;

  const wrong = details.filter(
    (item) => item.status === "wrong"
  ).length;

  const unknown = details.length - correct - wrong;

  const score = correct - wrong * 0.5;

  const percent = details.length
    ? (score / details.length) * 100
    : 0;

  return {
    details,
    correct,
    wrong,
    unknown,
    score,
    percent
  };
}

// ============================================================
// RETRY SYSTEM
// Returns IDs of wrong and unknown vocabulary items.
// ============================================================

export function getRetryIds(details) {
  return [
    ...new Set(
      details
        .filter(
          (item) =>
            item.status === "wrong" ||
            item.status === "unknown"
        )
        .map((item) => item.id)
    )
  ];
}
