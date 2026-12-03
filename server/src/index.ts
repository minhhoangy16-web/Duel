// Điểm khởi động máy chủ trận đấu.
import { defineRoom, defineServer } from "colyseus";
import { ROOM_NAME } from "@duel/shared";
import { DuelRoom } from "./DuelRoom.ts";
import { hasClientBuild, serveClient } from "./static.ts";

const port = Number(process.env.PORT ?? 2567);

const server = defineServer({
  rooms: {
    [ROOM_NAME]: defineRoom(DuelRoom),
  },
  // Nếu đã build trang web (npm run build) thì máy chủ phục vụ luôn trang web.
  express: hasClientBuild() ? (app) => void app.use(serveClient) : undefined,
});

server.listen(port).then(() => {
  console.log(`Máy chủ Duel đang chạy ở cổng ${port}`);
});
