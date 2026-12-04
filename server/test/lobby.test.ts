import { test } from "node:test";
import assert from "node:assert/strict";
import { Lobby } from "../src/lobby.ts";
import { cleanNickname } from "@duel/shared";

test("người đầu tiên vào là chủ phòng, ngồi ghế 0", () => {
  const lobby = new Lobby("r1");
  lobby.addPlayer("a", "Minh");
  lobby.addPlayer("b", "An");
  const view = lobby.viewFor("b");
  assert.equal(view.players[0].nickname, "Minh");
  assert.equal(view.players[0].isHost, true);
  assert.equal(view.players[1].isYou, true);
  assert.equal(view.players[1].seat, 1);
});

test("phòng tối đa 4 người", () => {
  const lobby = new Lobby("r1");
  for (const id of ["a", "b", "c", "d"]) lobby.addPlayer(id, id);
  assert.throws(() => lobby.addPlayer("e", "e"), /room_full/);
});

test("trùng tên thì thêm số", () => {
  const lobby = new Lobby("r1");
  lobby.addPlayer("a", "Minh");
  const p = lobby.addPlayer("b", "minh");
  assert.equal(p.nickname, "minh 2");
});

test("ghế trống được dùng lại khi có người rời", () => {
  const lobby = new Lobby("r1");
  lobby.addPlayer("a", "A");
  lobby.addPlayer("b", "B");
  lobby.removePlayer("a");
  const p = lobby.addPlayer("c", "C");
  assert.equal(p.seat, 0);
});

test("chủ phòng rời thì người vào sớm nhất còn lại làm chủ", () => {
  const lobby = new Lobby("r1");
  lobby.addPlayer("a", "A");
  lobby.addPlayer("b", "B");
  lobby.addPlayer("c", "C");
  lobby.removePlayer("a");
  assert.equal(lobby.hostId, "b");
});

test("chỉ chủ phòng bắt đầu được, và cần ít nhất 2 người đang kết nối", () => {
  const lobby = new Lobby("r1");
  lobby.addPlayer("a", "A");
  assert.equal(lobby.start("a"), "not_enough_players");
  lobby.addPlayer("b", "B");
  assert.equal(lobby.start("b"), "not_host");
  lobby.setConnected("b", false);
  assert.equal(lobby.start("a"), "not_enough_players");
  lobby.setConnected("b", true);
  assert.equal(lobby.start("a"), null);
  assert.equal(lobby.phase, "draft");
  assert.throws(() => lobby.addPlayer("c", "C"), /game_started/);
});

test("làm sạch nickname", () => {
  assert.equal(cleanNickname("  Minh   Hoang "), "Minh Hoang");
  assert.equal(cleanNickname("   "), null);
  assert.equal(cleanNickname(42), null);
  assert.equal(cleanNickname("a".repeat(40))?.length, 16);
});

test("hết ván: về phòng chờ, bỏ người đã rời, giữ người còn lại và máy", () => {
  const lobby = new Lobby("r");
  lobby.addPlayer("a", "A");
  lobby.addPlayer("b", "B");
  lobby.addBot("a");
  assert.equal(lobby.start("a"), null);
  lobby.removePlayer("a");
  lobby.backToLobby();
  assert.equal(lobby.phase, "lobby");
  assert.deepEqual([...lobby.players.keys()].sort(), ["b", "bot-1"]);
  assert.equal(lobby.hostId, "b");
});
