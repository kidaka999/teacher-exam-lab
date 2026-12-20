import test from "node:test";
import assert from "node:assert/strict";
import { cefrVocabulary } from "../js/cefrVocabulary.js";
import { createVocabQuestions, getRetryIds, getVocabularyCounts, scoreVocabAnswers, selectVocabulary } from "../js/vocabEngine.js";

test("CEFR vocabulary bank has unique ids and expected level counts", () => {
  const counts = getVocabularyCounts();
  assert.equal(cefrVocabulary.length, 2671);
  assert.equal(new Set(cefrVocabulary.map((item) => item.id)).size, cefrVocabulary.length);
  assert.deepEqual(counts, { all: 2671, A1: 578, A2: 793, B1: 700, B2: 600, C1: 0, C2: 0 });
});

test("selectVocabulary respects requested size and all mode", () => {
  assert.equal(selectVocabulary({count: 20}).length, 20);
  assert.equal(selectVocabulary({count: "all", level: "A2"}).length, 793);
});

test("every generated question has four distinct options and one correct answer", () => {
  const questions = createVocabQuestions(selectVocabulary({count: 50}));
  for (const question of questions) {
    assert.equal(question.options.length, 4);
    assert.equal(new Set(question.options.map((x) => x.toLocaleLowerCase())).size, 4);
    assert.ok(question.answerIndex >= 0 && question.answerIndex <= 3);
    assert.equal(question.options[question.answerIndex], question.direction === "en-th" ? question.word.meaningTh : question.word.word);
    assert.ok(["en-th", "th-en"].includes(question.direction));
  }
});

test("the complete bank can generate a full no-duplicate practice set", () => {
  const words = selectVocabulary({count: "all"});
  const questions = createVocabQuestions(words);
  assert.equal(questions.length, cefrVocabulary.length);
  assert.equal(new Set(questions.map((question) => question.id)).size, questions.length);
  for (const question of questions) {
    assert.equal(question.options.length, 4);
    assert.equal(new Set(question.options).size, 4);
  }
});

test("score applies +1, -0.5 and 0 exactly", () => {
  const questions = [
    {id:"a", direction:"en-th", prompt:"apple", promptLabel:"meaning", word:{en:"apple",th:"แอปเปิล"},options:["ผิด","แอปเปิล","เก้าอี้","บ้าน"],answerIndex:1},
    {id:"b", direction:"th-en", prompt:"แมว", promptLabel:"translation", word:{en:"cat",th:"แมว"},options:["dog","cat","bird","fish"],answerIndex:1},
    {id:"c", direction:"en-th", prompt:"book", promptLabel:"meaning", word:{en:"book",th:"หนังสือ"},options:["ดินสอ","โต๊ะ","หนังสือ","เก้าอี้"],answerIndex:2},
    {id:"d", direction:"th-en", prompt:"น้ำ", promptLabel:"translation", word:{en:"water",th:"น้ำ"},options:["tea","milk","water","coffee"],answerIndex:2}
  ];
  const result = scoreVocabAnswers(questions, [1, 0, 4, null]);
  assert.equal(result.correct, 1);
  assert.equal(result.wrong, 1);
  assert.equal(result.unknown, 2);
  assert.equal(result.score, 0.5);
  assert.equal(result.percent, 12.5);
});

test("retry includes only wrong and unknown words", () => {
  const ids = getRetryIds([
    {id:"right",status:"correct"},
    {id:"wrong",status:"wrong"},
    {id:"unknown",status:"unknown"},
    {id:"wrong",status:"wrong"}
  ]);
  assert.deepEqual(new Set(ids), new Set(["wrong", "unknown"]));
});
