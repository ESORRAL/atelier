import { expect, test } from "vitest";
import { backToAuto, onConversation, pickDir, shownDir, withDefault, type DirState } from "./context";

const start: DirState = { key: null, context: "", manual: null };

test("auto follows the conversation on screen, the welcome screen changes nothing", () => {
  const a = onConversation(start, "k1", "/p/a");
  expect(shownDir(a)).toBe("/p/a");
  expect(onConversation(a, null, "")).toBe(a);
  expect(shownDir(onConversation(a, "k2", "/p/b"))).toBe("/p/b");
});

test("a manual pick holds until the conversation changes or back to auto", () => {
  const a = onConversation(start, "k1", "/p/a");
  const m = pickDir(a, "/p/z");
  expect(shownDir(m)).toBe("/p/z");
  expect(onConversation(m, "k1", "/p/a")).toBe(m); // same conversation: kept
  expect(shownDir(onConversation(m, "k2", "/p/a"))).toBe("/p/a"); // another conversation: auto again
  expect(backToAuto(m).manual).toBeNull();
  expect(pickDir(a, "/p/a").manual).toBeNull(); // picking the followed folder is auto
});

test("default folder only when nothing is followed yet", () => {
  expect(withDefault(start, "/p/r").context).toBe("/p/r");
  const a = onConversation(start, "k1", "/p/a");
  expect(withDefault(a, "/p/r")).toBe(a);
});
