import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAILBOX_KEY,
  MAILBOX_LIMIT,
  loadMailbox,
  saveMailboxEntry,
  removeMailboxEntry,
  clearMailbox,
} from "../src/mailbox.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function entry(index, overrides = {}) {
  return {
    id: `sent-${index}`,
    direction: "sent",
    at: 1_700_000_000_000 + index,
    sender: "원희",
    recipient: "지영",
    origin: "다율동 우리 집",
    dest: "운정중앙역",
    title: `편지 ${index}`,
    url: `https://chatting-6339f.web.app/#m=test${index}`,
    ...overrides,
  };
}

test("mailbox keeps the newest 10 letters, newest first", () => {
  const storage = memoryStorage();
  for (let i = 0; i < 12; i++) saveMailboxEntry(entry(i), storage);
  const list = loadMailbox(storage);
  assert.equal(list.length, MAILBOX_LIMIT);
  assert.equal(list[0].id, "sent-11");
  assert.equal(list.at(-1).id, "sent-2");
});

test("mailbox dedupes by id and moves the re-saved letter to the front", () => {
  const storage = memoryStorage();
  saveMailboxEntry(entry(1), storage);
  saveMailboxEntry(entry(2), storage);
  saveMailboxEntry(entry(1, { title: "다시 연 편지" }), storage);
  const list = loadMailbox(storage);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, "sent-1");
  assert.equal(list[0].title, "다시 연 편지");
});

test("mailbox ignores invalid entries and corrupted storage", () => {
  const storage = memoryStorage();
  storage.setItem(MAILBOX_KEY, "{not json");
  assert.deepEqual(loadMailbox(storage), []);
  storage.setItem(
    MAILBOX_KEY,
    JSON.stringify([
      entry(1),
      { ...entry(2), url: "https://chatting-6339f.web.app/" },
      { ...entry(3), direction: "other" },
      null,
      "junk",
    ]),
  );
  const list = loadMailbox(storage);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "sent-1");
  clearMailbox(storage);
  assert.deepEqual(loadMailbox(storage), []);
});

test("mailbox removes a single letter and keeps the rest", () => {
  const storage = memoryStorage();
  saveMailboxEntry(entry(1), storage);
  saveMailboxEntry(entry(2), storage);
  saveMailboxEntry(entry(3), storage);
  const next = removeMailboxEntry("sent-2", storage);
  assert.deepEqual(next.map((item) => item.id), ["sent-3", "sent-1"]);
  assert.deepEqual(
    loadMailbox(storage).map((item) => item.id),
    ["sent-3", "sent-1"],
  );
  // 없는 id를 지우면 목록은 그대로다.
  assert.equal(removeMailboxEntry("nope", storage).length, 2);
});
