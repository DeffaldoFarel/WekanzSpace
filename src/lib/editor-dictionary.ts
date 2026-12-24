import type { Dictionary } from "@blocknote/core"
import { en } from "@blocknote/core/locales"

type SlashMenu = Dictionary["slash_menu"]

/** Alias bahasa Inggris dipertahankan, jadi "/heading" dan "/judul" sama-sama jalan. */
const item = <K extends keyof SlashMenu>(
  key: K,
  title: string,
  subtext: string,
  group: string,
  aliases: string[] = []
) => ({
  ...en.slash_menu[key],
  title,
  subtext,
  group,
  aliases: [...en.slash_menu[key].aliases, ...aliases],
})

const heading = "Judul"
const sub = "Judul lainnya"
const basic = "Blok dasar"
const media = "Media"

export const dictionary: Dictionary = {
  ...en,
  emoji_picker: {
    search: "Cari",
    search_no_results: "Emoji tidak ditemukan",
    loading: "Memuat…",
  },
  slash_menu: {
    heading: item("heading", "Judul 1", "Judul bagian terbesar", heading),
    heading_2: item("heading_2", "Judul 2", "Judul bagian utama", heading),
    heading_3: item("heading_3", "Judul 3", "Judul sub-bagian", heading),
    heading_4: item("heading_4", "Judul 4", "Judul kecil", sub),
    heading_5: item("heading_5", "Judul 5", "Judul lebih kecil", sub),
    heading_6: item("heading_6", "Judul 6", "Judul terkecil", sub),
    toggle_heading: item(
      "toggle_heading",
      "Judul lipat 1",
      "Judul besar yang isinya bisa dilipat",
      sub
    ),
    toggle_heading_2: item(
      "toggle_heading_2",
      "Judul lipat 2",
      "Judul utama yang isinya bisa dilipat",
      sub
    ),
    toggle_heading_3: item(
      "toggle_heading_3",
      "Judul lipat 3",
      "Judul sub-bagian yang isinya bisa dilipat",
      sub
    ),
    quote: item("quote", "Kutipan", "Kutipan atau cuplikan", basic),
    toggle_list: item(
      "toggle_list",
      "Daftar lipat",
      "Daftar yang isinya bisa disembunyikan",
      basic
    ),
    numbered_list: item(
      "numbered_list",
      "Daftar bernomor",
      "Daftar berurutan",
      basic
    ),
    bullet_list: item("bullet_list", "Daftar poin", "Daftar sederhana", basic),
    check_list: item(
      "check_list",
      "Daftar tugas",
      "Daftar dengan kotak centang",
      basic,
      ["todo", "centang"]
    ),
    paragraph: item("paragraph", "Teks", "Paragraf biasa", basic, ["text"]),
    code_block: item("code_block", "Kode", "Blok kode program", basic),
    page_break: item("page_break", "Pemisah halaman", "Untuk dicetak", basic),
    divider: item("divider", "Garis pemisah", "Pemisah antar bagian", basic),
    table: item(
      "table",
      "Tabel sederhana",
      "Hanya tulisan, tanpa jenis kolom",
      "Lanjutan"
    ),
    image: item("image", "Gambar", "Unggah atau tempel tautan", media, [
      "foto",
    ]),
    video: item("video", "Video", "Unggah atau tempel tautan", media),
    audio: item("audio", "Audio", "Unggah atau tempel tautan", media, [
      "suara",
    ]),
    file: item("file", "File", "Lampirkan file apa pun", media, ["lampiran"]),
    emoji: item("emoji", "Emoji", "Cari dan sisipkan emoji", "Lainnya"),
  },
  placeholders: {
    ...en.placeholders,
    default: "Tulis sesuatu, atau ketik '/' untuk memilih blok",
    heading: "Judul",
    toggleListItem: "Daftar lipat",
    bulletListItem: "Daftar",
    numberedListItem: "Daftar",
    checkListItem: "Tugas",
  },
  file_blocks: {
    ...en.file_blocks,
    add_button_text: {
      image: "Tambah gambar",
      video: "Tambah video",
      audio: "Tambah audio",
      file: "Tambah file",
    },
  },
  toggle_blocks: {
    ...en.toggle_blocks,
    add_block_button: "Masih kosong. Klik untuk menambah isi.",
    toggle_button: "Buka atau lipat",
  },
  side_menu: {
    ...en.side_menu,
    add_block_label: "Tambah blok",
    drag_handle_label: "Buka menu blok",
  },
  drag_handle: {
    ...en.drag_handle,
    delete_menuitem: "Hapus",
    colors_menuitem: "Warna",
    header_row_menuitem: "Baris judul",
    header_column_menuitem: "Kolom judul",
  },
  table_handle: {
    ...en.table_handle,
    delete_column_menuitem: "Hapus kolom",
    delete_row_menuitem: "Hapus baris",
    add_left_menuitem: "Tambah kolom di kiri",
    add_right_menuitem: "Tambah kolom di kanan",
    add_above_menuitem: "Tambah baris di atas",
    add_below_menuitem: "Tambah baris di bawah",
    split_cell_menuitem: "Pisahkan sel",
    merge_cells_menuitem: "Gabungkan sel",
    background_color_menuitem: "Warna latar",
  },
  suggestion_menu: {
    ...en.suggestion_menu,
    no_items_title: "Tidak ditemukan",
  },
  color_picker: {
    ...en.color_picker,
    text_title: "Teks",
    background_title: "Latar",
    colors: {
      default: "Otomatis",
      gray: "Abu-abu",
      brown: "Cokelat",
      red: "Merah",
      orange: "Oranye",
      yellow: "Kuning",
      green: "Hijau",
      blue: "Biru",
      purple: "Ungu",
      pink: "Merah muda",
    },
  },
  formatting_toolbar: {
    ...en.formatting_toolbar,
    bold: { ...en.formatting_toolbar.bold, tooltip: "Tebal" },
    italic: { ...en.formatting_toolbar.italic, tooltip: "Miring" },
    underline: { ...en.formatting_toolbar.underline, tooltip: "Garis bawah" },
    strike: { ...en.formatting_toolbar.strike, tooltip: "Coret" },
    code: { ...en.formatting_toolbar.code, tooltip: "Kode" },
    colors: { tooltip: "Warna" },
    link: { ...en.formatting_toolbar.link, tooltip: "Buat tautan" },
    file_caption: {
      tooltip: "Ubah keterangan",
      input_placeholder: "Keterangan",
    },
    file_replace: {
      tooltip: {
        image: "Ganti gambar",
        video: "Ganti video",
        audio: "Ganti audio",
        file: "Ganti file",
      },
    },
    file_rename: {
      tooltip: {
        image: "Teks alternatif",
        video: "Ganti nama video",
        audio: "Ganti nama audio",
        file: "Ganti nama file",
      },
      input_placeholder: {
        image: "Teks alternatif",
        video: "Nama video",
        audio: "Nama audio",
        file: "Nama file",
      },
    },
    file_download: {
      tooltip: {
        image: "Unduh gambar",
        video: "Unduh video",
        audio: "Unduh audio",
        file: "Unduh file",
      },
    },
    file_delete: {
      tooltip: {
        image: "Hapus gambar",
        video: "Hapus video",
        audio: "Hapus audio",
        file: "Hapus file",
      },
    },
    nest: { ...en.formatting_toolbar.nest, tooltip: "Jorokkan ke dalam" },
    unnest: { ...en.formatting_toolbar.unnest, tooltip: "Keluarkan" },
    align_left: { tooltip: "Rata kiri" },
    align_center: { tooltip: "Rata tengah" },
    align_right: { tooltip: "Rata kanan" },
    align_justify: { tooltip: "Rata kiri-kanan" },
    table_cell_merge: { tooltip: "Gabungkan sel" },
  },
  file_panel: {
    upload: {
      title: "Unggah",
      file_placeholder: {
        image: "Pilih gambar",
        video: "Pilih video",
        audio: "Pilih audio",
        file: "Pilih file",
      },
      upload_error: "Gagal mengunggah. Ukuran maksimal 20 MB.",
    },
    embed: {
      title: "Tautan",
      embed_button: {
        image: "Pasang gambar",
        video: "Pasang video",
        audio: "Pasang audio",
        file: "Pasang file",
      },
      url_placeholder: "Alamat (URL)",
    },
  },
  link_toolbar: {
    ...en.link_toolbar,
    delete: { ...en.link_toolbar.delete, tooltip: "Hapus tautan" },
    edit: { ...en.link_toolbar.edit, text: "Ubah tautan", tooltip: "Ubah" },
    open: { ...en.link_toolbar.open, tooltip: "Buka di tab baru" },
    form: {
      ...en.link_toolbar.form,
      title_placeholder: "Teks tautan",
      url_placeholder: "Alamat (URL)",
    },
  },
  generic: { ...en.generic, loading: "Memuat…", load_more: "Muat lagi" },
}
