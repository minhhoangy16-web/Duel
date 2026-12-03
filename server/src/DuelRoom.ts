// Một phòng chơi trên máy chủ. Giai đoạn M1: chỉ có phòng chờ.
import { Room, type Client } from "colyseus";
import {
  ClientMsg,
  MAX_PLAYERS,
  RECONNECT_SECONDS,
  ServerMsg,
  cleanNickname,
  type ErrorPayload,
  type JoinOptions,
} from "@duel/shared";
import { Lobby } from "./lobby.ts";

export class DuelRoom extends Room {
  maxClients = MAX_PLAYERS;
  private lobby!: Lobby;

  onCreate(): void {
    this.lobby = new Lobby(this.roomId);
    // Phòng riêng tư: chỉ vào được bằng link có mã phòng, không hiện trong danh sách công khai.
    this.setPrivate(true);

    this.onMessage(ClientMsg.StartGame, (client) => {
      const err = this.lobby.start(client.sessionId);
      if (err) return this.sendError(client, err);
      this.lock();
      this.broadcastLobby();
    });

    this.onMessage(ClientMsg.Rename, (client, nickname: unknown) => {
      const name = cleanNickname(nickname);
      if (!name) return this.sendError(client, "bad_nickname");
      this.lobby.rename(client.sessionId, name);
      this.broadcastLobby();
    });
  }

  onJoin(client: Client, options: JoinOptions): void {
    const name = cleanNickname(options?.nickname);
    if (!name) throw new Error("bad_nickname");
    this.lobby.addPlayer(client.sessionId, name);
    this.broadcastLobby();
  }

  /** Rớt mạng (không chủ động rời): giữ chỗ RECONNECT_SECONDS giây. */
  async onDrop(client: Client): Promise<void> {
    this.lobby.setConnected(client.sessionId, false);
    this.broadcastLobby();
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      this.lobby.removePlayer(client.sessionId);
      this.broadcastLobby();
    }
  }

  onReconnect(client: Client): void {
    this.lobby.setConnected(client.sessionId, true);
    this.broadcastLobby();
  }

  /** Chủ động rời phòng. */
  onLeave(client: Client): void {
    if (!this.lobby.players.has(client.sessionId)) return;
    this.lobby.removePlayer(client.sessionId);
    this.broadcastLobby();
  }

  private broadcastLobby(): void {
    for (const client of this.clients) {
      client.send(ServerMsg.Lobby, this.lobby.viewFor(client.sessionId));
    }
  }

  private sendError(client: Client, code: ErrorPayload["code"]): void {
    client.send(ServerMsg.Error, { code } satisfies ErrorPayload);
  }
}
