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
| Simpan data, isi halaman, dan tombol (`databases.ts`, `documents.ts`, `buttons.ts`) | 🟡 Masih terikat ke browser, perlu dipisah |
| Isi halaman ke Markdown dan sebaliknya | 🟡 Butuh DOM. Ada `@blocknote/server-util` (MPL-2.0), tetapi blok buatan sendiri perlu diajarkan |
| Server MCP dashboard lama | ✅ Halaman login, izin, cabut akses, pembatas laju, dan antrean tulis bisa dicontoh |
| Kunci API BaseForge | 🟡 Melewati semua aturan akses, dan dibatasi 300 permintaan per menit |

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

## Tahapan

Tiap tahap bisa langsung dipakai begitu selesai.

### 1. Fondasi (ukuran: sedang)

- Memisahkan bagian simpan data dari browser, tanpa mengubah perilaku aplikasi.
- Mengubah isi halaman ke Markdown dan sebaliknya, termasuk blok buatan sendiri: tabel, tab, sorotan, rumus, tombol, dan kolom.
- Menambah kunci API atas nama pengguna di BaseForge, beserta ujiannya.
- Memilih pustaka: `@modelcontextprotocol/server` 2.x atau `sdk` 1.x yang dipakai dashboard lama, setelah keduanya dicoba dengan Claude.

Selesai bila: semua ujian aplikasi tetap lolos, dan halaman yang diubah ke Markdown lalu dikembalikan tidak kehilangan apa pun.

### 2. Membaca, di komputer sendiri (ukuran: sedang)

| Alat | Kegunaan |
| --- | --- |
| `search` | Cari halaman, baris, dan isi tulisan |
| `list_pages` | Susunan halaman, favorit, atau yang terakhir diubah |
| `read_page` | Isi halaman sebagai Markdown, beserta kolom barisnya |
| `read_table` | Kolom, pilihan, rumus, tombol, dan tampilan sebuah tabel |
| `query_rows` | Baris menurut tampilan atau syarat, dengan urutan dan batas |
| `calculate` | Hitung satu rumus, misalnya total tagihan bulan ini |
| `list_reminders` | Pengingat yang sudah tiba atau akan datang |

Dipakai dulu dari Claude Code di komputer ini, tanpa memasang apa pun di VPS. Hasil panjang dibagi per bagian, karena Claude Code membatasi 25.000 token dan claude.ai sekitar 150.000 karakter per jawaban.

Selesai bila: agen menjawab pertanyaan tentang Finance dan Overview dengan angka yang sama persis dengan halamannya, dan tidak bisa membaca data akun lain.

### 3. Menulis (ukuran: sedang)

| Alat | Kegunaan |
| --- | --- |
| `create_page` | Halaman baru dari Markdown atau template |
| `edit_page` | Menambah tulisan, atau mengganti bagian tertentu saja |
| `update_page` | Judul, ikon, tempat, favorit |
| `add_rows` | Menambah baris; isi awal dan aturan tabel ikut berjalan |
| `update_rows` | Mengubah baris yang disebut satu per satu |
| `press_button` | Menekan tombol seperti **Pay** atau **Done** |
| `trash` dan `restore` | Memindahkan ke Trash, dan mengembalikannya |

- Mengubah banyak baris sekaligus harus dicoba dulu tanpa menyimpan, dan melaporkan berapa baris yang kena.
- Aplikasi yang sedang terbuka ikut memperbarui diri saat agen menulis, lewat realtime BaseForge.

Selesai bila: agen bisa mencatat pengingat, check-in kebiasaan, dan pembayaran, semuanya bisa diurungkan, dan perubahannya muncul di aplikasi yang sedang terbuka.

### 4. Login dan pemasangan di VPS (ukuran: sedang)

- Login dan izin lewat browser, meniru dashboard lama, dengan pilihan **hanya membaca** atau **membaca dan menulis**.
- Pendaftaran aplikasi lewat CIMD, dan cara lama (DCR) sebagai cadangan karena sudah ditinggalkan di MCP 2026-07-28.
- Halaman **Connected apps** di Settings: melihat, mencabut, dan membaca catatan apa saja yang diubah tiap agen.
- Bisa membatasi agen ke halaman tertentu, misalnya semua kecuali Finance.

Selesai bila: Claude di web, desktop, dan ponsel bisa tersambung dengan akun masing-masing, dan akses yang dicabut langsung mati.

### 5. Membangun (ukuran: besar)

| Alat | Kegunaan |
| --- | --- |
| `create_table` | Tabel baru beserta kolom, relasi, dan rumusnya |
| `update_table` | Menambah, mengubah, dan menata kolom, tombol, dan aturan |
| `set_view` | Membuat atau mengubah tampilan, termasuk grafik dan pivot |
| `check_formula` | Memeriksa rumus dan menunjukkan salahnya sebelum disimpan |

Selesai bila: agen bisa membuat ulang halaman seperti Finance dari permintaan biasa. Tahap ini juga yang membuat **migrasi ke akun asli** mudah diulang, karena agen bisa membaca dashboard lama dan menulis ke WekanzSpace tanpa skrip sementara.

### 6. Pelengkap (ukuran: kecil, bila dibutuhkan)

- Membaca dan menambah gambar serta file.
- Melihat dan memulihkan versi lama halaman.
- Perintah siap pakai, misalnya ringkasan pagi atau tinjauan mingguan.

## Yang sengaja tidak dibuat

- Hapus permanen, mengganti kata sandi, dan mengubah akun.
- Komentar, tim, dan agen bawaan seperti di Notion. Notion punya lebih dari 60 alat, dan banyak di antaranya untuk hal itu.
- Alat khusus per jenis data, seperti "tambah tagihan". Tabel dan tombol sudah mencukupi.

## Yang dibutuhkan dari pemilik

- **Tahap 1:** izin mengubah BaseForge, lalu memasang versi barunya di VPS.
- **Tahap 4:** satu alamat baru yang mengarah ke VPS, dan izin memasang server MCP di sana.
- **Tahap 4:** kata sandi akun yang kuat, karena akunnya jadi bisa dibuka dari luar lewat agen.

## Sumber

- MCP: [perubahan versi 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- Claude: [batas dan cara menyambung](https://claude.com/docs/connectors/building), [login](https://claude.com/docs/connectors/building/authentication)
- Notion: [daftar alat](https://developers.notion.com/guides/mcp/mcp-supported-tools)
- Superhuman Docs: [MCP masih beta](https://help.coda.io/hc/en-us/articles/44722661982989). Daftar alatnya belum berhasil dibaca.
