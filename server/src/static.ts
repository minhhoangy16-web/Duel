// Phục vụ trang web đã build (client/dist) từ chính máy chủ trò chơi, để chỉ cần 1 dịch vụ khi đưa lên mạng.
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const DIST = resolve(import.meta.dirname, "../../client/dist");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

export const hasClientBuild = () => existsSync(join(DIST, "index.html"));

/** Middleware kiểu express: trả file tĩnh, đường dẫn lạ thì trả index.html. */
export function serveClient(req: IncomingMessage, res: ServerResponse, next: () => void) {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (path.startsWith("/matchmake")) return next();
  let file = normalize(join(DIST, path));
  if (!file.startsWith(DIST)) return next();
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  const ext = extname(file);
  res.setHeader("Content-Type", TYPES[ext] ?? "application/octet-stream");
  // File trong /assets có mã băm trong tên nên lưu đệm lâu được; ảnh lá bài (/cards) có số phiên bản
  // trong đường dẫn (?v=...) nên cũng lưu đệm lâu được; index.html thì không.
  const longCache = path.startsWith("/assets/") || path.startsWith("/cards/") || path.startsWith("/packs/");
  res.setHeader("Cache-Control", longCache ? "public, max-age=31536000, immutable" : "no-cache");
  res.end(req.method === "HEAD" ? undefined : readFileSync(file));
}
