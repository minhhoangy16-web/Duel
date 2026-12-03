# Duel

Game đấu bài lấy cảm hứng từ Yu-Gi-Oh, chơi cube draft online tối đa 4 người.
Dự án riêng tư, chỉ chơi với bạn bè.

Tài liệu thiết kế:

- [Kế hoạch dự án](https://claude.ai/artifact/CvhX313piicnM1YyPmq5fZ)
- [Luật chơi chính thức](https://claude.ai/artifact/SPpYMcBVjHwMiCfxfDxSL9)
- [Bộ bài: khối hiệu ứng và lá mẫu](https://claude.ai/artifact/TvnTNLs9pvLTfX8vayz22b)
- [Giao diện bàn đấu](https://claude.ai/artifact/RfxgabuHevCrH6CsMSpPtv)

## Cấu trúc

| Thư mục | Là gì |
| --- | --- |
| `shared/` | Kiểu dữ liệu và hằng số dùng chung cho máy chủ và trang web |
| `server/` | Máy chủ trận đấu (Colyseus). Giữ phòng, là "trọng tài" quyết định mọi thứ |
| `client/` | Trang web người chơi mở (React + Vite), có tiếng Việt và tiếng Anh |

## Chạy thử trên máy (dành cho lập trình viên)

Cần Node.js 22 trở lên.

```sh
npm install
npm run dev:server   # máy chủ ở cổng 2567
npm run dev:client   # trang web ở http://localhost:5173
npm test             # kiểm thử tự động
```

Trang web tự tìm máy chủ ở cùng địa chỉ, cổng 2567. Khi đưa lên mạng, đặt biến
`VITE_SERVER_URL` (ví dụ `wss://duel-server.example.com`) lúc build trang web.

## Tiến độ

- [x] M1: phòng chờ tối đa 4 người, link mời, vào lại khi tải lại trang hoặc rớt mạng (giữ chỗ 2 phút)
- [ ] M2: draft online và xếp deck
- [ ] M3: bàn đấu tự động
- [ ] M4: luật battle royale và đủ bộ bài
- [ ] M5: chơi thử với bạn bè
