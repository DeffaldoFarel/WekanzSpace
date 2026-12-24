# Tahapan pengembangan WekanzSpace

Disusun 24 Desember 2026. Pembandingnya Notion dan Superhuman Docs (nama baru Coda sejak 8 Juli 2026).

## Perbandingan

✅ ada · 🟡 sebagian · ❌ belum ada · ❔ tidak ditemukan di sumber resmi yang dicek

| Fitur | Notion | Superhuman Docs | WekanzSpace | Tahap |
| --- | --- | --- | --- | --- |
| Halaman bertingkat dan editor blok | ✅ | ✅ | ✅ | 1 |
| Riwayat halaman | ✅ ¹ | ❔ | ✅ 100 versi | 1 |
| Tampilan tabel, kanban, kalender | ✅ | ✅ | ✅ | 2 |
| Ekspor | ✅ Markdown, CSV, HTML, PDF | 🟡 PDF, CSV | ✅ Markdown, CSV | 3 |
| Tautan antar halaman | ✅ dengan backlink | ✅ | ✅ dengan backlink | 3 |
| Favorit | ✅ | ✅ | ✅ | 3 |
| Template | ✅ | ✅ | ❌ | 4 |
| Relasi antar tabel | ✅ | ✅ ¹ | ❌ | 6 |
| Filter "dan" / "atau" | ✅ bertingkat | ❔ | 🟡 hanya "dan" | 5 |
| Tampilan lain | ✅ daftar, galeri, linimasa, grafik, peta | ✅ kartu, linimasa, grafik | ❌ | 5 dan 8 |
| Aplikasi desktop dan mobile | ✅ | ✅ | ❌ | ditunda |
| Offline | 🟡 per halaman, hanya di aplikasi | ❔ | ❌ | ditunda |
| Rumus | ✅ | ✅ | ❌ | 6 |
| Tombol dan otomatisasi | ✅ | ✅ | ❌ | 7 |
| Formulir | ✅ | ✅ | ❌ | pilihan |
| AI | ✅ agen otomatis | ✅ | ❌ | 9 |
| Sambungan ke layanan lain | ✅ | ✅ ratusan Packs | ❌ | 9 |
| Terbitkan halaman ke publik | ✅ ¹ | ✅ | ❌ | pilihan |
| Kolaborasi | ✅ | ✅ | ❌ sengaja ditunda | pilihan |
| Data di server sendiri | ❌ ¹ | ❌ ¹ | ✅ | - |

¹ Dari pengetahuan umum, belum dicocokkan dengan sumber resmi.

## Arah

- **Meniru Notion** untuk menulis dan menyusun catatan.
- **Mengambil dari Superhuman Docs** rumus, tombol di baris, dan otomatisasi.
- **Pembeda WekanzSpace**: data di server sendiri, aplikasi ringan, dan nantinya semua catatan bisa dibuka offline. Di Notion, halaman dipilih satu per satu, dan tabel hanya mengunduh 50 baris pertama secara otomatis.

## Tahapan fitur

Tiap tahap bisa langsung dipakai begitu selesai, tanpa menunggu tahap berikutnya.

### 1. Catatan dasar: selesai
Login, halaman bertingkat, editor, gambar dan file, simpan otomatis, pencarian, sampah, riwayat.

### 2. Tabel, kanban, kalender: selesai
Lima jenis kolom, filter, urutan, dan tiap baris berupa halaman lengkap.

### 3. Nyaman untuk harian: selesai
Ekspor ke Markdown dan CSV, tautan `@` dengan daftar tautan balik, favorit, duplikat halaman, dan pengaturan akun.

### 4. Menulis lebih kaya (ukuran: sedang)
1. Ikon dan sampul halaman.
2. Template halaman, misalnya jurnal harian atau catatan rapat.
3. Blok sorotan (callout) dan daftar isi otomatis.
4. Menampilkan tabel, kanban, atau kalender di tengah tulisan.

Selesai bila: satu halaman bisa menjadi beranda yang memuat tulisan dan tabel sekaligus.

### 5. Tabel lebih kuat (ukuran: sedang)
1. Kolom pilihan ganda, tautan, serta tanggal dengan jam atau rentang.
2. Mengganti jenis kolom, dan menggeser urutan baris.
3. Filter "atau", dan pencarian isi sel.
4. Tampilan daftar dan galeri.
5. Template baris.
6. Impor dari ekspor Notion (Markdown dan CSV).

Selesai bila: tabel Notion yang tidak memakai relasi atau rumus bisa dipindahkan ke sini.

### 6. Relasi dan rumus (ukuran: besar)
1. Relasi antar tabel, misalnya Tugas ke Proyek.
2. Ringkasan dari relasi: jumlah, total, persentase selesai.
3. Hitungan di bawah kolom: total, rata-rata, jumlah terisi.
4. Kolom rumus.

Dikerjakan setelah tahap 5 karena rumus harus mengenal semua jenis kolom.
Selesai bila: tabel Proyek bisa menampilkan kemajuan dari tabel Tugas secara otomatis.

### 7. Tombol dan otomatisasi (ukuran: besar)
1. Tombol di baris dan di halaman, misalnya "Tandai selesai" atau "Buat catatan hari ini".
2. Pengingat tanggal di dalam aplikasi. Pengingat lewat email menyusul setelah SMTP ada.
3. Baris berulang, misalnya tugas mingguan.
4. Aturan, misalnya "saat status menjadi Selesai, isi tanggalnya".

BaseForge sudah punya fungsi terjadwal dan pemicu perubahan data yang bisa dipakai.
Selesai bila: tugas rutin muncul sendiri tanpa diketik ulang.

### 8. Melihat gambaran besar (ukuran: sedang)
1. Tampilan linimasa untuk proyek dengan rentang tanggal.
2. Grafik batang, garis, dan lingkaran dari isi tabel.
3. Halaman ringkasan yang menggabungkan beberapa grafik dan tabel.

### 9. AI (ukuran: sedang)
1. Merangkum dan memperbaiki tulisan di editor.
2. Bertanya ke catatan sendiri, dengan tautan ke halaman sumbernya.
3. Mengisi kolom tabel otomatis.
4. API dan server MCP, supaya asisten AI lain bisa membaca dan menulis dengan izin.

Butuh dari pemilik: kunci API penyedia AI, dan pemakaiannya berbayar.

### 10. Whiteboard (ukuran: besar)
Kanvas bebas berisi kartu, panah, dan gambar, dengan kartu yang tersambung ke halaman dan baris tabel.

## Pilihan, bila dibutuhkan
- Halaman publik dan formulir untuk orang lain.
- Kolaborasi: berbagi, komentar, dan menulis bersama. Ini mengubah aturan akses dan cara simpan, jadi biayanya paling besar.

## Ditunda
Pemasangan di VPS, aplikasi desktop dan mobile (Tauri), dan mode offline. Selama ditunda, data hanya ada di komputer ini.

## Yang sebaiknya tidak ditiru dulu
- Agen AI yang bekerja sendiri berjam-jam.
- Ratusan sambungan seperti Packs.
- Peran dan izin untuk tim.

Ketiganya dibuat untuk perusahaan, sedangkan WekanzSpace saat ini dipakai sendiri.

## Sumber
- Notion: [ekspor](https://www.notion.com/help/export-your-content), [tampilan dan filter](https://www.notion.com/help/views-filters-and-sorts), [backlink](https://www.notion.com/help/create-links-and-backlinks), [offline](https://www.notion.com/help/guides/working-offline-in-notion-everything-you-need-to-know), [fitur](https://www.notion.com/product/all-features), [rilis Oktober 2026](https://www.notion.com/releases/2026-10-19)
- Superhuman Docs: [perubahan nama](https://blog.superhuman.com/introducing-superhuman-docs/), [ekspor](https://help.superhuman.com/hc/en-us/articles/46210158886157-Overview-Export-data-from-Coda), [aplikasi desktop](https://help.superhuman.com/hc/en-us/articles/46875595711117-Superhuman-Docs-desktop-app), [aplikasi mobile](https://help.superhuman.com/hc/en-us/articles/46210352203021-Use-the-Superhuman-Docs-mobile-app), [tautan](https://help.coda.io/en/articles/10372044-add-links-to-docs-pages-tables-and-headings), [pembaruan Juli 2026](https://connect.superhuman.com/t/changelog-july-2026/61169)
