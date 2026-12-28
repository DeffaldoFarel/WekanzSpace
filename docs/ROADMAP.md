# Tahapan pengembangan WekanzSpace

Disusun 24 Desember 2026, diperbarui 25 Desember 2026. Pembandingnya Notion dan Superhuman Docs (nama baru Coda sejak 8 Juli 2026).

## Perbandingan

✅ ada · 🟡 sebagian · ❌ belum ada · ❔ tidak ditemukan di sumber resmi yang dicek

| Fitur | Notion | Superhuman Docs | WekanzSpace | Tahap |
| --- | --- | --- | --- | --- |
| Halaman bertingkat dan editor blok | ✅ | ✅ | ✅ | 1 |
| Riwayat halaman | ✅ ¹ | 🟡 versi lama bisa disalin; memulihkan seluruh dokumen lewat tim mereka | ✅ 100 versi | 1 |
| Tampilan tabel, kanban, kalender | ✅ | ✅ | ✅ | 2 |
| Ekspor | ✅ Markdown, CSV, HTML, PDF | 🟡 PDF, CSV | ✅ Markdown, CSV | 3 |
| Tautan antar halaman | ✅ dengan backlink | ✅ | ✅ dengan backlink | 3 |
| Favorit | ✅ | ✅ | ✅ | 3 |
| Template | ✅ | ✅ | ✅ | 4 |
| Kolom berdampingan | ✅ 2–5 | ✅ | ✅ 2–4 | 4 |
| Tanggal dan pengingat di tulisan | ✅ | ❔ | ✅ | 4 |
| Lebar dan huruf per halaman | ✅ | ✅ | ✅ | 4 |
| Kartu pratinjau dan sematan tautan | ✅ | ✅ | ✅ | 4 |
| Kunci halaman | ✅ | ❔ | ✅ | 4 |
| Relasi antar tabel | ✅ | ✅ ¹ | ✅ | 6 |
| Filter "dan" / "atau" | ✅ bertingkat | ❔ | ✅ bertingkat | 5 |
| Impor | ✅ CSV, Word, Google Docs, Evernote, dan lain-lain | ✅ Excel, Notion | 🟡 CSV dan Excel | 5 |
| Kelompok baris | ✅ dua tingkat | ✅ ke bawah dan ke samping | ✅ dua tingkat | 5 |
| Subtotal per kelompok | ❔ | ✅ | ✅ | 5 |
| Warna otomatis | ✅ baris atau sel | ✅ | ✅ baris atau sel | 5 |
| Memilih banyak sel dan mengisinya sekaligus | ✅ Ctrl+D, Ctrl+R | 🟡 salin lalu tempel | ✅ juga ditarik dan ditempel dari Excel | 5 |
| Sub-baris | ✅ | ✅ | ✅ | 5 |
| Ketergantungan antar tugas di linimasa | ✅ ¹ | ✅ | ✅ | 8 |
| Kolom gambar dan file | ✅ | ✅ | ✅ | 5 |
| Kolom waktu dibuat, waktu diubah, dan nomor otomatis | ✅ | ✅ ¹ | ✅ | 5 |
| Tabel pivot dengan total baris dan kolom | ❔ | ❌ hanya kelompok | ✅ | 8 |
| Rumus yang membaca tabel lain langsung ¹ | 🟡 lewat relasi | ✅ | ✅ | 6 |
| Rumus dan kontrol di tengah tulisan | ❔ | ✅ kontrol; rumus ¹ | ✅ | 6 |
| Fungsi daftar (map, filter) dan regex di rumus | ✅ | ✅ ¹ | ✅ | 6 |
| Tampilan lain | ✅ daftar, galeri, linimasa, grafik, peta, feed | ✅ kartu, detail, linimasa, grafik, awan kata | ✅ daftar, galeri, linimasa, grafik, pivot | 5 dan 8 |
| Aplikasi desktop dan mobile | ✅ | ✅ | 🟡 Windows dan Android | 11 |
| Offline | 🟡 per halaman, hanya di aplikasi | 🟡 aplikasi macOS dan mobile | ❌ | 11 |
| Rumus | ✅ | ✅ | ✅ | 6 |
| Tombol dan otomatisasi | ✅ | ✅ | ✅ | 7 |
| Otomatisasi terjadwal tanpa aplikasi terbuka | ✅ harian, mingguan | ✅ per jam, harian, mingguan | ✅ per jam, harian, mingguan, bulanan | 7 |
| Formulir | ✅ | ✅ pertanyaan bersyarat (berbayar) | 🟡 hanya untuk diisi sendiri | 5 |
| Tab, blok tersinkron, rumus matematika, Mermaid | ✅ ¹ | ❔ | ✅ | 4 |
| Jumlah kata | ✅ | ❔ | ✅ juga untuk teks yang dipilih | 4 |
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

### 4. Menulis lebih kaya: selesai
Ikon dan sampul, template bawaan dan buatan sendiri, blok sorotan, daftar isi otomatis, serta tabel, kanban, dan kalender di tengah tulisan.

Tiap blok punya menu untuk mengubah jenisnya, menduplikat, memindahkannya ke halaman lain, dan menyalin tautannya. Menu `@` juga menyisipkan tanggal, pengingat, dan halaman baru. Tulisan bisa dibagi menjadi 2–4 kolom, dan tiap halaman punya lebar, huruf, kerangka judul, serta kunci sendiri.

Tautan yang ditempel bisa menjadi kartu pratinjau atau menampilkan isinya langsung, misalnya video YouTube, Google Maps, dan Spotify.

Tulisan juga bisa berisi tab, blok yang sama di beberapa halaman, rumus matematika, dan diagram Mermaid.

Belum: cetak atau PDF, dan mode presentasi.

### 5. Tabel lebih kuat (sisa: impor dari Notion)
Sudah ada: kolom pilihan ganda, tautan, serta tanggal dengan jam atau rentang; mengganti jenis kolom; menggeser baris; filter "atau"; pencarian isi sel; tampilan daftar dan galeri; dan template baris.

Tabel langsung jadi saat dipilih dari menu "/", namanya diketik di judulnya, dan barisnya terbuka di panel samping. Sel bisa dipindahi dengan panah, banyak baris bisa diubah atau dihapus sekaligus, dan kolom bisa disembunyikan, dibekukan, diduplikat, atau disisipkan.

Tiap jenis kolom punya pengaturannya sendiri: format tanggal dan jam, desimal dan letak lambang uang, warna dan urutan pilihan, status bertahap, serta relasi yang dibatasi satu baris. Ada juga kolom email dan telepon.

Angka bisa ditulis sebagai mata uang, persen, kemajuan, penggeser, peringkat, atau durasi, dan baris baru bisa mulai dengan nilai bawaan. Baris bisa dikelompokkan sampai dua tingkat dengan subtotal, diwarnai otomatis, disaring bertingkat, dan disusun sebagai sub-baris. Tinggi baris bisa diatur.

Blok sel bisa dipilih, disalin ke dan dari Excel, ditarik untuk mengisi, dan diurungkan. Ada kolom gambar dan file, kolom waktu dibuat, waktu diubah, dan nomor otomatis, serta tampilan formulir untuk mengisi tabel sendiri.

File CSV dan Excel (`.xlsx`) bisa diimpor ke tabel yang ada atau menjadi tabel baru: jenis kolomnya ditebak, tujuannya bisa dipilih, dan paling banyak 20.000 baris sekaligus. Tampilan yang sedang dibuka, atau baris yang dicentang, bisa diekspor ke CSV.

Sel teks bisa berisi beberapa baris, sel yang dipilih langsung dijumlahkan, isinya bisa dicari dan diganti, dan kolom bisa diberi keterangan. Tabel panjang hanya menggambar baris di sekitar layar. Kelompok kanban bisa dilipat dan disembunyikan.

Belum: impor dari ekspor Notion (Markdown dan CSV).

Selesai bila: tabel Notion yang tidak memakai relasi atau rumus bisa dipindahkan ke sini.

### 6. Relasi dan rumus: selesai
Relasi dua arah antar tabel, ringkasan dari baris yang terhubung (misalnya persentase tugas selesai di tiap proyek), hitungan di bawah kolom, dan kolom rumus.

Rumus juga bisa membaca tabel lain tanpa relasi, misalnya `sumif([Belanja.Harga], [Belanja.Pos] = [Name])`. Daftar bisa disaring, diurutkan, dan diolah per isinya, dan teks bisa dicari dengan pola (regex).

Rumus juga bisa dipakai sebagai syarat filter dan warna otomatis, sebagai isi awal kolom di baris baru, dan sebagai isian tombol serta aturan.

Di tengah tulisan, rumus bisa membaca tabel mana pun dan kontrol di halaman yang sama: penggeser, kemajuan, skala, centang, sakelar, pilihan (satu atau banyak), relasi, tanggal, rentang tanggal, jam, angka, dan teks. Kontrol juga bisa menyaring tabel di halamannya.

### 7. Tombol dan otomatisasi: selesai
Tombol di baris dan di halaman (mengisi kolom, menambah, mengubah, menduplikat, membuka, atau menghapus baris di tabel mana pun dengan syarat, mengekspor baris ke CSV, membuat atau menduplikat halaman, mengisi kontrol atau mengembalikannya ke nilai awal, menyalin teks, membuka tautan, dan menekan tombol lain), pengingat tanggal di dalam aplikasi, baris berulang dari template, dan aturan pengisian kolom. Satu tombol bisa menjalankan beberapa aksi berurutan, dan semuanya bisa diurungkan sekaligus. Tombol punya ikon, warna, ukuran, tulisan dari rumus, dan pesan sendiri setelah berhasil, bisa mati menurut syarat, dan bisa bertanya dulu sebelum dijalankan.

Otomasi berjadwal (menu Options di tabel, lalu Automations, "At set times") menjalankan aksi yang sama seperti tombol tiap jam, hari, minggu, atau bulan. Baris berulang (Options, lalu Repeating rows) juga bisa tiap tahun atau dengan jarak sendiri. Keduanya berjalan di server setelah diizinkan sekali, juga saat aplikasinya tertutup. Cara kerjanya ada di [MCP.md](MCP.md#jadwal-di-server).

Tombol, aturan, dan pengingat berjalan di aplikasi yang sedang terbuka. Pengingat lewat email menyusul setelah SMTP ada.

### 8. Melihat gambaran besar: selesai
Tampilan linimasa dengan ketergantungan antar tugas, grafik batang, garis, lingkaran, dan angka tunggal dari isi tabel, tabel pivot, serta halaman ringkasan yang menyandingkan semuanya.

### 9. AI (ukuran: sedang)
1. Merangkum dan memperbaiki tulisan di editor.
2. Bertanya ke catatan sendiri, dengan tautan ke halaman sumbernya.
3. Mengisi kolom tabel otomatis.
4. API dan server MCP, supaya asisten AI lain bisa membaca dan menulis dengan izin. Tahapannya ada di [MCP.md](MCP.md), dan bisa dikerjakan lebih dulu karena tidak butuh kunci API berbayar.

Butuh dari pemilik: kunci API penyedia AI, dan pemakaiannya berbayar.

### 10. Whiteboard (ukuran: besar)
Kanvas bebas berisi kartu, panah, dan gambar, dengan kartu yang tersambung ke halaman dan baris tabel.

### 11. Aplikasi desktop dan Android (sisa: offline)
Aplikasi Windows membuka websitenya di jendela sendiri, dengan ikon tray dan pintasan `Ctrl+Alt+W`. Cara membuatnya ada di [README](../README.md#aplikasi-desktop-windows).

Aplikasi Android juga membuka websitenya, dan menerima pengingat lewat FCM saat aplikasinya tertutup.

Belum:
1. Mode offline: membaca dulu, lalu menulis dan menyinkronkan.

## Pilihan, bila dibutuhkan
- Halaman publik, dan formulir yang diisi orang lain.
- Kolaborasi: berbagi, komentar, dan menulis bersama. Ini mengubah aturan akses dan cara simpan, jadi biayanya paling besar.

## Yang sebaiknya tidak ditiru dulu
- Agen AI yang bekerja sendiri berjam-jam.
- Ratusan sambungan seperti Packs.
- Peran dan izin untuk tim.

Ketiganya dibuat untuk perusahaan, sedangkan WekanzSpace saat ini dipakai sendiri.

## Sumber
- Notion: [jenis kolom](https://www.notion.com/help/database-properties), [pintasan](https://www.notion.com/help/keyboard-shortcuts), [fungsi rumus](https://www.notion.com/help/formula-syntax), [impor](https://www.notion.com/help/import-data-into-notion), [otomatisasi](https://www.notion.com/help/database-automations), [rilis 16 Desember 2026](https://www.notion.com/releases/2026-12-16), [ekspor](https://www.notion.com/help/export-your-content), [tampilan dan filter](https://www.notion.com/help/views-filters-and-sorts), [backlink](https://www.notion.com/help/create-links-and-backlinks), [offline](https://www.notion.com/help/guides/working-offline-in-notion-everything-you-need-to-know), [fitur](https://www.notion.com/product/all-features), [rilis Oktober 2026](https://www.notion.com/releases/2026-10-19)
- Superhuman Docs: [sub-baris](https://help.coda.io/hc/en-us/articles/39555859957517-Add-subitems-within-your-table), [kelompok](https://help.coda.io/hc/en-us/articles/39555998163725-Group-your-table-data), [subtotal](https://help.coda.io/hc/en-us/articles/39555846704269-Summarize-table-data), [linimasa](https://help.coda.io/hc/en-us/articles/39555914336781-Create-a-timeline-chart), [otomatisasi](https://help.coda.io/hc/en-us/articles/39555778179853-Automations-in-Coda), [kontrol](https://help.coda.io/en/articles/1223567-canvas-control-basics), [riwayat](https://help.coda.io/en/articles/1334915-view-and-copy-doc-history), [impor Notion](https://help.coda.io/hc/en-us/articles/39555877558925-Import-Notion-data-into-Coda), [tabel Agustus 2026](https://connect.superhuman.com/t/new-in-docs-6-table-updates-that-make-building-easier/61269), [formulir September 2026](https://connect.superhuman.com/t/new-in-docs-forms-and-layouts-updates/61470), [ringkasan rilis pihak ketiga](https://releasebot.io/updates/coda), [perubahan nama](https://blog.superhuman.com/introducing-superhuman-docs/), [ekspor](https://help.superhuman.com/hc/en-us/articles/46210158886157-Overview-Export-data-from-Coda), [aplikasi desktop](https://help.superhuman.com/hc/en-us/articles/46875595711117-Superhuman-Docs-desktop-app), [aplikasi mobile](https://help.superhuman.com/hc/en-us/articles/46210352203021-Use-the-Superhuman-Docs-mobile-app), [tautan](https://help.coda.io/en/articles/10372044-add-links-to-docs-pages-tables-and-headings), [pembaruan Juli 2026](https://connect.superhuman.com/t/changelog-july-2026/61169)
