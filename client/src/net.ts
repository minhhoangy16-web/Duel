// Kết nối tới máy chủ trận đấu.
import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, type JoinOptions } from "@duel/shared";

const SERVER_URL: string =
  import.meta.env.VITE_SERVER_URL ?? `${location.protocol === "https:" ? "wss" : "ws"}://${location.hostname}:2567`;

const client = new Client(SERVER_URL);
const TOKEN_KEY = "duel.reconnectionToken";

export async function createRoom(options: JoinOptions): Promise<Room> {
  const room = await client.create(ROOM_NAME, options);
  remember(room);
  return room;
}

export async function joinRoom(roomId: string, options: JoinOptions): Promise<Room> {
  const room = await client.joinById(roomId, options);
  remember(room);
  return room;
}

/** Sau khi tải lại trang: thử vào lại đúng chỗ cũ. */
export async function tryReconnect(): Promise<Room | null> {
  const token = sessionStorageGet(TOKEN_KEY);
  if (!token) return null;
  try {
    const room = await client.reconnect(token);
    remember(room);
    return room;
  } catch {
    forget();
    return null;
  }
}

export function forget(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* trình duyệt chặn lưu trữ: bỏ qua */
  }
}

function remember(room: Room): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, room.reconnectionToken);
  } catch {
    /* bỏ qua */
  }
}

function sessionStorageGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
