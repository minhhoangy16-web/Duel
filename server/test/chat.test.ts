import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAT_MAX_LENGTH, cleanChat } from "@duel/shared";

test("cleanChat: bỏ ký tự điều khiển, gộp khoảng trắng, cắt độ dài", () => {
  assert.equal(cleanChat("  chào\n\n  mọi   người "), "chào mọi người");
  assert.equal(cleanChat("   "), null);
  assert.equal(cleanChat(42), null);
  assert.equal(cleanChat("a".repeat(500))!.length, CHAT_MAX_LENGTH);
});
