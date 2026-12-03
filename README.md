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
| `shared/src/cards/` | Cube 180 lá. Hiệu ứng ghép từ khối, chữ trên bài tự sinh bằng tiếng Việt và tiếng Anh |
| `docs/cards/` | Danh sách lá xuất ra để đọc (`cards.vi.md`, `cards.en.md`) và cho máy (`cards.json`). Tạo lại: `npm run cards:export -w server` |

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
- [x] Bộ bài: đủ 180 lá dạng dữ liệu (80 quái, 20 Fusion, 50 Spell, 30 Trap)
- [x] M2: draft online (Draft and Pass, Open Pack, Back Draft) và xếp deck 30 lá
- [ ] M3: bàn đấu tự động (phần 1 xong: bộ luật trên máy chủ; còn giao diện bàn chơi)
- [ ] M4: luật battle royale và đủ bộ bài
- [ ] M5: chơi thử với bạn bè
