import test from "node:test";
import assert from "node:assert/strict";
import { storage } from "../js/storage.js";

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
}

globalThis.localStorage = new MemoryStorage();

test("Cherry Burgundy settings persist and remain valid when reloaded", () => {
  const saved = storage.saveSettings("profile-cherry", {fontSize:"large",colorTheme:"cherry-burgundy"});

  assert.deepEqual(saved, {fontSize:"large",colorTheme:"cherry-burgundy"});
  assert.deepEqual(storage.getSettings("profile-cherry"), saved);
});

test("unknown color themes are rejected rather than persisted", () => {
  assert.throws(
    () => storage.saveSettings("profile-invalid", {fontSize:"medium",colorTheme:"unknown"}),
    /ธีมสีไม่ถูกต้อง/
  );
  assert.deepEqual(storage.getSettings("profile-invalid"), {fontSize:"medium",colorTheme:"default"});
});
