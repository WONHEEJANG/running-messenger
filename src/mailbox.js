export const MAILBOX_KEY = "running-messenger:mailbox:v1";
export const MAILBOX_LIMIT = 10;
const DIRECTIONS = ["sent", "received"];

function isEntry(value) {
  return (
    value &&
    typeof value === "object" &&
    typeof value.id === "string" &&
    typeof value.url === "string" &&
    value.url.includes("#m=") &&
    typeof value.title === "string" &&
    DIRECTIONS.includes(value.direction)
  );
}

export function loadMailbox(storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(MAILBOX_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(isEntry).slice(0, MAILBOX_LIMIT);
  } catch {
    return [];
  }
}

export function saveMailboxEntry(entry, storage = globalThis.localStorage) {
  if (!storage || !isEntry(entry)) return loadMailbox(storage);
  const list = loadMailbox(storage).filter((item) => item.id !== entry.id);
  const next = [
    {
      id: entry.id,
      direction: entry.direction,
      at: Number.isFinite(entry.at) ? entry.at : Date.now(),
      sender: String(entry.sender || ""),
      recipient: String(entry.recipient || ""),
      origin: String(entry.origin || ""),
      dest: String(entry.dest || ""),
      title: String(entry.title || ""),
      url: entry.url,
    },
    ...list,
  ].slice(0, MAILBOX_LIMIT);
  try {
    storage.setItem(MAILBOX_KEY, JSON.stringify(next));
  } catch {
    // 저장 공간이 가득 찬 경우에는 조용히 넘어간다.
  }
  return next;
}

export function clearMailbox(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(MAILBOX_KEY);
  } catch {
    // ignore
  }
}

export function removeMailboxEntry(id, storage = globalThis.localStorage) {
  if (!storage) return loadMailbox(storage);
  const next = loadMailbox(storage).filter((item) => item.id !== id);
  try {
    storage.setItem(MAILBOX_KEY, JSON.stringify(next));
  } catch {
    // 저장 공간을 쓸 수 없으면 메모리 목록만 돌려준다.
  }
  return next;
}
