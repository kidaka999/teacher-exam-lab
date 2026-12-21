import { cefrLevelAvailability, cefrVocabulary } from "./cefrVocabulary.js";
import { selectAdaptiveItems } from "./adaptiveEngine.js";

export function shuffle(list, random = Math.random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalized(value) {
  return String(value || "").trim().toLocaleLowerCase("th-TH");
}

function uniqueBy(entries, key) {
  const seen = new Set();
  return entries.filter((entry) => {
    const value = normalized(entry[key]);
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

export function getVocabularyCount(level = "all", bank = cefrVocabulary) {
  return level === "all" ? bank.length : bank.filter((word) => word.cefrLevel === level).length;
}

export function getVocabularyCounts(bank = cefrVocabulary) {
  return ["A1", "A2", "B1", "B2", "C1", "C2"].reduce((counts, level) => {
    counts[level] = getVocabularyCount(level, bank);
    return counts;
  }, { all: bank.length });
}

export function getLevelAvailability() {
  return { ...cefrLevelAvailability };
}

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
  if (retryIds.length) {
    const retrySet = new Set(retryIds);
    return shuffle(bank.filter((item) => retrySet.has(item.id)), random);
  }
  const scopedBank = level === "all" ? bank : bank.filter((item) => item.cefrLevel === level);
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
  const shuffled = shuffle(scopedBank, random);
  return count === "all" ? shuffled : shuffled.slice(0, Math.min(Number(count) || 20, scopedBank.length));
}

export function createVocabQuestions(words, random = Math.random, bank = cefrVocabulary) {
  return words.map((word) => {
    const direction = random() < 0.5 ? "en-th" : "th-en";
    const answerText = direction === "en-th" ? word.meaningTh : word.word;
    const optionKey = direction === "en-th" ? "meaningTh" : "word";
    const candidates = uniqueBy(shuffle(bank.filter((item) => item.id !== word.id), random), optionKey)
      .filter((item) => normalized(item[optionKey]) !== normalized(answerText));
    const samePartOfSpeech = candidates.filter((item) => item.pos === word.pos);
    const distractors = uniqueBy([...samePartOfSpeech, ...candidates], optionKey).slice(0, 3).map((item) => item[optionKey]);
    const optionPool = shuffle([...distractors, answerText], random);
    return {
      id: word.id,
      word,
      direction,
      prompt: direction === "en-th" ? word.word : word.meaningTh,
      promptLabel: direction === "en-th" ? "คำศัพท์ภาษาอังกฤษนี้หมายถึงอะไร?" : "คำภาษาไทยนี้ตรงกับคำศัพท์ภาษาอังกฤษข้อใด?",
      options: optionPool,
      answerIndex: optionPool.findIndex((option) => option === answerText)
    };
  });
}

export function scoreVocabAnswers(questions, answers) {
  const details = questions.map((question, index) => {
    const selected = answers[index] ?? null;
    const status = selected === null || selected === 4 ? "unknown" : selected === question.answerIndex ? "correct" : "wrong";
    return { id: question.id, direction: question.direction, prompt: question.prompt, promptLabel: question.promptLabel, word: question.word, options: question.options, selected, answerIndex: question.answerIndex, status };
  });
  const correct = details.filter((item) => item.status === "correct").length;
  const wrong = details.filter((item) => item.status === "wrong").length;
  const unknown = details.length - correct - wrong;
  const score = correct - wrong * 0.5;
  const percent = details.length ? (score / details.length) * 100 : 0;
  return { details, correct, wrong, unknown, score, percent };
}

export function getRetryIds(details) {
  return [...new Set(details.filter((item) => item.status === "wrong" || item.status === "unknown").map((item) => item.id))];
}
