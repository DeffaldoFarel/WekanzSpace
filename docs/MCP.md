# Roadmap MCP WekanzSpace

Disusun 25 Desember 2026. MCP adalah cara standar supaya agen AI, misalnya Claude, bisa membaca dan mengubah isi WekanzSpace atas nama pemiliknya.

## Tujuan

Pemilik cukup meminta dengan kalimat biasa, misalnya:

- "Tagihan apa yang belum kubayar bulan ini?"
- "Catat pengingat pajak motor tanggal 4 Januari."
- "Buatkan halaman ringkasan investasi dengan grafik per bulan."

Agen bekerja pada data yang sama dengan aplikasinya, dan jawabannya sama dengan yang tampil di layar.

## Modal yang sudah ada

| Bagian | Keadaan |
| --- | --- |
| Tabel, rumus, ringkasan, pivot, grafik, dan pembaca blok | ✅ Sudah dicoba: termuat di Node tanpa browser, jadi bisa dipakai ulang apa adanya |
| Simpan data, isi halaman, dan tombol (`databases.ts`, `documents.ts`, `buttons.ts`) | ✅ Berjalan di Node dengan kunci API pribadi, dan diuji di `e2e/headless.spec.ts` |
| Isi halaman ke Markdown dan sebaliknya | ✅ Pengubah buatan sendiri tanpa DOM: `markdown-text.ts`, `markdown-page.ts`, dan `markdown-merge.ts` |
| Server MCP dashboard lama | ✅ Halaman login, izin, cabut akses, pembatas laju, dan antrean tulis bisa dicontoh |
| Kunci API BaseForge | ✅ Kunci pribadi sudah dipasang di VPS sejak 25 Desember 2026 |

## Keputusan rancangan

1. **Alat umum, bukan alat per tabel.** Dashboard lama punya 66 alat karena tiap jenis data punya alat sendiri. Di WekanzSpace semuanya halaman dan tabel, jadi sekitar 20 alat cukup, dan tabel baru langsung bisa dipakai agen tanpa menulis kode.
2. **Memakai mesin yang sama dengan aplikasinya.** Rumus, filter, dan aturan tidak ditulis ulang, supaya angkanya tidak pernah berbeda. Servernya ada di folder `mcp/` di repo ini.
3. **Syarat ditulis dengan rumus WekanzSpace**, misalnya `[Status] = "Unpaid" and [Amount] > 100000`. Agen tidak perlu mempelajari bahasa filter baru.
4. **Aturan akses BaseForge tetap berlaku.** BaseForge perlu fitur baru: kunci API yang bertindak atas nama satu pengguna. Tanpa itu, satu kesalahan di server MCP bisa membuka data pengguna lain.
5. **Tidak ada hapus permanen.** Agen hanya bisa memindahkan ke Trash.
6. **Semua tulisan bisa dikembalikan.** Versi halaman disimpan sebelum agen mengubahnya, dan simpanan yang bertabrakan ditolak, bukan menimpa.
7. **Kunci dihormati.** Halaman dan tabel yang dikunci tidak bisa diubah agen, sama seperti di aplikasi.
8. **Isi halaman adalah data, bukan perintah.** Ini ditegaskan di petunjuk server, supaya tulisan di sebuah halaman tidak bisa menyuruh agen.
9. **Tanpa sesi.** Versi MCP 2026-07-28 menghapus sesi, dan rancangan tanpa sesi juga cocok dengan versi sebelumnya.
10. **Satu proses per pengguna.** Kode aplikasi menyimpan data satu akun di memori, jadi tiap pengguna mendapat prosesnya sendiri. Data antarakun tidak bisa tercampur, dan "hari ini" mengikuti zona waktu pemiliknya.

## Tahapan

Tiap tahap bisa langsung dipakai begitu selesai.

### 1. Fondasi ✅

- Memisahkan bagian simpan data dari browser, tanpa mengubah perilaku aplikasi.
- Mengubah isi halaman ke Markdown dan sebaliknya, termasuk blok buatan sendiri: tabel, tab, sorotan, rumus, tombol, dan kolom.
- Menambah kunci API atas nama pengguna di BaseForge, beserta ujiannya.
- Memilih pustaka: **`@modelcontextprotocol/server` 2.x**.

Selesai bila: semua ujian aplikasi tetap lolos, dan halaman yang diubah ke Markdown lalu dikembalikan tidak kehilangan apa pun.

**Kenapa pustaka 2.x.** Dua server kecil dengan alat yang sama dibuat dengan kedua pustaka, lalu disambungkan dari Claude Code 2.1.351.

| | `sdk` 1.32 | `server` 2.6 |
| --- | --- | --- |
| Protokol yang dipakai Claude Code | 2025-11-25, setelah versi baru ditolak | 2026-07-28 |
| Permintaan sampai daftar alat terbaca | 5 | 2 |
| Klien resmi versi lama dan baru | ✅ | ✅ |

Waktu itu model Claude belum bisa dicoba memanggil alatnya sendiri. Sudah berhasil di tahap 2.

**Bentuk Markdown-nya.** Tiap baris adalah satu blok, isi di dalam blok menjorok satu tab, dan warna ditulis di ujung baris. Markdown biasa buatan agen juga diterima.

```markdown
## Rencana {color="blue"}
<callout icon="💡">
	Bayar sebelum <date value="2026-12-31"/>
</callout>
<database table="…" title="Tagihan"/>
<button label="Bayar" id="…"/>
```

Isi tombol dan halaman ringkasan tidak ditulis di sini, dan dikenali lagi dari ID-nya. Blok yang tidak diubah agen dipakai apa adanya, jadi ID-nya tetap.

### 2. Membaca, di komputer sendiri ✅

Sudah tersambung ke Claude Code dan membaca data di VPS.

| Alat | Kegunaan |
| --- | --- |
| `search` | Cari halaman, baris, dan isi tulisan |
| `list_pages` | Susunan halaman, favorit, atau yang terakhir diubah |
| `read_page` | Isi halaman sebagai Markdown, beserta kolom barisnya |
| `read_table` | Kolom, pilihan, rumus, tombol, dan tampilan sebuah tabel |
| `query_rows` | Baris menurut tampilan atau syarat, dengan urutan dan batas |
| `calculate` | Hitung satu rumus, misalnya total tagihan bulan ini |
| `list_reminders` | Pengingat yang sudah tiba atau akan datang |

Dipakai dulu dari Claude Code di komputer ini; di VPS cukup BaseForge versi terbaru. Hasil panjang dibagi per bagian, karena Claude Code membatasi 25.000 token dan claude.ai sekitar 150.000 karakter per jawaban.

Selesai bila: agen menjawab pertanyaan tentang Finance dan Overview dengan angka yang sama persis dengan halamannya, dan tidak bisa membaca data akun lain.

**Cara memasangnya**

1. `npm run mcp:key` di folder ini. Email dan kata sandi WekanzSpace diketik di terminal, lalu dipilih apakah kuncinya boleh mengubah isi atau hanya membaca. Kuncinya disimpan di `.env.mcp.local`, yang tidak ikut ke git.
2. Jalankan perintah `claude mcp add …` yang ditampilkan di akhir.

Menjalankan langkah 1 lagi akan mengganti kuncinya dan mencabut yang lama. Kunci yang dibuat sebelum tahap 3 hanya bisa membaca, jadi harus diganti dulu supaya agen bisa menulis. Setelah kode aplikasinya berubah, jalankan `npm run mcp:build`.

**Yang sudah diuji** (`e2e/mcp.spec.ts`)

- Total di bawah tabel, grafik, dan rumus di tengah tulisan sama dengan yang tampil di layar.
- Akun lain dicoba dengan ID, judul, pencarian, dan rumus; semuanya ditolak atau kosong. Isi Trash juga tidak terbaca.
- Claude Code 2.1.351 tersambung dalam 0,2 detik. Tabel 2.000 baris dan halaman 1.500 paragraf terbagi menjadi bagian sekitar 40.000 huruf.
- Finance dan Overview di VPS: semua rumus, total, grafik, pivot, dan urutan baris sama dengan layarnya. Kode alatnya dijalankan di browser yang masuk sebagai akun uji.
- Claude memanggil alatnya sendiri dengan akun lain, dan tidak bisa membuka Finance akun uji.

### 3. Menulis ✅

| Alat | Kegunaan |
| --- | --- |
| `create_page` | Halaman baru dari Markdown atau template |
| `edit_page` | Menambah tulisan, atau mengganti bagian tertentu saja |
| `update_page` | Judul, ikon, tempat, lebar, favorit |
| `add_rows` | Menambah baris; isi awal dan aturan tabel ikut berjalan |
| `update_rows` | Mengubah baris yang disebut satu per satu |
| `press_button` | Menekan tombol seperti **Pay** atau **Done** |
| `trash` dan `restore` | Memindahkan ke Trash, dan mengembalikannya |
| `undo` | Mengurungkan satu perubahan dari alat-alat di atas |

- Mengubah banyak baris sekaligus harus dicoba dulu tanpa menyimpan, dan melaporkan berapa baris yang kena.
- Aplikasi yang sedang terbuka ikut memperbarui diri saat agen menulis, lewat realtime BaseForge. Tab dan perangkat lain dengan akun yang sama juga ikut.

Selesai bila: agen bisa mencatat pengingat, check-in kebiasaan, dan pembayaran, semuanya bisa diurungkan, dan perubahannya muncul di aplikasi yang sedang terbuka.

**Cara kerjanya**

- Tiap perubahan ditunggu sampai tersimpan, lalu jawabannya menyebutkan isi sebelum dan sesudahnya, termasuk kolom yang ikut berubah karena aturan tabel.
- `undo` berlaku untuk 100 perubahan terakhir, selama servernya belum dijalankan ulang. Setelah itu masih ada riwayat halaman dan Trash. Sel yang sudah diubah lagi oleh pengguna tidak ikut dikembalikan.
- Mengubah baris dengan syarat hanya menghitung dulu. Baru tersimpan setelah agen menyebutkan jumlah baris yang sama, paling banyak 200 baris.
- Tombol yang bertanya dulu di aplikasi juga bertanya lewat agen. Tombol di tabel yang dikunci tetap berjalan, sama seperti di aplikasi.
- Isian yang tidak cocok dengan kolomnya ditolak beserta pilihan yang ada. Agen belum bisa menambah pilihan baru; itu lewat `update_table` di tahap 5.
- BaseForge menerima 300 permintaan semenit dari satu kunci. Selebihnya ditunggu, jadi perubahan ratusan baris bisa memakan waktu sekitar semenit.

**Yang sudah diuji** (`e2e/mcp-write.spec.ts` dan `e2e/live.spec.ts`)

- Pengingat, check-in, dan pembayaran dicatat lalu diurungkan, sementara browser yang terbuka mengikuti tanpa dimuat ulang.
- Tabel dan halaman yang dikunci, kunci yang hanya bisa membaca, dan akun lain: semua alat ditolak dan isinya tidak berubah.
- Halaman yang ditulis lagi oleh pengguna tidak tertimpa saat agen mengurungkan perubahannya.
- 200 baris diubah lalu diurungkan, sampai melewati batas permintaan server. Ini dicoba sekali dengan tangan, tidak ikut di kedua berkas itu karena makan waktu semenit.

### 4. Login dan pemasangan di VPS ✅

BaseForge dan servernya berjalan di VPS sejak 25 Desember 2026, di `https://space.wekanz.id/mcp`. Pemiliknya sudah mencoba membaca dan menulis lewat claude.ai, memakainya dari ponsel, dan memutusnya dari Settings.

- Login dan izin lewat browser, meniru dashboard lama, dengan pilihan **hanya membaca** atau **membaca dan menulis**.
- Pendaftaran aplikasi lewat CIMD, dan cara lama (DCR) sebagai cadangan karena sudah ditinggalkan di MCP 2026-07-28.
- Halaman **Connected apps** di Settings: melihat, mencabut, dan membaca catatan apa saja yang diubah tiap agen.
- Bisa membatasi agen ke halaman tertentu, misalnya semua kecuali Finance.

Selesai bila: Claude di web, desktop, dan ponsel bisa tersambung dengan akun masing-masing, dan akses yang dicabut langsung mati.

**Cara kerjanya**

- `mcp/http.ts` adalah gerbangnya: melayani login, menukar token, lalu meneruskan pesan MCP. Isi akun tidak pernah dibuka di proses ini.
- Tiap aplikasi yang tersambung mendapat **satu kunci API pribadi** di BaseForge dan satu proses sendiri (`mcp/worker.ts`). Prosesnya dimatikan setelah 30 menit tidak dipakai, paling banyak delapan sekaligus. `undo` berlaku selama prosesnya hidup.
- Mencabut akses berarti mencabut kuncinya, jadi tidak ada jeda. Ganti kata sandi mencabut semuanya.
- Gerbang hanya menyimpan hash tokennya. Kunci API-nya dienkripsi dengan token yang dipegang aplikasinya, jadi berkas datanya saja tidak bisa membuka akun siapa pun. Kata sandi hanya diingat selama halaman izinnya terbuka.
- Akses berakhir setelah 60 hari tidak dipakai. Kuncinya masih terlihat di Connected apps sampai pemiliknya menyambungkan aplikasi lagi atau memutusnya sendiri.
- Batas halaman (`mcp/guard.ts`) disaring di setiap permintaan ke BaseForge. Bagi agen, halaman yang tidak boleh dipakai tidak ada: tidak di pencarian, rumus, relasi, pengingat, maupun Trash. Batas dari Settings berlaku di pemanggilan alat berikutnya, juga untuk Claude Code di komputer sendiri.
- Halaman yang berisi halaman tersembunyi tidak bisa dibuang agen, karena yang di dalamnya akan ikut terbuang.
- Yang dicatat hanya perubahan, bukan pembacaan. Catatannya disimpan 90 hari.
- Akun dengan verifikasi dua langkah belum bisa menyambungkan aplikasi, sama seperti belum bisa masuk ke WekanzSpace.

**Yang sudah diuji** (`e2e/mcp-http.spec.ts`, `e2e/mcp-limits.spec.ts`, dan `mcp/gateway/*.test.ts`)

- Klien MCP resmi mendaftar, login di browser, memilih izin dan halaman, lalu membaca dan menulis. Settings mencatat perubahannya dan memutusnya saat itu juga.
- Dua akun lewat gerbang yang sama tidak bercampur, juga saat dipakai bersamaan.
- Kode curian, alamat kembali palsu, permintaan milik browser lain, dan token yang dipakai ulang semuanya ditolak.
- Halaman tersembunyi dicoba lewat ID di semua alat, lewat relasi, rumus, synced block, favorit, dan pengingat.
- Keterangan aplikasi Claude Code yang asli terbaca lewat CIMD. Konektor claude.ai juga mendaftar lewat CIMD, dan jawabannya sama dengan server lokal saat dicoba dari aplikasi desktop.

**Memasangnya di VPS**

1. Arahkan alamat barunya ke VPS (record A).
2. Pasang BaseForge yang punya `auth/api-keys/current`, lalu jalankan `npm run connect` untuk menambah koleksi `agent_access` dan `agent_changes`.
3. `npm run mcp:build`, lalu salin `dist-mcp/` ke `~/wekanzspace-mcp/` di VPS. Tidak perlu `node_modules`. Versi berikutnya dipasang bersama websitenya lewat `npm run deploy`.
4. Isi `~/wekanzspace-mcp/.env`:

   ```
   PORT=5121
   PUBLIC_URL=https://space.wekanz.id
   BASEFORGE_URL=http://127.0.0.1:5100
   BASEFORGE_PROJECT=…
   DATA_DIR=/home/ubuntu/wekanzspace-mcp/data
   ```

5. Pasang `deploy/wekanzspace-mcp.service` dan `deploy/Caddyfile`. `/etc/caddy/Caddyfile` di VPS dikunci dengan `chattr +i`: buka dengan `chattr -i`, lalu kunci kembali.
6. Di Claude, tambahkan konektor dengan alamat `https://space.wekanz.id/mcp`.

### 5. Membangun ✅

Sudah diuji di komputer ini, dan terpasang di VPS sejak 25 Desember 2026. Aplikasi yang sudah tersambung sebelum itu perlu memuat ulang daftar alatnya.

| Alat | Kegunaan |
| --- | --- |
| `create_table` | Tabel baru beserta kolom, relasi, dan rumusnya |
| `update_table` | Menambah, mengubah, dan menata kolom, tombol, dan aturan |
| `set_view` | Membuat atau mengubah tampilan, termasuk grafik dan pivot |
| `check_formula` | Memeriksa rumus sebelum disimpan, juga yang membaca kontrol di halaman, dan menjelaskan fungsinya beserta contoh |

Selesai bila: agen bisa membuat ulang halaman seperti Finance dari permintaan biasa. Tahap ini juga yang membuat **migrasi ke akun asli** mudah diulang, karena agen bisa membaca dashboard lama dan menulis ke WekanzSpace tanpa skrip sementara.

**Cara kerjanya**

- Kolom, tampilan, dan tabel disebut dengan nama. Rumus dan syarat ditulis seperti di aplikasi, dan `read_table` menampilkan semuanya dalam bentuk yang sama.
- Semua perubahan dicoba dulu di salinan susunannya, termasuk di tabel lain yang ikut berubah. Bila ada kolom, rumus, atau tombol yang akan rusak, tidak ada yang disimpan dan jawabannya menyebutkan apa yang salah.
- Yang akan mengosongkan sel, misalnya membuang kolom atau mengganti jenisnya, hanya dihitung dulu. Baru tersimpan setelah agen menyebutkan jumlah sel yang sama.
- `undo` mengembalikan susunannya, beserta isi kolom yang dibuang atau diganti jenisnya. Yang diubah pengguna setelah itu tetap.
- Syarat sederhana disimpan sebagai filter biasa, jadi masih bisa diubah lewat pilihan di aplikasi. Selebihnya menjadi filter rumus.
- Tanggal yang mengikuti hari ini ditulis `within([Due], "last 7 days")`, sebuah rentang `within([Amount], 10, 20)`, dan beberapa pilihan `[Status] = "Unpaid" or [Status] = "Late"`. Ketiganya juga menjadi filter biasa.
- Tabel yang dikunci tidak bisa diubah susunannya, juga lewat kolom balik dari tabel lain.

**Yang masih lewat aplikasi:** mengarahkan relasi ke tabel lain, dan mengganti jenis kolom yang isinya lebih dari 200 baris. Seperti di aplikasi, rumus di tengah tulisan yang memakai kolom yang dibuang tidak diperiksa lebih dulu.

**Yang sudah diuji** (`e2e/mcp-build.spec.ts`, `e2e/mcp-limits.spec.ts`, dan `mcp/*.test.ts`)

- Halaman seperti Finance dibuat dari nol hanya dengan alat ini: tagihan dan pembayaran yang saling terhubung, ringkasan, status, tombol **Pay**, grafik, pivot, dan total di tengah tulisan. Angka dan tombolnya diperiksa di browser.
- Susunan tabel diubah lalu diurungkan, sementara pengguna mengganti nama kolom di antaranya.
- Sekitar 30 permintaan yang salah ditolak, dan susunannya tidak berubah.
- Agen yang dibatasi tidak bisa membuat, mengubah, atau menghubungkan tabel di luar batasnya.

- Dari permintaan "buatkan halaman servis motor", Claude membuat sendiri tabel, tombol, pengingat, grafik, dan halamannya di akun uji.

### 6. Pelengkap ✅

Sudah diuji di komputer ini, dan terpasang di VPS sejak 25 Desember 2026. Aplikasi yang sudah tersambung sebelum itu perlu memuat ulang daftar alatnya.

| Alat | Kegunaan |
| --- | --- |
| `read_file` | Melihat gambar, atau membaca tulisan di PDF dan file teks |
| `add_file` | Menambah file ke akhir halaman atau ke kolom file sebuah baris |
| `page_history` | Daftar versi lama sebuah halaman, atau isi salah satunya |
| `restore_version` | Mengembalikan tulisan halaman ke versi lama |

Perintah siap pakai yang dipilih penggunanya sendiri: `morning_brief`, `weekly_review`, `record`, `build_tracker`, dan `tidy_page`. Di Claude Code ditulis `/mcp__wekanzspace__morning_brief`.

**Cara kerjanya**

- Gambar yang terlalu besar untuk satu jawaban dikecilkan oleh BaseForge. BaseForge yang belum mengenal `format=jpeg` tetap bisa dipakai, tetapi gambar PNG dan WebP jadi lebih kecil dan kurang jelas.
- File baru berasal dari alamat https umum, dari tulisan agennya sendiri, atau dari komputer pengguna. Yang terakhir hanya ada di server lokal, dan hanya untuk dokumen dan media di luar folder tersembunyi.
- Alamat di dalam jaringan server ditolak, juga setelah dialihkan (`mcp/download.ts`).
- Mengunduh dari alamat berarti menghubungi server orang lain. Karena itu `add_file` ditandai menjangkau dunia luar, dan petunjuknya melarang memakai alamat yang disuruh oleh isi halaman.
- Gambar yang ditempel dari internet hanya tersimpan alamatnya. `read_file` membukanya hanya bila alamat itu memang tampil di halaman yang boleh dilihat agennya, lalu mengecilkannya sendiri (`mcp/shrink.ts`).
- Memulihkan versi menyimpan isi yang sekarang ke riwayat dulu, dan bisa diurungkan. Tabel yang tampil di versi itu tetapi ada di Trash hanya disebutkan, tidak ikut dikembalikan.

**Yang masih lewat aplikasi:** file yang dilampirkan di percakapan, karena Claude baru meneruskannya ke konektor yang terdaftar di direktorinya; dan menghapus file dari kolomnya selain dengan `undo`. PDF hasil pindai, dokumen Word, dan Excel belum bisa dibaca.

**Yang sudah diuji** (`e2e/mcp-files.spec.ts`, `e2e/mcp-limits.spec.ts`, dan `mcp/*.test.ts`)

- Gambar dan file yang ditambahkan agen tampil di halaman yang sedang terbuka, lalu diurungkan tanpa menghapus file lain yang ditambahkan setelahnya.
- Halaman yang dikunci, kunci yang hanya bisa membaca, akun lain, dan halaman di luar batas agennya ditolak.
- Foto struk yang ditempel dari internet terbaca lewat claude.ai di akun uji.

### 7. Otomasi, template, tombol, dan kontrol

Sudah diuji di komputer ini, belum terpasang di VPS. Setelah dipasang, aplikasi yang sudah tersambung perlu memuat ulang daftar alatnya.

| Alat | Kegunaan |
| --- | --- |
| `set_row_template` | Template baris, dan baris yang berulang darinya |
| `set_schedule` | Langkah yang berjalan pada waktunya, juga saat aplikasinya tertutup |
| `set_button` | Yang dikerjakan sebuah tombol di halaman |
| `duplicate` | Menyalin halaman, tabel, baris, kolom, atau tampilan |

Alat yang sudah ada juga bertambah kemampuannya:

- `create_page` dan `update_page`: sampul, ikon garis seperti `wallet blue`, dan menjadikan halaman sebagai template.
- `create_page` dan `edit_page`: kontrol di tengah tulisan, dengan nama tabel, kolom, dan baris di tempat ID-nya (`mcp/controls.ts`).
- `create_table` dan `update_table`: `names_rows`, yaitu Set as display column, dan `note`, yaitu keterangan kolom.
- `create_table` dan `update_table`: jenis status, email, dan phone; `display` untuk format tanggal, angka, dan wujud sel lainnya; `sort_options`; serta `one_row` dan kolom balik untuk relasi yang sudah ada.
- `set_view`: susunan kartu, tempat membuka baris, dan jumlah yang dimuat di galeri.
- `create_page` dan `edit_page`: petunjuknya mencontohkan kolom berdampingan dan tab, beserta kapan memakainya. Contohnya diuji apa adanya di `e2e/mcp-layout.spec.ts`.
- `add_file`: gambar sebagai sampul atau ikon halaman.
- `set_view`: bagian yang disembunyikan (`hide`), tinggi nama kolom, tombol buka baris yang selalu terlihat, letak tab (`after`), serta warna dan penggeseran di linimasa.
- `create_page` dan `update_page`: huruf, tulisan kecil, dan kerangka judul di samping.
- `update_table`: `row_page_order`, urutan kolom di halaman barisnya.
- `update_rows`: isi kolom file adalah file yang tetap ada, jadi yang tidak disebut dibuang dari selnya.
- `create_page` dan `edit_page`: `<synced>` membuat synced block baru, dan `<dashboard>` berisi kartu-kartunya. Synced block yang tidak boleh dilihat agennya tidak bisa ditampilkan di halaman lain.
- `read_page`: tombol di halaman beserta langkahnya.

**Cara kerjanya**

- Langkah tombol di kolom, di halaman, dan di jadwal dibaca oleh kode yang sama (`mcp/steps.ts`). Yang tidak bisa dipakai di suatu tempat ditolak dengan alasannya.
- Izin Run in the background tetap hanya bisa diberikan penggunanya. Agen diminta memberi tahu bila belum menyala.
- Jadwal berjalan dengan akses penuh, juga bila agen yang membuatnya dibatasi. Karena itu agen yang dibatasi tidak bisa menjadwalkan tombol yang memakai tabel di luar batasnya, atau menyalin halaman yang di dalamnya ada halaman tersembunyi. Pemeriksaannya saat jadwal disimpan, bukan saat berjalan.

**Yang sudah diuji:** `e2e/mcp-automate.spec.ts`, `e2e/mcp-limits.spec.ts`, dan `e2e/mcp-files.spec.ts`.

## Yang sengaja tidak dibuat

- Hapus permanen, mengganti kata sandi, dan mengubah akun.
- Membuka kunci halaman atau tabel, dan menyalakan Run in the background. Di halaman yang hanya tulisannya dikunci, tombol dan tabelnya tetap bisa dipakai agen.
- Komentar, tim, dan agen bawaan seperti di Notion. Notion punya lebih dari 60 alat, dan banyak di antaranya untuk hal itu.
- Alat khusus per jenis data, seperti "tambah tagihan". Tabel dan tombol sudah mencukupi.

## Yang dibutuhkan dari pemilik

- **Tahap 4:** satu alamat baru yang mengarah ke VPS, dan izin memasang server MCP di sana.
- **Tahap 4:** kata sandi akun yang kuat, karena akunnya jadi bisa dibuka dari luar lewat agen.

## Sumber

- MCP: [perubahan versi 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- Claude: [batas dan cara menyambung](https://claude.com/docs/connectors/building), [login](https://claude.com/docs/connectors/building/authentication)
- Notion: [daftar alat](https://developers.notion.com/guides/mcp/mcp-supported-tools)
- Superhuman Docs: [MCP masih beta](https://help.coda.io/hc/en-us/articles/44722661982989). Daftar alatnya belum berhasil dibaca.

## Jadwal di server

Gerbang MCP juga menjalankan jadwal, karena di sana mesin tombol, rumus, dan aturan aplikasinya sudah bisa dipakai di luar browser.

- **Menyalakannya:** websitenya membuat kunci API bernama "Schedules" dengan password penggunanya, lalu menyerahkannya ke `/oauth/schedules`. Password tidak sampai ke gerbang. Izinnya diminta sekali, saat otomasi berjadwal atau baris berulang pertama disimpan; mematikannya di Settings, bagian Run in the background, beserta catatan perubahannya. Mengganti password mencabut kunci itu, lalu websitenya langsung membuat yang baru.
- **Menyimpan kuncinya:** terkunci di `connections.db`, dengan rahasia di berkas terpisah `schedules.key` di `DATA_DIR`. Berbeda dengan kunci milik agen, yang ini harus bisa dibuka tanpa penggunanya. Siapa pun yang memegang kedua berkas itu bisa membuka akunnya, jadi jangan disalin bersama.
- **Tiap menit:** gerbang hanya membaca pengaturan tabel yang punya jadwal. Bila ada yang sudah waktunya, `scheduler.js` dinyalakan untuk akun itu dengan zona waktu pemiliknya, lalu berhenti lagi.
- **Sekali untuk tiap waktu:** jadwal ditandai sebelum dijalankan. Bila server sempat mati, yang terlewat dijalankan sekali saja. Yang terlewat selama jadwal dimatikan tidak disusul.
- **Yang tidak bisa dijadwalkan:** aksi yang butuh layar, yaitu membuka tautan atau baris, menyalin teks, mengekspor, dan mengisi kontrol.

Jadwalnya disimpan di `automations.schedules` pada tabelnya, jadi tidak ada koleksi baru. Agen membacanya lewat `read_table` dan menulisnya lewat `set_schedule`. Ujinya di `e2e/schedules.spec.ts`.

## Pengingat di ponsel

Gerbang yang sama mengirim pengingat ke aplikasi Android lewat Firebase Cloud Messaging (FCM), dengan izin yang sama dengan jadwal di atas.

- **Mendaftarkan ponsel:** aplikasinya meminta alamat (FID) ke Google setelah pengingat dinyalakan di Settings, lalu websitenya menyerahkannya ke `/oauth/devices`. Diserahkan lagi setiap aplikasinya dibuka, dan dihapus saat dimatikan atau logout. Yang 270 hari tidak dibuka dilupakan.
- **Tiap menit:** gerbang hanya menanyakan perubahan terakhir di `pages`, `databases`, dan `page_properties`. Bila ada, `upcoming.js` membuka akunnya sekali dan menghitung pengingat sehari ke depan, dengan mesin yang sama dengan daftar di sidebar.
- **Sekali untuk tiap pengingat:** `reminded` di `connections.db` mencatat sampai kapan yang sudah dikirim. Yang terlewat saat server mati menyusul, paling lama sehari.
- **Yang lewat Google:** judul halaman, tanggalnya, dan alamat halamannya. Isi halaman tidak ikut.
- **Tanpa jam:** dikirim pukul 9 pagi.

Kuncinya, akun layanan proyek Firebase, ada di server sebagai `~/wekanzspace-mcp/fcm-key.json` (hak akses 600). Letaknya bisa diganti dengan `FCM_KEY` di `.env`. Tanpa berkas itu gerbangnya tetap berjalan, hanya tanpa pengingat di ponsel.

Untuk membangun aplikasinya, simpan `google-services.json` dari Firebase di `src-tauri/gen/android/app/`, lalu `npm run android:build`. Berkas itu tidak ikut ke Git. Ujinya di `e2e/phone-reminders.spec.ts`, dengan server Google tiruan.
