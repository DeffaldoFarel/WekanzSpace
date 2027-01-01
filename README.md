# WekanzSpace

Aplikasi catatan ala Notion: halaman bertingkat, editor blok, tabel (juga sebagai kanban, kalender, linimasa, daftar, galeri, dan grafik),
relasi, rumus, otomatisasi, halaman ringkasan, tautan antar halaman, pencarian, impor dari CSV dan Excel, serta ekspor ke Markdown dan CSV.
Frontend React + Vite, backend [BaseForge](https://github.com/DeffaldoFarel/WekanzBaseForge).

## Menjalankan di komputer sendiri

Websitenya berjalan di komputer ini, datanya di BaseForge online.

```bash
npm install
npm run connect  # sekali saja, dan lagi setiap kali isi backend/ berubah
npm run dev
```

Buka http://localhost:5173. `npm run connect` menanyakan alamat BaseForge dan akun adminnya, menyiapkan proyek,
koleksi, dan fungsinya, lalu menyalakan cadangan harian databasenya. Lampiran tidak ikut dicadangkan. Alamatnya diingat di
`.env.online.local`; kata sandi admin tidak disimpan. Permintaan ke server diteruskan oleh Vite, jadi alamat
localhost tidak perlu diizinkan di BaseForge.

### Tanpa BaseForge online

`npm run dev:local` menyalakan BaseForge sendiri di port 5120 dan websitenya di http://localhost:5273, serta mengikuti
perubahan di `backend/`. Datanya ada di `.baseforge/`. Perlu repo BaseForge di folder sebelah (`../WekanzBaseForge`)
yang sudah di-`npm install`; bila lokasinya lain, isi variabel `BASEFORGE_DIR`.

Email tidak benar-benar dikirim saat lokal; isinya masuk kotak keluar BaseForge.

## Tes

```bash
npm test          # logika inti
npm run test:e2e  # alur lengkap di Chrome
```

Uji di Chrome tidak pernah memakai BaseForge online. Yang dipakai adalah server `npm run dev:local` yang sedang
menyala, atau dinyalakan dulu. Hampir semuanya masuk dengan satu akun dari `.baseforge/test-account.json`
(`email` dan `password`, dibuat otomatis bila belum ada; boleh diisi akun sendiri). Uji hanya melihat dan menghapus halaman buatannya sendiri. Uji yang
mengubah akun atau butuh pengguna lain memakai akun sekali pakai `uji-…@example.com`.

Tanpa Chrome, pakai Edge dengan `PW_CHANNEL=msedge`.

## Memasang websitenya secara online

1. `npm run connect` seperti di atas. Alamat dan ID proyeknya ada di `.env.online.local`.
2. Isi `.env.production.local` mengikuti `.env.example`, dengan alamat websitenya sendiri.
3. Di server, buat `/var/www/space` milik pengguna SSH-nya, dan pasang `deploy/Caddyfile`. Caddy meneruskan `/api`
   ke BaseForge di server yang sama, jadi `CORS_ALLOWED_ORIGINS` tidak perlu diubah.
4. Pasang server MCP-nya seperti di [docs/MCP.md](docs/MCP.md), lalu `npm run deploy -- minor`.

### Versi baru

```bash
npm run deploy            # perbaikan: 0.1.0 menjadi 0.1.1
npm run deploy -- minor   # fitur baru: 0.1.1 menjadi 0.2.0
```

Tulis dulu catatannya di `src/releases.json`, tanpa tanggal; isinya tampil di halaman What’s new. Fitur baru tanpa
catatan tidak dipasang, perbaikan boleh. Tanggalnya diisi saat dipasang.

Perintah ini menjalankan semua uji, menaikkan nomor versi, lalu memasang website dan server MCP sekaligus. Bila versi
barunya tidak menyala, versi sebelumnya dikembalikan dan nomornya tidak jadi naik. Setelah berhasil, versinya
di-commit dan diberi tag; mengirimnya ke GitHub tetap dilakukan sendiri. Tab yang masih terbuka ditawari memuat ulang.
Koleksi dan fungsi di `backend/` tidak ikut; untuk itu jalankan `npm run connect`.

Email lupa kata sandi dan verifikasi baru terkirim setelah SMTP diatur di BaseForge. Supaya tautannya kembali ke
website ini, tambahkan alamatnya ke `AUTH_REDIRECT_ORIGINS`.

## Aplikasi desktop (Windows)

Aplikasinya dibuat dengan [Tauri](https://v2.tauri.app) dan membuka websitenya di jendela sendiri. Jadi `npm run deploy`
langsung berlaku di sini juga; installer baru hanya dibuat bila isi `src-tauri/` berubah.

```bash
npm run desktop:build  # installer di src-tauri/target/release/bundle/nsis/
npm run desktop        # versi uji, perubahannya langsung terlihat
```

Butuh [Rust dan Visual Studio Build Tools](https://v2.tauri.app/start/prerequisites/). Versi uji menyalakan
`npm run dev` dan membukanya di aplikasi "WekanzSpace Dev", terpisah dari aplikasi yang terpasang, tetapi datanya sama-sama
di BaseForge online. Perubahan di `src/` langsung tampil; perubahan di `src-tauri/` membuka ulang aplikasinya sendiri.
Hentikan dulu `npm run dev` yang sedang menyala.

Untuk melihat tampilan ponsel tanpa emulator, pilih "Open phone view" di menu ikon tray versi uji, atau jalankan
`npm run desktop:phone` selama versi uji menyala. Klik menjadi sentuhan, dan Esc menggantikan tombol kembali. Papan ketik layar tidak ditiru; pendekkan jendelanya untuk menirunya.

- Alamat websitenya ada di `src-tauri/tauri.conf.json`, begitu juga nomor versi aplikasinya. Nomor itu
  terpisah dari versi websitenya.
- Tombol X menyembunyikan jendelanya ke tray. `Ctrl+Alt+W` menampilkan dan menyembunyikannya dari aplikasi mana pun, dan
  Quit ada di menu ikon tray.
- Tautan ke luar dibuka di browser. File yang diunduh masuk ke folder Downloads, lalu foldernya ditampilkan.
- Websitenya tidak diberi izin memakai perintah Tauri (`capabilities` kosong). Biarkan begitu kecuali memang perlu.

## Aplikasi Android

Isinya sama: website yang dibuka di layarnya sendiri, jadi deploy website langsung berlaku. APK baru hanya dibuat bila
isi `src-tauri/` berubah.

```
npm run android:build  # APK di src-tauri/gen/android/app/build/outputs/apk/universal/release/
```

- Butuh JDK 21, Android SDK beserta NDK, dan target Rust `aarch64-linux-android`.
- Naikkan `version` di `src-tauri/tauri.conf.json` setiap kali membuat APK baru.
- Pengingat di ponsel butuh `google-services.json` dari Firebase; lihat [docs/MCP.md](docs/MCP.md#pengingat-di-ponsel).
- APK-nya ditandatangani dengan kunci debug komputer ini. Dari komputer lain, aplikasinya harus dipasang ulang.

## Peta kode

| Tempat                                                   | Isi                                                                                                                                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/schema.mjs`                                     | Koleksi dan aturan aksesnya                                                                                                                                                  |
| `src/lib/auto-saver.ts`                                  | Simpan otomatis, coba lagi, deteksi konflik                                                                                                                                  |
| `src/lib/documents.ts`                                   | Isi halaman, cadangan di perangkat, file                                                                                                                                     |
| `src/lib/history.ts`                                     | Riwayat halaman: kapan dicatat, maksimal 100 versi                                                                                                                           |
| `src/lib/pages.ts`, `page-tree.ts`                       | Daftar halaman, urutan, dan pemindahan                                                                                                                                       |
| `src/lib/databases.ts`                                   | Tabel dan isi selnya; tiap baris adalah halaman biasa di bawah halaman tabelnya                                                                                              |
| `src/lib/table.ts`                                       | Jenis kolom dan penggantiannya, filter, pencarian, urutan, dan perubahan susunan tabel                                                                                       |
| `src/lib/grid.ts`                                        | Papan ketik di dalam tabel: panah berpindah sel                                                                                                                              |
| `src/lib/row-panel.ts`                                   | Membuka baris di panel samping, dengan ID-nya di alamat (`?row=…`)                                                                                                           |
| `src/lib/tables.ts`                                      | Menghitung relasi, ringkasan, dan rumus sebelum tabelnya ditampilkan atau diekspor                                                                                           |
| `src/lib/formula.ts`                                     | Bahasa rumus: membaca, memeriksa jenis, dan daftar fungsinya                                                                                                                 |
| `src/lib/summary.ts`                                     | Hitungan atas satu kolom, untuk ringkasan dan bagian bawah tabel                                                                                                             |
| `src/lib/buttons.ts`                                     | Menekan tombol: langkah-langkahnya dan cara mengurungkannya                                                                                                                  |
| `src/lib/date-ranges.ts`                                 | Rentang tanggal yang mengikuti hari ini, untuk filter, kontrol, dan rumus                                                                                                    |
| `src/lib/undo.ts`                                        | Riwayat Undo/Redo halaman yang terbuka, untuk tulisan dan tabelnya sekaligus                                                                                                 |
| `src/lib/button-steps.ts`                                | Pengaturan tombol, termasuk yang disimpan di blok halaman                                                                                                                    |
| `src/lib/automation.ts`                                  | Hitungan untuk tombol, aturan, baris berulang, dan pengingat                                                                                                                 |
| `src/lib/rule-runner.ts`                                 | Langkah aturan setelah barisnya tersimpan, di aplikasi dan di server MCP                                                                                                     |
| `src/lib/chart-image.ts`                                 | Grafik disimpan sebagai gambar PNG                                                                                                                                           |
| `src/lib/chart.ts`                                       | Isi dan sumbu grafik, serta rentang waktu linimasa                                                                                                                           |
| `src/lib/dashboard.ts`                                   | Susunan kartu di halaman ringkasan                                                                                                                                           |
| `src/lib/calendar.ts`                                    | Hitungan hari dan bulan, serta bentuk isi sel tanggal                                                                                                                        |
| `src/lib/snapshot.ts`                                    | Membaca halaman beserta seluruh isinya, untuk ekspor dan duplikat                                                                                                            |
| `src/lib/export-files.ts`, `export.ts`                   | Susunan file ekspor, lalu pembuatan ZIP                                                                                                                                      |
| `src/lib/copy-pages.ts`                                  | Duplikat halaman, termasuk file dan tautan di dalamnya                                                                                                                       |
| `src/lib/blocks.ts`                                      | Mencari dan mengganti file, tautan, dan tabel di isi editor                                                                                                                  |
| `src/lib/templates.ts`                                   | Template bawaan, halaman dan baris baru dari template, dan baris berulang                                                                                                    |
| `src/lib/text-dates.ts`, `text-reminders.ts`             | Tanggal `@` di tengah tulisan, dan pengingatnya yang disalin ke halamannya                                                                                                   |
| `src/lib/synced.ts`                                      | Synced block: satu isi di halaman tersembunyi, dipakai bersama oleh semua tempatnya                                                                                          |
| `src/lib/move-blocks.ts`                                 | Memindahkan blok ke halaman lain beserta file dan tabelnya                                                                                                                   |
| `src/lib/page-layout.ts`                                 | Lebar, huruf, dan kerangka satu halaman                                                                                                                                      |
| `backend/link-preview.mjs`, `src/lib/link-preview.ts`    | Judul dan gambar sebuah tautan, diambilkan oleh fungsi `link_preview` di BaseForge                                                                                           |
| `src/lib/embeds.ts`                                      | Alamat sematan YouTube, Google Maps, dan layanan lain                                                                                                                        |
| `src/components/editor/`                                 | Skema editor dan blok sendiri: menu `@`, menu blok, kartu tautan dan sematan, kolom berdampingan, tab, synced block, sorotan, daftar isi, tabel di tengah tulisan            |
| `src/components/page-look.tsx`, `emoji-picker.tsx`       | Ikon dan sampul halaman                                                                                                                                                      |
| `src/lib/edit-queue.ts`, `edits.ts`                      | Antrean simpan sel: coba lagi, gabungkan dengan perubahan perangkat lain                                                                                                     |
| `src/components/database/`                               | Tampilan tabel, kanban, kalender, linimasa, daftar, galeri, grafik, formulir, dan kolom di halaman baris                                                                     |
| `mcp/`                                                   | Server MCP supaya agen seperti Claude bisa membaca dan mengubah isinya; cara memasangnya di [docs/MCP.md](docs/MCP.md)                                                       |
| `mcp/http.ts`, `mcp/gateway/`                            | Gerbang MCP di server: login, izin, dan satu proses untuk tiap aplikasi yang tersambung                                                                                      |
| `mcp/guard.ts`, `src/lib/agent-access.ts`                | Halaman yang boleh dipakai tiap agen                                                                                                                                         |
| `src/lib/agents.ts`, `src/components/connected-apps.tsx` | Connected apps di Settings: batas halaman, catatan perubahan, dan memutusnya                                                                                                 |
| `src-tauri/`                                             | Aplikasi desktop: `desktop/window.rs` untuk jendela, tautan, dan unduhan; `desktop/tray.rs` untuk ikon tray dan pintasan; `offline/` tampil saat websitenya tidak terjangkau |
| `src-tauri/src/mobile.rs`, `src-tauri/gen/android/`      | Aplikasi Android. Kode Kotlin-nya mengurus tombol Kembali, file, tautan keluar, dan pemberitahuan                                                                            |
| `src/lib/native-app.ts`, `push.ts`                       | Pesan antara websitenya dan aplikasi Android                                                                                                                                 |
| `mcp/gateway/reminders.ts`, `mcp/upcoming.ts`            | Mengirim pengingat ke ponsel; lihat [docs/MCP.md](docs/MCP.md#pengingat-di-ponsel)                                                                                           |
| `deploy/`                                                | Berkas systemd dan Caddy untuk gerbang MCP di VPS                                                                                                                            |
| `src/lib/live.ts`                                        | Perubahan dari tab, perangkat, atau agen lain langsung tampil, lewat realtime BaseForge                                                                                      |
| `src/lib/reminders.ts`                                   | Semua pengingat yang sudah tiba, untuk tombol lonceng dan server MCP                                                                                                         |
| `src/lib/baseforge.ts`                                   | Sesi login dan perubahan banyak sekaligus dalam transaksi                                                                                                                    |

SDK BaseForge dipasang dari `vendor/` karena versi di npm (0.2.0) belum punya cek versi record,
ganti kata sandi, hapus akun, sesi yang aman antar-tab, dan batch. Server BaseForge-nya juga harus
versi yang punya semuanya, termasuk `POST /api/p/:pid/batch`.

Setelah SDK atau server BaseForge diperbarui, matikan lalu nyalakan lagi `npm run dev:local`.
