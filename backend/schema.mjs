// Skema koleksi BaseForge untuk WekanzSpace.
//
// Kolom pemilik HARUS bernama `userId`: perlindungan BaseForge agar kepemilikan
// tidak bisa dipindah, dan agar relasi tidak bisa menunjuk data orang lain,
// hanya aktif untuk nama itu.

const owner = "userId = @request.auth.id"
const rules = {
  listRule: owner,
  viewRule: owner,
  createRule: owner,
  updateRule: owner,
  deleteRule: owner,
}
// Bisa dibuat dan dihapus, tetapi isinya tidak bisa diubah.
const readOnly = { ...rules, updateRule: null }

const userId = {
  name: "userId",
  type: "text",
  required: true,
  options: { max: 64 },
}
// Menghapus halaman ikut menghapus isi, file, dan sub-halamannya.
const page = {
  name: "page",
  type: "relation",
  required: true,
  options: { collectionId: "pages", cascadeDelete: "cascade" },
}

export const PROJECT_NAME = "wekanzspace"

export const collections = [
  {
    // Hanya metadata: daftar halaman di sidebar mengambil semua kolom, jadi
    // isi halaman sengaja dipisah ke page_contents.
    name: "pages",
    fields: [
      userId,
      { name: "title", type: "text", options: { max: 500 } },
      { ...page, name: "parent", required: false },
      { name: "position", type: "text", required: true },
      { name: "trashedAt", type: "date" },
      // Emoji, ikon garis, atau alamat file di page_files; lihat icons.ts.
      { name: "icon", type: "text", options: { max: 2000 } },
      // Nama warna siap pakai, atau alamat file di page_files.
      { name: "cover", type: "text", options: { max: 2000 } },
      { name: "template", type: "bool" },
      { name: "locked", type: "bool" },
      // Tempat isi sebuah synced block; tidak tampil sebagai halaman.
      { name: "synced", type: "bool" },
      // Lebar, huruf, dan kerangka judul.
      { name: "layout", type: "json" },
      // Tanggal di isi halaman yang minta diingatkan. Disalin dari isinya
      // supaya pengingat diketahui tanpa membuka setiap halaman.
      { name: "reminders", type: "json" },
    ],
    indexes: [{ name: "idx_pages_parent", fields: ["parent"] }],
    rules,
  },
  {
    // ID record sama dengan ID halamannya.
    name: "page_contents",
    fields: [
      userId,
      page,
      { name: "content", type: "json" },
      { name: "text", type: "text", options: { fulltext: true } },
    ],
    indexes: [{ name: "idx_page_contents_page", fields: ["page"] }],
    rules,
  },
  {
    // Isi lama halaman. Dipisah dari page_versions agar daftar versi ringan.
    name: "page_snapshots",
    fields: [userId, page, { name: "content", type: "json" }],
    indexes: [{ name: "idx_page_snapshots_page", fields: ["page"] }],
    rules: readOnly,
  },
  {
    // Dibuat setelah snapshot-nya, dan ikut terhapus bersamanya.
    name: "page_versions",
    fields: [
      userId,
      page,
      {
        name: "snapshot",
        type: "relation",
        required: true,
        options: { collectionId: "page_snapshots", cascadeDelete: "cascade" },
      },
      { name: "savedAt", type: "date", required: true },
    ],
    indexes: [
      { name: "idx_page_versions_page", fields: ["page", "savedAt"] },
      { name: "idx_page_versions_snapshot", fields: ["snapshot"] },
    ],
    rules: readOnly,
  },
  {
    // Halaman yang berupa database. ID sama dengan ID halamannya.
    // Barisnya adalah halaman biasa yang induknya halaman ini.
    name: "databases",
    fields: [
      userId,
      page,
      { name: "columns", type: "json" },
      { name: "views", type: "json" },
      // Aturan otomatis dan baris berulang.
      { name: "automations", type: "json" },
    ],
    indexes: [{ name: "idx_databases_page", fields: ["page"] }],
    rules,
  },
  {
    // Isi kolom satu baris. ID sama dengan ID halaman barisnya; dibuat saat
    // sel pertamanya diisi.
    name: "page_properties",
    fields: [
      userId,
      page,
      { ...page, name: "database" },
      { name: "properties", type: "json" },
    ],
    indexes: [
      { name: "idx_page_properties_page", fields: ["page"] },
      { name: "idx_page_properties_database", fields: ["database"] },
    ],
    rules,
  },
  {
    // ID sama dengan ID halamannya, jadi satu halaman tidak bisa dua kali.
    name: "favorites",
    fields: [userId, page],
    indexes: [{ name: "idx_favorites_page", fields: ["page"] }],
    rules: readOnly,
  },
  {
    name: "page_files",
    fields: [
      userId,
      page,
      { name: "file", type: "file", options: { maxSize: 20 * 1024 * 1024 } },
    ],
    indexes: [{ name: "idx_page_files_page", fields: ["page"] }],
    rules,
  },
  {
    // Halaman yang boleh dipakai sebuah agen. ID sama dengan ID kunci API-nya;
    // tanpa record berarti semua halaman.
    name: "agent_access",
    fields: [
      userId,
      { name: "mode", type: "text", required: true, options: { max: 10 } },
      { name: "pages", type: "json" },
    ],
    rules,
  },
  {
    // Yang diubah agen, untuk dibaca pemiliknya di Settings.
    name: "agent_changes",
    fields: [
      userId,
      // Kuncinya bisa sudah dicabut, jadi namanya ikut disimpan.
      { name: "key", type: "text", required: true, options: { max: 64 } },
      { name: "app", type: "text", options: { max: 100 } },
      { name: "action", type: "text", required: true, options: { max: 100 } },
      { name: "summary", type: "text", options: { max: 2000 } },
    ],
    indexes: [{ name: "idx_agent_changes_key", fields: ["key"] }],
    rules: readOnly,
  },
]
