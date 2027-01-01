import { fileName, isFileUrl } from "./file-ref"
import {
  dayOf,
  formatRange,
  isDay,
  parseRange,
  readRange,
  today,
  type DateFormat,
} from "./calendar"
import { resolveRange } from "./date-ranges"
import {
  editNumber,
  formatNumber,
  plainNumber,
  readNumber,
  type NumberFormat,
} from "./number-format"
import { byPosition, type Page } from "./page-tree"

export type ColumnType =
  | "title"
  | "text"
  | "number"
  | "select"
  | "multi"
  | "date"
  | "checkbox"
  | "url"
  | "email"
  | "phone"
  | "file"
  | "relation"
  | "rollup"
  | "formula"
  | "button"
  | "created"
  | "updated"
  | "serial"

export const OPTION_COLORS = [
  "gray",
  "blue",
  "green",
  "yellow",
  "red",
  "purple",
  "orange",
  "pink",
] as const
export type OptionColor = (typeof OPTION_COLORS)[number]
/** Tahap sebuah status, berurutan. */
export const STATUS_GROUPS = ["todo", "progress", "done"] as const
export type StatusGroup = (typeof STATUS_GROUPS)[number]
export type SelectOption = {
  id: string
  name: string
  color: OptionColor
  /** Hanya berarti di kolom status; kosong berarti "todo". */
  group?: StatusGroup
}
export const groupOf = ({ group = "todo" }: SelectOption) => group

export type OnPage = "always" | "filled" | "hidden"
export type Appearance = "toggle" | "site" | "icon" | "medium" | "large"
export type Column = {
  id: string
  name: string
  type: ColumnType
  /** Penjelasan isinya, misalnya "tanpa PPN". */
  description?: string
  width?: number
  options?: SelectOption[]
  /** Pilihannya terbagi ke dalam tahap; hanya untuk "select". */
  status?: boolean
  /** Pilihannya selalu urut abjad; kosong berarti diurutkan sendiri. */
  sorted?: "asc" | "desc"
  /** Untuk angka, juga yang berasal dari rumus atau ringkasan. */
  format?: NumberFormat
  /** Untuk tanggal, juga yang berasal dari rumus atau ringkasan. */
  dates?: DateFormat
  /**
   * Wujud selnya: kotak centang sebagai sakelar, tautan sebagai nama situs
   * atau ikon saja, dan gambar yang lebih besar.
   */
  appearance?: Appearance
  /** Isi awal baris baru. */
  initial?: Content
  /**
   * Baris di tabel `table`. Dengan `column`, kolom ini sisi baliknya: isinya
   * dibaca dari kolom relasi itu di sana, dan tidak disimpan dua kali.
   */
  relation?: {
    table: string
    column?: string
    /** Paling banyak satu baris. */
    single?: boolean
  }
  /** Hitungan atas kolom `column` milik baris yang terhubung. */
  rollup?: { relation: string; column: string; calculation: Calculation }
  /** Kolom lain ditulis sebagai {ID}, supaya bisa berganti nama. */
  formula?: string
  /** Yang dilakukan tombol, berurutan. */
  steps?: Step[]
  /** Untuk tombol. Kotak centang hanya memakai `disabled`. */
  look?: ButtonLook
  /** Hanya untuk kolom tanggal. */
  reminder?: Reminder
  /**
   * Di halaman barisnya: selalu, hanya bila terisi, atau dilipat. Kosong
   * berarti dilipat bila tersembunyi di semua tampilan tabelnya.
   */
  onPage?: OnPage
  /** Isinya menjadi nama barisnya di mana pun baris itu disebut. */
  display?: boolean
  /** Awalan nomor otomatis, dan nomor untuk baris berikutnya. */
  prefix?: string
  next?: number
  /**
   * ID sebelum jenisnya diganti. Rumus di tengah tulisan masih menyebutnya,
   * karena isi halaman tidak ikut diubah.
   */
  was?: string[]

  // Hanya diisi tables.ts, tidak pernah disimpan. Untuk relasi, `options` di
  // sana berisi baris tabel tujuannya.
  /** Jenis hasil rumus atau ringkasan. */
  result?: ColumnType
  /** Alasan kolom ini tidak bisa dihitung. */
  error?: string
}

/** Mengisi satu kolom, dari tombol atau aturan. */
export type Assignment = {
  column: string
  /**
   * "set" mengisi `value`, "today" mengisi tanggal hari ini ditambah `value`
   * hari, "add" menambahkan `value` ke angka yang sudah ada, dan "formula"
   * mengisi hasil rumus di `value`.
   */
  kind: "set" | "today" | "add" | "formula"
  value: Value
}

/** Isian tanpa kolomnya: nilai biasa atau rumus. */
export type Content = Pick<Assignment, "kind" | "value">

/**
 * Awalan kolom milik baris yang tombolnya ditekan, atau kontrol di halamannya,
 * di rumus yang berdiri di baris lain: "{button:ID}".
 */
export const BUTTON_ROW = "button:"

/** Baris yang memenuhi syaratnya; tanpa `table`, baris tombolnya sendiri. */
export type Picked = {
  table?: string
  filters?: FilterItem[]
  match?: FilterGroup["match"]
}

/** Satu langkah tombol, di baris tabel atau di halaman. */
export type Step =
  /** Isi kolom di baris tombolnya. */
  | { kind: "fill"; values: Assignment[] }
  | {
      kind: "add"
      table: string
      /** Rumusnya membaca baris tombolnya. */
      values: Assignment[]
      /** Relasi di tabel tombolnya yang menghubungkan kedua barisnya. */
      link?: string
      template?: string
      /** Baris barunya langsung dibuka. */
      open?: boolean
    }
  /**
   * Ubah semua baris `table` yang memenuhi syaratnya. Rumusnya membaca baris
   * yang diubah, dan baris tombolnya lewat BUTTON_ROW.
   */
  | {
      kind: "change"
      table: string
      filters: FilterItem[]
      match?: FilterGroup["match"]
      values: Assignment[]
      /** Tambahkan satu baris bila tidak ada yang cocok. */
      orAdd?: boolean
    }
  | ({ kind: "duplicate" } & Picked)
  | ({ kind: "delete" } & Picked)
  /** Buka baris pertama yang cocok. */
  | ({ kind: "show" } & Picked)
  /** Unduh baris yang cocok sebagai file CSV. */
  | ({ kind: "export" } & Picked)
  /**
   * Tekan tombol lain: kolom `button` di baris yang cocok. Di halaman, tanpa
   * `table`, `button` adalah ID blok tombol di halaman yang sama.
   */
  | ({ kind: "push"; button: string } & Picked)
  /** Tautan di kolom `column`, dari rumus, atau alamat yang selalu sama. */
  | { kind: "open"; column?: string; formula?: string; url?: string }
  | { kind: "copy"; content: Content }
  /** Hanya di halaman. `parent` kosong berarti tingkat teratas. */
  | { kind: "page"; parent: string; template?: string; open?: boolean }
  /** Salin halaman `page` beserta isinya, tepat di bawahnya. */
  | { kind: "copyPage"; page: string; open?: boolean }
  | { kind: "control"; control: string; content: Content }
  /** Kembalikan ke nilai awalnya; tanpa `control`, semua yang ada di halaman. */
  | { kind: "reset"; control?: string }

/** Tampilan tombol dan kapan ia boleh ditekan. */
export type ButtonLook = {
  icon?: string
  /** Kosong berarti sedang. */
  size?: "small" | "large"
  color?: OptionColor
  /** Rumus tulisannya, menggantikan nama tombolnya. */
  label?: string
  /** Ditanyakan dulu sebelum dijalankan; kosong memakai pertanyaan umum. */
  confirm?: string
  /** Rumus; tombolnya mati selama hasilnya benar. */
  disabled?: string
  /** Muncul setelah berhasil, menggantikan laporan yang biasa. */
  message?: Content
}
/** Tampilannya dihitung lebih dulu, karena memakai rumus. */
export const hasFormulaLook = ({ look }: Pick<Column, "look">) =>
  Boolean(look?.label || look?.disabled)

/**
 * Syarat yang mematikan kotak centangnya. Hanya untuk yang diubah dengan tangan:
 * tombol dan aturan tetap bisa mengisinya.
 */
export const offFormula = ({ type, look }: Pick<Column, "type" | "look">) =>
  type === "checkbox" ? look?.disabled : undefined
/** Tempat hasilnya di isi baris, di samping isi kolomnya. Tidak disimpan. */
export const offKey = (id: string) => `${id}:off`
/** Kotak centangnya sedang mati di baris ini. */
export const isOff = ({ values }: Pick<Row, "values">, column: Column) =>
  offFormula(column) !== undefined && values[offKey(column.id)] === true

/** Yang berjalan saat isi sebuah baris mulai memenuhi `when`. */
export type Rule = {
  id: string
  /** Hanya saat barisnya dibuat; `when` lalu boleh kelompok kosong. */
  on?: "add"
  when: FilterItem
  /** Kolom di baris yang sama, disimpan bersama perubahannya. */
  then: Assignment[]
  /** Dijalankan setelah barisnya tersimpan, seperti tombol di baris itu. */
  steps?: Step[]
  /** Yang punya `steps` hanya berjalan sekali di tiap baris, kecuali ini. */
  again?: boolean
}

/** Baris baru dari template menurut jadwal. */
export type Repeat = {
  template: string
  every: "day" | "week" | "month" | "year"
  /**
   * Hari dalam minggu (0 = Minggu), atau satu tanggal dalam bulan. Kosong bila
   * tiap hari atau tiap tahun.
   */
  days: number[]
  /** Tiap berapa hari, minggu, bulan, atau tahun, dihitung dari `from`. */
  interval?: number
  /** Hari mulainya; untuk tiap tahun sekaligus tanggalnya. */
  from?: string
  /** Kolom tanggal yang diisi dengan harinya. */
  column?: string
  /** Hari terakhir yang barisnya sudah dibuat. */
  last: string
}
/** Langkah seperti tombol yang dijalankan server menurut jadwal. */
export type Schedule = {
  id: string
  name: string
  every: "hour" | Exclude<Repeat["every"], "year">
  /** Seperti di Repeat; kosong bila tiap jam atau tiap hari. */
  days: number[]
  /** "07:00"; tidak dipakai bila tiap jam. */
  time: string
  steps: Step[]
  /** Sedang dimatikan. */
  off?: boolean
  /** Waktu terakhir yang sudah ditangani, "2026-12-26T07:00". */
  last: string
  /** Hasil terakhir kali dijalankan. */
  result?: { at: string; message: string; failed?: boolean }
}
/** "setup": kolom dan tampilannya. "rows": baris dan isinya juga. */
export type TableLock = "setup" | "rows"
export type Automations = {
  rules?: Rule[]
  repeats?: Repeat[]
  schedules?: Schedule[]
  /** Ikut disimpan di sini, supaya server lama tidak perlu kolom baru. */
  lock?: TableLock
  /** Urutan ID kolom di halaman barisnya; juga di sini karena alasan yang sama. */
  rowOrder?: string[]
}

export type Reminder = {
  /** Sekian hari sebelum tanggalnya. */
  days: number
  /** Tidak perlu diingatkan lagi bila kolom ini berisi `value`. */
  unless?: { column: string; value: Value }
}

/** Lihat summary.ts. Yang menyangkut satu pilihan ditulis "percentIs:ID". */
export type Calculation = string

/**
 * Tanggal disimpan seperti di calendar.ts, pilihan sebagai ID-nya, dan pilihan
 * ganda serta relasi sebagai daftar ID.
 */
export type Value = string | number | boolean | string[] | null
export type Values = Record<string, Value>
export type Row = { page: Page; values: Values }

export type Operator =
  | "contains"
  | "containsAll"
  | "notContains"
  | "startsWith"
  | "endsWith"
  | "is"
  | "isNot"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "notBetween"
  | "empty"
  | "notEmpty"
export type Filter = {
  id: string
  column: string
  operator: Operator
  /**
   * Beberapa pilihan sekaligus sebagai daftar ID; satu saja sebagai ID-nya.
   * Tanggal berupa harinya atau nama rentang di date-ranges.ts, dan "between"
   * kedua ujungnya sebagai teks, juga untuk angka.
   */
  value: Value
  /** Baris cocok bila hasil rumus ini benar; yang lainnya lalu diabaikan. */
  formula?: string
}
/** Beberapa syarat yang dinilai bersama. Boleh berisi kelompok lain. */
export type FilterGroup = {
  id: string
  match: "all" | "any"
  filters: FilterItem[]
}
export type FilterItem = Filter | FilterGroup
export type Sort = { column: string; direction: "asc" | "desc" }
/** Baris yang memenuhi `when` diwarnai: seluruhnya, atau satu selnya. */
export type ColorRule = {
  id: string
  when: Filter
  color: OptionColor
  column?: string
}
export const VIEW_TYPES = [
  "table",
  "board",
  "calendar",
  "timeline",
  "list",
  "gallery",
  "chart",
  "pivot",
  "form",
] as const
export type ViewType = (typeof VIEW_TYPES)[number]

export type FormSettings = {
  description?: string
  /** ID kolom yang wajib diisi. */
  required?: string[]
}

/** Lebar kelompok tanggal. "weekday" menggabungkan semua Senin, dan seterusnya. */
export type Interval = "day" | "week" | "month" | "quarter" | "year" | "weekday"
export type ChartSettings = {
  kind: "bar" | "line" | "area" | "pie" | "scatter" | "number"
  /** Untuk kelompok tanggal. */
  interval: Interval
  /** Kolom yang dihitung; kosong berarti jumlah barisnya. */
  measure?: string
  calculation: Calculation
  /** Ukuran kedua, digambar di sebelah yang pertama. */
  second?: { measure?: string; calculation: Calculation }
  /** Kolom yang membagi tiap kelompok lagi, dan mewarnai diagram sebar. */
  split?: string
  splitInterval?: Interval
  /** Pembagiannya berdampingan, bukan bertumpuk. */
  beside?: boolean
  /** Tiap titik ditambahkan ke jumlah sebelumnya. */
  running?: boolean
  /** Kosong berarti urutan yang wajar untuk kolomnya. */
  order?: "largest" | "smallest" | "name"
  /** Kelompok yang tidak digambar; kuncinya dari bucketsOf. */
  hidden?: string[]
  target?: number
  /** "group" memakai warna tiap kelompoknya. */
  color?: OptionColor | "group"
  /** Arah batang; kosong berarti menurut isinya. */
  direction?: "across" | "up"
  /** Kosong berarti sedang. */
  size?: "small" | "large"
  /** Tulis angkanya di gambar yang punya sumbu. */
  labels?: boolean
  /**
   * Diagram angka: hanya periode ini, dibanding periode sebelumnya. Keduanya
   * dihitung sampai hari yang sama, kecuali `whole`.
   */
  compare?: {
    column: string
    interval: Exclude<Interval, "weekday">
    whole?: boolean
  }
  /** Diagram sebar: kolom untuk sumbu datarnya. */
  x?: string
}
/** Tabel pivot; kolom untuk barisnya adalah kolom tampilannya. */
export type PivotSettings = Pick<
  ChartSettings,
  "interval" | "measure" | "calculation"
> & {
  /** Kolom yang nilainya berjajar ke kanan; "" berarti hanya totalnya. */
  across?: string
  acrossInterval: Interval
}
/** Halaman baris dibuka di panel samping, di tengah layar, atau sepenuhnya. */
export type OpenIn = "side" | "center" | "full"

/** Kartu di galeri. Yang kosong memakai bawaannya. */
export type CardSettings = {
  /** "cover" (bawaan), "content", "none", atau ID kolom file. */
  preview?: string
  /** Bawaannya "medium". */
  size?: "small" | "medium" | "large"
  /** Gambarnya terlihat utuh, tidak dipotong. */
  fit?: boolean
  noIcon?: boolean
  /** Isi yang panjang turun ke baris berikutnya. */
  wrap?: boolean
  /** Isi kolomnya berderet, bukan bertumpuk. */
  compact?: boolean
}
/**
 * Letak kelompok tabel: berjajar ke samping dengan judulnya di atas, atau
 * judulnya di kiri baris-barisnya. Kosong berarti judulnya sebaris di tabel.
 */
export type GroupSide = "top" | "left"
/** Urutan kelompok tabel: menurut isinya, atau kunci yang disusun sendiri. */
export type GroupOrder = "asc" | "desc" | string[]
export type View = {
  id: string
  name: string
  type: ViewType
  /**
   * Kolom kelompok tabel, kanban, grafik, dan pivot, atau tanggal kalender dan
   * linimasa.
   */
  column?: string
  /** `column` untuk jenis lain yang pernah dipakai tampilan ini. */
  columnOf?: Partial<Record<ViewType, string>>
  /** Relasi ke tabel ini sendiri yang menunjuk induk tiap baris. */
  nest?: string
  /** Lebar kelompok tanggal di tabel. */
  interval?: Interval
  /** Letak kelompoknya di tabel. */
  side?: GroupSide
  /** Kosong berarti mengikuti urutan tabelnya. */
  groupOrder?: GroupOrder
  /**
   * Linimasa: relasi ke baris yang harus selesai lebih dulu. Dengan `shift`,
   * baris yang menunggu ikut mundur bila bertabrakan.
   */
  dependency?: { column: string; shift?: boolean }
  /** Kelompok tingkat kedua di tabel. */
  subgroup?: {
    column: string
    interval?: Interval
    side?: GroupSide
    order?: GroupOrder
  }
  /** Kelompok dan baris tabel yang sedang dilipat; lihat groups.ts. */
  collapsed?: string[]
  /** Warna otomatis. Yang lebih atas didahulukan. */
  colors?: ColorRule[]
  /** Kolom pilihan yang mewarnai linimasa; "" berarti tanpa warna. */
  color?: string
  /** Panjang waktu yang terlihat di linimasa. */
  scale?: "month" | "quarter" | "year"
  chart?: ChartSettings
  pivot?: PivotSettings
  form?: FormSettings
  cards?: CardSettings
  filters: FilterItem[]
  /** "any": cukup satu filter yang cocok. Bawaannya semua harus cocok. */
  match?: "all" | "any"
  sorts: Sort[]
  /** Hitungan di bawah kolom, per ID kolom. */
  calculations?: Record<string, Calculation>
  /** ID kolom yang tidak ditampilkan. */
  hidden?: string[]
  /** Kelompok papan yang tidak ditampilkan; lihat boardKey. */
  hiddenGroups?: string[]
  /** Urutan ID kolomnya, setelah ada yang digeser di sini; lihat columnOrder. */
  order?: string[]
  /** Kolom ini dan semua di kirinya tetap terlihat saat tabelnya digulir. */
  frozen?: string
  /** Baris tulisan paling banyak di tiap sel tabel; 0 berarti semuanya. */
  lines?: number
  /** Banyaknya baris tabel atau galeri yang dimuat sekaligus. */
  limit?: number
  /** Tempat kartu galeri dibuka; bawaannya panel samping. */
  openIn?: OpenIn
  /** Seperti `lines`, untuk nama kolomnya. */
  nameLines?: number
  /** Bagian yang disembunyikan supaya tampilannya lebih bersih. */
  without?: ViewPart[]
  /** Tombol untuk membuka baris tidak menunggu barisnya disorot. */
  openButton?: boolean
}

/** Kelompok papan di `collapsed` dan `hiddenGroups`; null: tanpa pilihan. */
export const boardKey = (column: string, option: string | null) =>
  `${column}:${option ?? ""}`

/**
 * Bagian tampilan yang bisa disembunyikan. "new" ada di atas tabelnya, dan
 * "chips" adalah baris urutan dan filter yang sedang berlaku.
 */
export type ViewPart =
  | "title"
  | "search"
  | "chips"
  | "new"
  | "newRow"
  | "newColumn"
  | "rowLines"
  | "columnLines"

export const showsPart = ({ without }: Pick<View, "without">, part: ViewPart) =>
  !without?.includes(part)

/** Pilihan banyaknya baris yang dimuat sekaligus. */
export const LOAD_LIMITS = [10, 25, 50, 100]
export const loadLimit = ({ limit, type }: Pick<View, "limit" | "type">) =>
  limit && LOAD_LIMITS.includes(limit) ? limit : type === "table" ? 100 : 50
export type DatabaseConfig = {
  columns: Column[]
  views: View[]
  automations?: Automations
}

/** Jenis isinya: hasil rumus diperlakukan seperti kolom biasa sejenisnya. */
export function valueType(column: Column): ColumnType {
  switch (column.type) {
    case "relation":
      return "multi"
    case "formula":
    case "rollup":
      return column.result ?? "text"
    case "created":
    case "updated":
      return "date"
    case "serial":
      return "number"
    default:
      return column.type
  }
}

/** Diisi oleh aplikasi, bukan dihitung dari kolom lain. */
export const isAutomatic = ({ type }: Column) =>
  type === "created" || type === "updated" || type === "serial"

/** Hasil hitungan dan isi otomatis tidak bisa diketik. */
export const isComputed = (column: Column) =>
  column.type === "formula" || column.type === "rollup" || isAutomatic(column)

/** Kolom yang punya isi; tombol tidak. */
export const dataColumns = (columns: Column[]) =>
  columns.some((c) => c.type === "button")
    ? columns.filter((c) => c.type !== "button")
    : columns

/** Kolom yang bisa mengelompokkan barisnya. */
export const groupableColumns = (columns: Column[]) =>
  dataColumns(columns).filter((c) => !c.error && c.type !== "file")

/** Isinya ada di barisnya sendiri, bukan hasil hitungan atau milik tabel lain. */
export const isStored = (column: Column) =>
  !isComputed(column) && column.type !== "button" && !column.relation?.column

/** Kolom yang isinya bisa diubah langsung, selain nama barisnya. */
export const editableColumns = (columns: Column[]) =>
  columns.filter(
    (c) =>
      !isComputed(c) &&
      !c.error &&
      c.type !== "title" &&
      c.type !== "button" &&
      // Filenya milik satu baris, jadi diunggah dari barisnya.
      c.type !== "file"
  )

/** Kolom biasa yang bisa diisi oleh aturan dan memicunya. */
export const assignableColumns = (columns: Column[]) =>
  columns.filter(
    (c) =>
      isStored(c) &&
      c.type !== "title" &&
      c.type !== "relation" &&
      c.type !== "file"
  )

/** Tombol dari sebelum ia bisa menjalankan beberapa langkah. */
type OldButton = { button?: Assignment[]; action?: Step }

export function upgradeColumn(column: Column & OldButton): Column {
  const { button, action, ...rest } = column
  if (!button && !action) return column
  if (rest.steps) return rest
  return {
    ...rest,
    steps: [action ?? { kind: "fill", values: button! }],
  }
}

export const TITLE_COLUMN = "title"

/** Kolom yang isinya menamai barisnya; bila tidak dipilih, judulnya. */
export const displayColumn = (columns: Column[]): Column | undefined =>
  columns.find((c) => c.display && c.type !== "button") ??
  columns.find((c) => c.type === "title")

/** Kolom yang menggantikan judul di halaman sebuah baris, bila ada. */
export function headingColumn(
  page: Row["page"],
  { columns }: Pick<DatabaseConfig, "columns">
): Column | undefined {
  // Template belum punya isi yang bisa menamainya.
  const display = page.template ? undefined : displayColumn(columns)
  return display?.type === "title" ? undefined : display
}

/** Kolom di kartu, di bawah nama barisnya. */
export function cardColumns(columns: Column[]): Column[] {
  const display = displayColumn(columns)
  return columns.filter((c) => c !== display)
}

/** Isi baris baru yang namanya `name`. */
export function namedValues(
  columns: Column[],
  name: string
): { title: string; values: Values } {
  const display = displayColumn(columns)
  // Jenis lain tidak bisa diisi begitu saja dari sebuah nama.
  return display?.type === "text" && name
    ? { title: "", values: { [display.id]: name } }
    : { title: name, values: {} }
}
export const newId = () => crypto.randomUUID().slice(0, 8)

export function createOption(
  name: string,
  existing: SelectOption[] = []
): SelectOption {
  return {
    id: newId(),
    name,
    color: OPTION_COLORS[existing.length % OPTION_COLORS.length],
  }
}

/** "Angka", lalu "Angka 2" bila sudah terpakai, dan seterusnya. */
export function uniqueName(base: string, used: { name: string }[]): string {
  let name = base
  for (let n = 2; used.some((u) => u.name === name); n++) name = `${base} ${n}`
  return name
}

export const statusColumn = (): Column => ({
  id: newId(),
  name: "Status",
  type: "select",
  status: true,
  options: [
    { id: newId(), name: "Not started", color: "gray", group: "todo" },
    { id: newId(), name: "In progress", color: "blue", group: "progress" },
    { id: newId(), name: "Done", color: "green", group: "done" },
  ],
})
const dateColumn = (): Column => ({
  id: newId(),
  name: "Date",
  type: "date",
})

export function defaultDatabase(type: ViewType = "table"): DatabaseConfig {
  return {
    columns: [
      { id: TITLE_COLUMN, name: "Name", type: "title" },
      statusColumn(),
      dateColumn(),
    ],
    // Jawaban formulir perlu tempat untuk dibaca.
    views: (type === "form" ? [type, "table" as const] : [type]).map((view) =>
      newView(view, { columns: [], views: [] })
    ),
  }
}

/** Nilai sel yang sah untuk tipe kolomnya; selain itu dianggap kosong. */
export const getValue = (row: Row, column: Column): Value =>
  column.type === "title"
    ? row.page.title || null
    : readValue(row.values, column)

function readValue(values: Values, column: Column): Value {
  const value = values[column.id] ?? null
  switch (valueType(column)) {
    case "checkbox":
      return value === true
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? value : null
    case "select":
      return column.options?.some((o) => o.id === value) ? value : null
    case "multi": {
      if (!Array.isArray(value)) return null
      const known = selectedOptions(column, value).map((o) => o.id)
      return known.length > 0 ? known : null
    }
    case "date":
      return parseRange(value) ? value : null
    case "file": {
      const files = Array.isArray(value) ? value.filter(isFileUrl) : []
      return files.length > 0 ? files : null
    }
    default:
      return typeof value === "string" && value !== "" ? value : null
  }
}

// ── Nomor otomatis ───────────────────────────────────────────────────────────

/**
 * Nomor untuk baris yang belum punya, menurut urutan dibuatnya. Baris salinan
 * membawa nomor aslinya, jadi yang lebih baru mendapat nomor sendiri. Nomor
 * baris yang sudah dihapus tidak dipakai lagi.
 */
export function numberRows(
  pages: Page[],
  { next = 1 }: Pick<Column, "next">,
  numberOf: (row: string) => Value | undefined
) {
  const taken = new Set<number>()
  const missing: string[] = []
  const oldest = [...pages].sort((a, b) =>
    a.created === b.created ? byPosition(a, b) : a.created < b.created ? -1 : 1
  )
  for (const { id } of oldest) {
    const number = numberOf(id)
    if (typeof number === "number" && !taken.has(number)) taken.add(number)
    else missing.push(id)
  }
  let free = [...taken].reduce((max, n) => Math.max(max, n + 1), next)
  const numbers = missing.map((id): [row: string, number: number] => [
    id,
    free++,
  ])
  return { numbers, next: free }
}

// ── Beberapa baris sekaligus ─────────────────────────────────────────────────

const listOf = (value: Value) => (Array.isArray(value) ? value : [])

/** Yang sama di semua baris; untuk daftar, anggota yang ada di semuanya. */
function common(values: Value[]): Value {
  const [first = null, ...rest] = values
  if (values.some(Array.isArray)) {
    const shared = listOf(first).filter((id) =>
      rest.every((value) => listOf(value).includes(id))
    )
    return shared.length > 0 ? shared : null
  }
  return rest.every((value) => value === first) ? first : null
}

export const sameValue = (a: Value | undefined, b: Value | undefined) =>
  a === b ||
  (Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((item, i) => item === b[i]))

/** Isi kolom yang sama di semua baris, atau kosong bila berbeda-beda. */
export const sharedValue = (rows: Row[], column: Column): Value =>
  common(rows.map((row) => getValue(row, column)))

/**
 * Isi baru tiap baris setelah isi bersamanya diubah menjadi `next`. Pada
 * daftar, hanya yang ditambah atau dilepas yang berubah; milik masing-masing
 * baris tetap ada.
 */
export function changeMany(values: Value[], next: Value): Value[] {
  if (!Array.isArray(next) && !values.some(Array.isArray)) {
    return values.map(() => next)
  }
  const before = listOf(common(values))
  const added = listOf(next).filter((id) => !before.includes(id))
  const removed = before.filter((id) => !listOf(next).includes(id))
  return values.map((value) => {
    const own = listOf(value).filter((id) => !removed.includes(id))
    const result = [...own, ...added.filter((id) => !own.includes(id))]
    return result.length > 0 ? result : null
  })
}

// ── Menampilkan dan membaca ketikan ──────────────────────────────────────────

export const isChoice = (type: ColumnType) =>
  type === "select" || type === "multi"

/** Letak tiap pilihan. Relasi bisa punya ribuan, jadi tidak dicari berulang. */
const optionIndexes = new WeakMap<SelectOption[], Map<Value, number>>()
function indexesOf({ options }: Column, value: Value): number[] {
  if (!options) return []
  let index = optionIndexes.get(options)
  if (!index) {
    index = new Map(options.map((option, i) => [option.id, i]))
    optionIndexes.set(options, index)
  }
  const ids = Array.isArray(value) ? value : [value]
  return ids.flatMap((id) => index.get(id) ?? [])
}

/** Pilihan yang terpasang di sebuah sel, untuk kolom tunggal maupun ganda. */
export const selectedOptions = (column: Column, value: Value): SelectOption[] =>
  indexesOf(column, value).map((i) => column.options![i])

const optionNames = (column: Column, value: Value) =>
  selectedOptions(column, value)
    .map((option) => option.name)
    .join(", ")

/** "TASK-12", atau hanya angkanya bila tanpa awalan. */
const serialText = ({ prefix }: Column, value: number) =>
  prefix ? `${prefix}-${value}` : String(value)

/** "https://www.example.com/page" menjadi "example.com". */
function siteName(text: string): string {
  const url = linkTarget(text)
  return url?.startsWith("http")
    ? new URL(url).hostname.replace(/^www\./, "")
    : text
}

/** Isi sel seperti yang tampil di layar. */
export function formatValue(column: Column, value: Value): string {
  if (value === null) return ""
  const type = valueType(column)
  if (column.type === "serial") return serialText(column, value as number)
  if (type === "number") return formatNumber(value as number, column.format)
  if (type === "date") return formatRange(String(value), column.dates)
  if (isChoice(type)) return optionNames(column, value)
  if (type === "checkbox") return value ? "Yes" : "No"
  if (type === "file") return (value as string[]).map(fileName).join(", ")
  if (type === "url" && column.appearance === "site") {
    return siteName(String(value))
  }
  return String(value)
}

/** Isi sel sebagai teks yang bisa dibaca program lain, untuk ekspor. */
export function plainValue(column: Column, value: Value): string {
  const type = valueType(column)
  if (type === "checkbox") return value ? "Yes" : "No"
  if (value === null) return ""
  if (type === "date") {
    return String(value).replaceAll("T", " ").replace("/", " → ")
  }
  if (isChoice(type)) return optionNames(column, value)
  if (column.type === "serial") return serialText(column, value as number)
  if (type === "number") return plainNumber(value as number, column.format)
  if (type === "url") return String(value)
  return formatValue(column, value)
}

const EMAIL = /^[^\s@/:?]+@[^\s@/:?]+\.[^\s@/:?]+$/
/** Kolom teks yang isinya bisa dibuka. */
export const LINK_TYPES: ColumnType[] = ["url", "email", "phone"]

/** Yang dibuka dari isi sebuah sel: situs, surat, atau panggilan. */
export function cellLink(
  { type }: Pick<Column, "type">,
  text: string
): string | undefined {
  if (type === "email") return EMAIL.test(text) ? `mailto:${text}` : undefined
  if (type !== "phone") return linkTarget(text)
  const number = text.replace(/[\s().-]/g, "")
  return /^\+?\d{3,}$/.test(number) ? `tel:${number}` : undefined
}

/** Alamat yang aman dibuka, atau undefined bila bukan tautan. */
export function linkTarget(text: string): string | undefined {
  if (EMAIL.test(text)) return `mailto:${text}`
  const url = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`
  if (!/^(https?:\/\/|mailto:|tel:)/i.test(url)) return undefined
  return URL.canParse(url) ? url : undefined
}

/** Teks awal di kotak isian. */
export const editText = (column: Column, value: Value) =>
  typeof value === "number"
    ? editNumber(value, column.format)
    : value === null
      ? ""
      : String(value)

// ── Filter ───────────────────────────────────────────────────────────────────

const textOperators: [Operator, string][] = [
  ["contains", "contains"],
  ["notContains", "does not contain"],
  ["is", "is"],
  ["isNot", "is not"],
  ["startsWith", "starts with"],
  ["endsWith", "ends with"],
  ["empty", "is empty"],
  ["notEmpty", "is not empty"],
]
const OPERATORS: Partial<Record<ColumnType, [Operator, string][]>> = {
  title: textOperators,
  text: textOperators,
  url: textOperators,
  email: textOperators,
  phone: textOperators,
  number: [
    ["is", "="],
    ["isNot", "≠"],
    ["gt", ">"],
    ["gte", "≥"],
    ["lt", "<"],
    ["lte", "≤"],
    ["between", "is between"],
    ["notBetween", "is not between"],
    ["empty", "is empty"],
    ["notEmpty", "is not empty"],
  ],
  date: [
    ["is", "is"],
    ["isNot", "is not"],
    ["lt", "is before"],
    ["gt", "is after"],
    ["lte", "is on or before"],
    ["gte", "is on or after"],
    ["between", "is between"],
    ["notBetween", "is not between"],
    ["empty", "is empty"],
    ["notEmpty", "is not empty"],
  ],
  select: [
    ["is", "is"],
    ["isNot", "is not"],
    ["empty", "is empty"],
    ["notEmpty", "is not empty"],
  ],
  multi: [
    ["contains", "contains"],
    ["containsAll", "contains all of"],
    ["notContains", "does not contain"],
    ["empty", "is empty"],
    ["notEmpty", "is not empty"],
  ],
  checkbox: [["is", "is"]],
  file: [
    ["notEmpty", "is not empty"],
    ["empty", "is empty"],
  ],
}
export const operatorsFor = (column: Column) =>
  OPERATORS[valueType(column)] ?? textOperators

export const needsValue = (operator: Operator) =>
  operator !== "empty" && operator !== "notEmpty"

/** Nilainya sepasang: dari dan sampai. */
export const isRangeOperator = (operator: Operator) =>
  operator === "between" || operator === "notBetween"

/** Kedua ujung nilainya; yang belum diisi kosong. */
export const rangeEnds = (value: Value): [from: string, to: string] => {
  const [from = "", to = ""] = [value].flat()
  return [String(from ?? ""), String(to)]
}

/** Ganti perbandingannya; nilainya ikut bila masih masuk akal. */
export function changeOperator(filter: Filter, operator: Operator): Filter {
  const next = { ...filter, operator }
  if (isRangeOperator(operator) === isRangeOperator(filter.operator)) {
    return next
  }
  // Tanpa nilai di antaranya, sepasang nilai tidak boleh tersisa.
  if (!needsValue(operator) || !needsValue(filter.operator)) {
    return { ...next, value: null }
  }
  if (!isRangeOperator(operator)) {
    const [from] = rangeEnds(filter.value)
    const isNumber = from !== "" && Number.isFinite(Number(from))
    return { ...next, value: isNumber ? Number(from) : from || null }
  }
  // Rentang yang disebut dengan namanya menjadi tanggalnya hari ini.
  const range = parseRange(resolveRange(String(filter.value)))
  if (range) {
    const { start, end } = range
    return { ...next, value: [dayOf(start), end ? dayOf(end) : ""] }
  }
  return {
    ...next,
    value: typeof filter.value === "number" ? [String(filter.value), ""] : null,
  }
}

export function newFilter(column: Column): Filter {
  return {
    id: newId(),
    column: column.id,
    operator: operatorsFor(column)[0][0],
    value: valueType(column) === "checkbox" ? true : null,
  }
}

/** Syarat supaya yang tampil hanya baris yang isi kolomnya sama. */
export function valueFilters(column: Column, value: Value): Filter[] {
  const type = valueType(column)
  const make = (operator: Operator, value: Filter["value"] = null): Filter => ({
    ...newFilter(column),
    operator,
    value,
  })
  if (type === "checkbox") return [make("is", value === true)]
  if (value === null) return [make("empty")]
  if (type === "file") return [make("notEmpty")]
  if (Array.isArray(value)) return value.map((one) => make("contains", one))
  if (type === "date") {
    return [make("is", dayOf(parseRange(value)!.start))]
  }
  return [make("is", value)]
}

/** Persempit sebuah tampilan; syaratnya yang sudah ada tetap berlaku. */
export const narrowView = (
  { filters, match = "all" }: View,
  added: FilterItem[]
): Pick<View, "filters" | "match"> =>
  match === "any" && filters.length > 1
    ? { match: "all", filters: [{ id: newId(), match, filters }, ...added] }
    : { match: "all", filters: [...filters, ...added] }

export const formulaFilter = (formula: string): Filter => ({
  id: newId(),
  column: "",
  operator: "is",
  value: true,
  formula,
})

/** Filter yang belum lengkap atau kolomnya sudah dihapus tidak menyaring. */
export function isActive(filter: Filter, columns: Column[]): boolean {
  if (filter.formula !== undefined) return true
  const column = columns.find((c) => c.id === filter.column)
  if (!column) return false
  const { operator, value } = filter
  if (!needsValue(operator)) return true
  if (!isRangeOperator(operator)) {
    return value !== null && value !== "" && !isEmptyList(value)
  }
  const type = valueType(column)
  return rangeEnds(value).every((end) =>
    type === "date"
      ? isDay(end)
      : type === "number" && end !== "" && Number.isFinite(Number(end))
  )
}
const isEmptyList = (value: Value) => Array.isArray(value) && value.length === 0

/** Syaratnya lengkap, dan masih cocok dengan jenis kolomnya. */
export function isComplete(filter: Filter, columns: Column[]): boolean {
  if (filter.formula !== undefined) return true
  const column = columns.find((c) => c.id === filter.column)
  return (
    column !== undefined &&
    !column.error &&
    operatorsFor(column).some(([operator]) => operator === filter.operator) &&
    isActive(filter, columns)
  )
}

export const isFilterGroup = (item: FilterItem): item is FilterGroup =>
  "filters" in item

export const allFilters = (items: FilterItem[]): Filter[] =>
  items.flatMap((item) =>
    isFilterGroup(item) ? allFilters(item.filters) : [item]
  )

/** Semua syarat yang berlaku, juga yang di dalam kelompok. */
export const activeFilters = (view: View, columns: Column[]) =>
  allFilters(view.filters).filter((f) => isActive(f, columns))

/** Ubah satu syarat atau kelompok di mana pun letaknya; null menghapusnya. */
export const editFilters = (
  items: FilterItem[],
  id: string,
  change: (item: FilterItem) => FilterItem | null
): FilterItem[] =>
  items.flatMap((item) => {
    if (item.id === id) return change(item) ?? []
    return isFilterGroup(item)
      ? { ...item, filters: editFilters(item.filters, id, change) }
      : item
  })

/** Tambahkan ke kelompok `group`, atau ke tingkat teratas. */
export const addFilter = (
  items: FilterItem[],
  group: string | null,
  added: FilterItem
): FilterItem[] => {
  const append = (list: FilterItem[]) =>
    list.some((item) => item.id === added.id) ? list : [...list, added]
  return group === null
    ? append(items)
    : editFilters(items, group, (item) =>
        isFilterGroup(item) ? { ...item, filters: append(item.filters) } : item
      )
}

/** Tanpa syarat atas kolom yang dihapus, dan tanpa kelompok yang jadi kosong. */
const withoutColumn = (items: FilterItem[], id: string): FilterItem[] =>
  items.flatMap((item) => {
    if (!isFilterGroup(item)) return item.column === id ? [] : item
    const filters = withoutColumn(item.filters, id)
    return filters.length > 0 || item.filters.length === 0
      ? { ...item, filters }
      : []
  })

/** Semua syarat sebuah tampilan sebagai satu kelompok. */
const rootFilter = ({
  filters,
  match = "all",
}: Pick<View, "filters" | "match">): FilterGroup => ({
  id: "",
  match,
  filters,
})

export type RowTest = (row: Row) => boolean
/** Penguji baris dari rumus syarat; null bila rumusnya tidak bisa dihitung. */
export type FormulaTest = (formula: string) => RowTest | null

/** Penguji baris, atau null bila tidak ada syarat yang berlaku. */
export function filterTest(
  item: FilterItem,
  columns: Column[],
  formulaTest?: FormulaTest,
  now = today()
): RowTest | null {
  if (!isFilterGroup(item)) {
    if (item.formula !== undefined) return formulaTest?.(item.formula) ?? null
    if (!isActive(item, columns)) return null
    const column = columns.find((c) => c.id === item.column)!
    const test = valueTest(item, column, now)
    return (row) => test(getValue(row, column))
  }
  const tests = item.filters.flatMap(
    (f) => filterTest(f, columns, formulaTest, now) ?? []
  )
  if (tests.length === 0) return null
  return item.match === "any"
    ? (row) => tests.some((test) => test(row))
    : (row) => tests.every((test) => test(row))
}

const lower = (text: string) => text.toLocaleLowerCase("en")

/** Kebalikan sebuah syarat; yang kosong ikut lolos di sini. */
const OPPOSITES: Partial<Record<Operator, Operator>> = {
  isNot: "is",
  notContains: "contains",
  notBetween: "between",
}

export const matches = (
  row: Row,
  filter: Filter,
  column: Column,
  now = today()
): boolean => valueTest(filter, column, now)(getValue(row, column))

/** Penguji isi sel. Yang sama untuk semua baris cukup disiapkan sekali. */
function valueTest(
  filter: Filter,
  column: Column,
  now: string
): (value: Value) => boolean {
  const { operator } = filter
  if (operator === "empty") return (value) => value === null
  if (operator === "notEmpty") return (value) => value !== null
  const opposite = OPPOSITES[operator]
  if (opposite) {
    const test = valueTest({ ...filter, operator: opposite }, column, now)
    return (value) => !test(value)
  }
  const test = filledTest(filter, valueType(column), now)
  return (value) => value !== null && test(value)
}

/** Untuk sel yang berisi, tanpa syarat yang berupa kebalikan. */
function filledTest(
  { operator, value: wanted }: Filter,
  type: ColumnType,
  now: string
): (value: Exclude<Value, null>) => boolean {
  const choices = [wanted].flat().map(String)
  if (type === "multi" || type === "file") {
    return (value) => {
      const has = (id: string) => (value as string[]).includes(id)
      return operator === "containsAll" ? choices.every(has) : choices.some(has)
    }
  }
  if (type === "select") return (value) => choices.includes(String(value))
  if (type === "date") {
    const span = wantedDays({ operator, value: wanted }, now)
    if (!span) return () => false
    const [from, to] = span
    return (value) => {
      const range = parseRange(value)!
      const start = dayOf(range.start)
      switch (operator) {
        case "lt":
          return start < from
        case "lte":
          return start <= to
        case "gt":
          return start > to
        case "gte":
          return start >= from
        default:
          // Rentang cocok "pada" setiap hari yang dilewatinya.
          return start <= to && from <= dayOf(range.end ?? range.start)
      }
    }
  }
  if (operator === "between") {
    const [from, to] = rangeEnds(wanted)
      .map(Number)
      .sort((a, b) => a - b)
    return (value) => from <= Number(value) && Number(value) <= to
  }
  const right = typeof wanted === "string" ? lower(wanted) : wanted!
  return (value) => {
    const left = typeof value === "string" ? lower(value) : value
    switch (operator) {
      case "contains":
        return String(left).includes(String(right))
      case "startsWith":
        return String(left).startsWith(String(right))
      case "endsWith":
        return String(left).endsWith(String(right))
      case "is":
        return left === (typeof left === "string" ? String(right) : right)
      case "gt":
        return left > right
      case "gte":
        return left >= right
      case "lt":
        return left < right
      case "lte":
        return left <= right
      default:
        return false
    }
  }
}

/** Hari pertama dan terakhir yang dimaksud sebuah syarat tanggal. */
function wantedDays(
  { operator, value }: Pick<Filter, "operator" | "value">,
  now: string
): [from: string, to: string] | null {
  if (isRangeOperator(operator)) {
    const [from, to] = rangeEnds(value).sort()
    return [from, to]
  }
  const range = parseRange(resolveRange(String(value), now))
  return range && [dayOf(range.start), dayOf(range.end ?? range.start)]
}

// ── Urutan ───────────────────────────────────────────────────────────────────

const collator = new Intl.Collator("en", { numeric: true })

export function compareRows(
  a: Row,
  b: Row,
  { column, direction }: Sort,
  all: Column[]
) {
  const definition = all.find((c) => c.id === column)
  if (!definition) return 0
  const left = getValue(a, definition)
  const right = getValue(b, definition)
  // Yang kosong selalu di bawah, ke arah mana pun urutannya.
  if (left === null || right === null) {
    return Number(left === null) - Number(right === null)
  }
  let result: number
  const type = valueType(definition)
  if (isChoice(type)) {
    const [a, b] = [left, right].map((v) => indexesOf(definition, v))
    const index = a.findIndex((n, i) => n !== b[i])
    // Daftar yang menjadi awalan daftar lain didahulukan.
    result = index < 0 ? a.length - b.length : a[index] - (b[index] ?? -1)
  } else if (type === "date") {
    result = left < right ? -1 : left > right ? 1 : 0
  } else if (typeof left === "string") {
    result = collator.compare(left, String(right))
  } else {
    result = Number(left) - Number(right)
  }
  return direction === "asc" ? result : -result
}

/** Baris yang tampil. `keep` tetap tampil walau tidak lolos filter. */
export function applyView(
  rows: Row[],
  view: View,
  columns: Column[],
  keep: ReadonlySet<string> = new Set(),
  formulaTest?: FormulaTest,
  now = today()
): Row[] {
  const passes = filterTest(rootFilter(view), columns, formulaTest, now)
  return rows
    .filter((row) => keep.has(row.page.id) || !passes || passes(row))
    .sort((a, b) => {
      for (const sort of view.sorts) {
        const result = compareRows(a, b, sort, columns)
        if (result !== 0) return result
      }
      return byPosition(a.page, b.page)
    })
}

/** Baris yang memuat setiap kata yang dicari, di sel mana pun. */
export function searchRows(
  rows: Row[],
  query: string,
  columns: Column[],
  keep: ReadonlySet<string> = new Set()
): Row[] {
  const words = lower(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return rows
  return rows.filter((row) => {
    if (keep.has(row.page.id)) return true
    const text = columns
      .map((column) => {
        const value = getValue(row, column)
        // Centang dicari lewat filter; "true" bukan tulisan pengguna.
        if (value === null || typeof value === "boolean") return ""
        return `${formatValue(column, value)} ${plainValue(column, value)}`
      })
      .join("\n")
    return words.every((word) => lower(text).includes(word))
  })
}

/**
 * Nilai awal baris baru supaya cocok dengan filter yang sedang aktif. Namanya
 * hanya ikut bila diminta: di tabel, pengguna mengetiknya sendiri.
 */
export function valuesFromFilters(
  view: Pick<View, "filters" | "match">,
  columns: Column[],
  withTitle = false,
  now = today()
): Values {
  const values: Values = {}
  /** Mengembalikan true bila ada kolom yang terisi. */
  const fill = (item: FilterItem): boolean => {
    if (isFilterGroup(item)) {
      // Dari "salah satu", satu syarat sudah cukup.
      return item.match === "any"
        ? item.filters.some(fill)
        : item.filters.map(fill).includes(true)
    }
    if (item.formula !== undefined || !isActive(item, columns)) return false
    const column = columns.find((c) => c.id === item.column)!
    if (column.type === "title") {
      if (!withTitle || item.operator !== "is") return false
      values[column.id] = item.value
      return true
    }
    if (!isStored(column)) return false
    const type = valueType(column)
    const { operator, value } = item
    if (type === "multi" && operator.startsWith("contains")) {
      const chosen = (values[column.id] ?? []) as string[]
      const wanted = [value].flat().map(String)
      // Salah satu pilihannya sudah cukup, kecuali diminta semuanya.
      const needed =
        operator === "containsAll"
          ? wanted
          : wanted.some((id) => chosen.includes(id))
            ? []
            : wanted.slice(0, 1)
      values[column.id] = [...new Set([...chosen, ...needed])]
    } else if (
      type === "date" &&
      (operator === "is" || operator === "between")
    ) {
      const span = wantedDays(item, now)
      if (!span) return false
      const [from, to] = span
      // Hari ini bila masih di dalam rentangnya.
      values[column.id] = from <= now && now <= to ? now : from
    } else if (operator === "is") {
      values[column.id] =
        type === "select" && Array.isArray(value) ? value[0] : value
    } else return false
    return true
  }
  fill(rootFilter(view))
  return values
}

// ── Tampilan yang disusun menurut sebuah kolom ───────────────────────────────

const VIEW_COLUMN: Partial<Record<ViewType, ColumnType>> = {
  board: "select",
  calendar: "date",
  timeline: "date",
}

/** Kolom yang bisa dipakai tampilan ini untuk menyusun barisnya. */
export const viewColumns = (view: View, columns: Column[]) =>
  columns.filter((c) => c.type === VIEW_COLUMN[view.type])

/** Bila kolom pilihannya sudah dihapus, pakai kolom lain yang sejenis. */
export function viewColumn(view: View, columns: Column[]): Column | undefined {
  const candidates = viewColumns(view, columns)
  return candidates.find((c) => c.id === view.column) ?? candidates[0]
}

/** Tampilan yang memperlihatkan isi kolom, jadi kolomnya bisa disembunyikan. */
export const showsColumns = ({ type }: View) =>
  type === "table" || type === "board" || type === "list" || type === "gallery"

/** Kolom yang menjadi pertanyaan formulir; hasil hitungan tidak bisa diisi. */
export const formColumns = (view: View, columns: Column[]) =>
  visibleColumns(columns, view.hidden).filter(
    (c) =>
      !isComputed(c) && !c.error && c.type !== "button" && c.type !== "file"
  )

/** Sebutan untuk yang diharapkan di kolom angka ini. */
export const numberName = (format?: NumberFormat) =>
  format?.style === "duration" ? "duration, such as 1:30 or 45m" : "number"

/** Isian formulir per ID kolom. Angka masih berupa ketikannya. */
export type Answers = Record<string, Value>

/** Periksa isian formulir dan ubah menjadi isi baris. */
export function readAnswers(
  answers: Answers,
  questions: Column[],
  required: string[]
) {
  const values: Values = {}
  const errors: Record<string, string> = {}
  let title = ""
  for (const { id, type, format } of questions) {
    const answer = answers[id] ?? null
    let value = typeof answer === "string" ? answer.trim() || null : answer
    if (type === "number" && typeof value === "string") {
      const number = readNumber(value, format)
      if (number === undefined) {
        errors[id] = `Enter a ${numberName(format)}.`
      }
      value = number ?? null
    }
    const empty =
      value === null ||
      value === false ||
      (Array.isArray(value) && value.length === 0)
    if (empty) {
      if (required.includes(id)) errors[id] ??= "This question is required."
    } else if (type === "title") title = String(value)
    else values[id] = value
  }
  // Bukan dari urutan `errors`: ID yang seluruhnya angka selalu didahulukan.
  const wrong = questions.find(({ id }) => errors[id])?.id
  return { title, values, errors, wrong }
}

/** Disembunyikan di semua tampilan tabelnya, jadi jarang perlu dilihat. */
export function alwaysHidden(views: View[]): string[] {
  const [first, ...rest] = views.filter((v) => v.type === "table")
  return (first?.hidden ?? []).filter((id) =>
    rest.every((v) => v.hidden?.includes(id))
  )
}

/** Kapan kolom ini terlihat di halaman barisnya. */
export const onPage = ({ id, onPage }: Column, views: View[]): OnPage =>
  onPage ?? (alwaysHidden(views).includes(id) ? "hidden" : "always")

/** Kolom di halaman sebuah baris, dan ID yang dilipat karena jarang perlu. */
export function rowColumns(
  columns: Column[],
  { views, automations }: Pick<DatabaseConfig, "views" | "automations">,
  row: Row
): { columns: Column[]; tucked: string[] } {
  const ordered = orderedColumns(
    columns,
    automations?.rowOrder ?? columnOrder(views)
  ).filter((c) => c.type !== "title")
  const isTucked = (column: Column) => {
    const shown = onPage(column, views)
    if (shown !== "filled") return shown === "hidden"
    if (column.type === "button") return false
    const value = getValue(row, column)
    return (
      value === null || value === "" || (Array.isArray(value) && !value.length)
    )
  }
  return { columns: ordered, tucked: ordered.filter(isTucked).map((c) => c.id) }
}

/**
 * Urutan kolom sebuah tampilan. Kolom hanya bisa digeser di tabel, jadi
 * tampilan lain dan halaman barisnya mengikuti tabel yang pertama.
 */
export const columnOrder = (views: View[], view?: View) =>
  view?.type === "table"
    ? view.order
    : (view?.order ?? views.find((v) => v.type === "table")?.order)

/**
 * Kolom yang belum tercatat ada di akhir, kecuali nama barisnya: ia pertama
 * sampai digeser.
 */
export function orderedColumns(columns: Column[], order?: string[]): Column[] {
  if (!order) return columns
  const places = new Map(order.map((id, index) => [id, index]))
  const placeOf = ({ id, type }: Column) =>
    places.get(id) ?? (type === "title" ? -1 : order.length)
  return [...columns].sort((a, b) => placeOf(a) - placeOf(b))
}
const orderedIds = ({ columns }: DatabaseConfig, { order }: View) =>
  orderedColumns(columns, order).map((c) => c.id)

/** Kolom yang tidak disembunyikan di tampilan ini. Nama selalu tampil. */
export const visibleColumns = (columns: Column[], hidden: string[] = []) =>
  columns.some((c) => c.type !== "title" && hidden.includes(c.id))
    ? columns.filter((c) => c.type === "title" || !hidden.includes(c.id))
    : columns

/** Kolom pilihan yang mewarnai linimasa; bawaannya yang pertama. */
export function colorColumn(view: View, columns: Column[]): Column | undefined {
  if (view.color === "") return undefined
  const candidates = columns.filter((c) => c.type === "select")
  return candidates.find((c) => c.id === view.color) ?? candidates[0]
}

/** Baris per nilai kolomnya, dengan urutan yang dipertahankan. */
export function groupRows(rows: Row[], column: Column): Map<Value, Row[]> {
  const groups = new Map<Value, Row[]>()
  for (const row of rows) {
    const value = getValue(row, column)
    const group = groups.get(value)
    if (group) group.push(row)
    else groups.set(value, [row])
  }
  return groups
}

const VIEW_NAMES: Record<ViewType, string> = {
  table: "Table",
  board: "Board",
  calendar: "Calendar",
  timeline: "Timeline",
  list: "List",
  gallery: "Gallery",
  chart: "Chart",
  pivot: "Pivot table",
  form: "Form",
}

export function newView(
  type: ViewType,
  { views }: DatabaseConfig,
  name?: string
): View {
  const order = columnOrder(views)
  return {
    id: newId(),
    name: uniqueName(name ?? VIEW_NAMES[type], views),
    type,
    filters: [],
    sorts: [],
    // Tabel baru mulai dari urutan yang sudah dikenal.
    ...(type === "table" && order && { order }),
  }
}

/**
 * Tampilan yang sama dengan wujud lain. Kolom utamanya diingat untuk tiap
 * jenis, karena artinya berbeda: kelompok di tabel, tanggal di kalender.
 */
export function retypeView(view: View, type: ViewType, views: View[]): View {
  if (view.type === type) return view
  const { name, column, columnOf } = view
  const others = views.filter((v) => v.id !== view.id)
  const grouped = (t: ViewType) => t === "table" || t === "board"
  const known = { ...columnOf, [view.type]: column }
  return {
    ...view,
    type,
    // Nama yang ditulis sendiri tidak diganti.
    name:
      name.replace(/ \d+$/, "") === VIEW_NAMES[view.type]
        ? uniqueName(VIEW_NAMES[type], others)
        : name,
    columnOf: known,
    column:
      known[type] ?? (grouped(type) && grouped(view.type) ? column : undefined),
  }
}

/** Kolom baru bila tabelnya belum punya kolom yang dibutuhkan tampilan ini. */
export function missingColumn(view: View, columns: Column[]) {
  if (!VIEW_COLUMN[view.type] || viewColumn(view, columns)) return undefined
  return view.type === "board" ? statusColumn() : dateColumn()
}

// ── Mengubah susunan kolom ───────────────────────────────────────────────────
// Semuanya aman diterapkan ulang ke versi yang lebih baru dari tab lain.

export type Change = (config: DatabaseConfig) => DatabaseConfig

export const addColumn =
  (column: Column): Change =>
  (config) =>
    config.columns.some((c) => c.id === column.id)
      ? config
      : { ...config, columns: [...config.columns, column] }

/** Nama pasangan kolom yang mencatat induk dan bagian sebuah baris. */
export const NEST_PAIR: [string, string] = ["Parent item", "Sub-items"]

/**
 * Relasi dua arah ke tabel yang sama, tersembunyi sampai ditampilkan. Yang
 * pertama menunjuk ke atas.
 */
export function hiddenPair(
  table: string,
  [name, reverseName]: [string, string]
): { ids: [string, string]; add: Change } {
  const [id, reverse] = [newId(), newId()]
  return {
    ids: [id, reverse],
    add: (config) => {
      const column = (own: string, wanted: string, back?: string): Column => ({
        id: own,
        name: uniqueName(wanted, config.columns),
        type: "relation",
        relation: { table, ...(back && { column: back }) },
      })
      return {
        ...config,
        columns: [
          ...config.columns,
          column(id, name),
          column(reverse, reverseName, id),
        ],
        views: config.views.map((v) => ({
          ...v,
          hidden: [...(v.hidden ?? []), id, reverse],
        })),
      }
    },
  }
}

/** Tambahkan kolom tepat di sebelah kolom `beside`. */
export const insertColumn =
  (column: Column, side: "left" | "right", beside: string): Change =>
  (config) => {
    if (config.columns.some((c) => c.id === column.id)) return config
    const index = config.columns.findIndex((c) => c.id === beside)
    if (index < 0) return addColumn(column)(config)
    const columns = [...config.columns]
    columns.splice(side === "left" ? index : index + 1, 0, column)
    const views = config.views.map((view) => {
      if (!view.order) return view
      const order = orderedIds(config, view)
      const at = order.indexOf(beside)
      order.splice(side === "left" ? at : at + 1, 0, column.id)
      return { ...view, order }
    })
    return { ...config, columns, views }
  }

/** Sembunyikan atau tampilkan sebuah kolom di satu tampilan. */
export const showPart = (viewId: string, part: ViewPart, show: boolean) =>
  changeView(viewId, ({ without = [] }) => {
    const next = without.filter((p) => p !== part)
    if (!show) next.push(part)
    return { without: next.length > 0 ? next : undefined }
  })

export const hideColumn = (viewId: string, id: string, hide: boolean) =>
  changeView(viewId, ({ hidden = [] }) => ({
    hidden: [...hidden.filter((h) => h !== id), ...(hide ? [id] : [])],
  }))

export const changeColumn =
  (id: string, change: (column: Column) => Partial<Column>): Change =>
  (config) => ({
    ...config,
    columns: config.columns.map((c) =>
      c.id === id ? { ...c, ...change(c) } : c
    ),
  })

/** Urut menurut tahapnya, lalu menurut abjad bila kolomnya diatur begitu. */
export function arrangeOptions(
  { status, sorted }: Pick<Column, "status" | "sorted">,
  options: SelectOption[]
): SelectOption[] {
  if (!status && !sorted) return options
  const direction = sorted === "desc" ? -1 : 1
  const stage = (o: SelectOption) => STATUS_GROUPS.indexOf(groupOf(o))
  return [...options].sort(
    (a, b) =>
      (status ? stage(a) - stage(b) : 0) ||
      (sorted
        ? direction *
          a.name.localeCompare(b.name, "en", {
            numeric: true,
            sensitivity: "base",
          })
        : 0)
  )
}

export const addOption = (id: string, option: SelectOption) =>
  changeColumn(id, ({ options = [], ...column }) => ({
    options: options.some((o) => o.id === option.id)
      ? options
      : arrangeOptions(column, [...options, option]),
  }))

/** Rapikan lagi setelah namanya selesai diketik. */
export const settleOptions = (id: string) =>
  changeColumn(id, ({ options = [], ...column }) => ({
    options: arrangeOptions(column, options),
  }))

/** Urutkan menurut abjad, atau kosong untuk menyusunnya sendiri. */
export const sortOptions = (id: string, sorted: Column["sorted"]) =>
  changeColumn(id, ({ options = [], status }) => ({
    sorted,
    options: arrangeOptions({ status, sorted }, options),
  }))

/** Letakkan sebuah pilihan sebelum `before`, atau di akhir tahapnya. */
export const placeOption = (
  id: string,
  optionId: string,
  before: string | null,
  group?: StatusGroup
) =>
  changeColumn(id, ({ options = [], status }) => {
    const moved = options.find((o) => o.id === optionId)
    if (!moved || before === optionId) return {}
    const others = options.filter((o) => o.id !== optionId)
    const at = others.findIndex((o) => o.id === before)
    others.splice(at < 0 ? others.length : at, 0, {
      ...moved,
      ...(group && { group }),
    })
    // Yang disusun sendiri tidak lagi urut abjad.
    return { sorted: undefined, options: arrangeOptions({ status }, others) }
  })

/** Bagi pilihannya ke dalam tahap, atau jadikan pilihan biasa lagi. */
export const setStatus = (id: string, status: boolean) =>
  changeColumn(id, (column) => statusOf(column, status))

export function statusOf(
  { options = [], sorted }: Column,
  status: boolean
): Partial<Column> {
  if (!status) return { status: undefined }
  // Tanpa keterangan lain, yang pertama belum mulai dan yang terakhir selesai.
  const usual = (index: number): StatusGroup =>
    index === 0 ? "todo" : index === options.length - 1 ? "done" : "progress"
  const grouped = options.some((o) => o.group)
    ? options
    : options.map((option, index) => ({ ...option, group: usual(index) }))
  return { status, options: arrangeOptions({ status, sorted }, grouped) }
}

export const changeOption = (
  id: string,
  optionId: string,
  patch: Partial<SelectOption>
) =>
  changeColumn(id, ({ options = [] }) => ({
    options: options.map((o) => (o.id === optionId ? { ...o, ...patch } : o)),
  }))

export const removeOption = (id: string, optionId: string) =>
  changeColumn(id, ({ options = [] }) => ({
    options: options.filter((o) => o.id !== optionId),
  }))

/**
 * Pindahkan kolom ke sebelah kiri `before`, atau ke paling kanan, di satu
 * tampilan saja.
 */
export const placeColumn =
  (viewId: string, id: string, before: string | null): Change =>
  (config) =>
    changeView(viewId, (view) => {
      const ids = orderedIds(config, view)
      if (!ids.includes(id) || id === before) return {}
      const order = ids.filter((other) => other !== id)
      const index = before === null ? -1 : order.indexOf(before)
      order.splice(index < 0 ? order.length : index, 0, id)
      return {
        order,
        // Batas kolom beku yang dipindah digantikan kolom di kirinya, supaya
        // kolom lain tidak ikut membeku atau terlepas.
        ...(view.frozen === id && { frozen: ids[ids.indexOf(id) - 1] }),
      }
    })(config)

/** Seperti placeColumn, di halaman semua baris tabel ini. */
export const placeInRows =
  (id: string, before: string | null): Change =>
  (config) => {
    const order = orderedColumns(
      config.columns,
      config.automations?.rowOrder ?? columnOrder(config.views)
    ).map((c) => c.id)
    if (!order.includes(id) || id === before) return config
    const rowOrder = order.filter((other) => other !== id)
    const index = before === null ? -1 : rowOrder.indexOf(before)
    rowOrder.splice(index < 0 ? rowOrder.length : index, 0, id)
    return { ...config, automations: { ...config.automations, rowOrder } }
  }

/** Kolom-kolom `ids` paling atas di halaman barisnya, dengan urutan itu. */
export const orderInRows =
  (ids: string[]): Change =>
  (config) => {
    const rest = orderedColumns(
      config.columns,
      config.automations?.rowOrder ?? columnOrder(config.views)
    ).flatMap((c) => (ids.includes(c.id) ? [] : c.id))
    const rowOrder = [...new Set(ids), ...rest]
    return { ...config, automations: { ...config.automations, rowOrder } }
  }

/** Hitungan bawah kolom `id` dipindah ke kolom `next`, atau dibuang. */
function moveCalculation(view: View, id: string, next?: string): View {
  if (!view.calculations?.[id]) return { ...view }
  const { [id]: moved, ...calculations } = view.calculations
  if (next) calculations[next] = moved
  return { ...view, calculations }
}

/** Tampilan yang memakai kolom `id` memakai penggantinya. */
function moveView(view: View, id: string, next: string): View {
  const moved = moveCalculation(view, id, next)
  if (view.column === id) moved.column = next
  if (view.subgroup?.column === id) {
    moved.subgroup = { ...view.subgroup, column: next }
  }
  if (view.color === id) moved.color = next
  if (view.nest === id) moved.nest = next
  if (view.dependency?.column === id) {
    moved.dependency = { ...view.dependency, column: next }
  }
  moved.colors = view.colors?.map((rule) => ({
    ...rule,
    when: rule.when.column === id ? { ...rule.when, column: next } : rule.when,
    column: rule.column === id ? next : rule.column,
  }))
  if (view.chart) {
    const { chart } = view
    const swap = (column?: string) => (column === id ? next : column)
    moved.chart = {
      ...chart,
      measure: swap(chart.measure),
      split: swap(chart.split),
      x: swap(chart.x),
      second: chart.second && {
        ...chart.second,
        measure: swap(chart.second.measure),
      },
      compare: chart.compare && {
        ...chart.compare,
        column: swap(chart.compare.column)!,
      },
    }
  }
  if (view.pivot) {
    const { measure, across } = view.pivot
    moved.pivot = {
      ...view.pivot,
      measure: measure === id ? next : measure,
      across: across === id ? next : across,
    }
  }
  if (view.form?.required?.includes(id)) {
    const required = view.form.required.map((r) => (r === id ? next : r))
    moved.form = { ...view.form, required }
  }
  if (view.frozen === id) moved.frozen = next
  if (view.hidden?.includes(id)) {
    moved.hidden = view.hidden.map((h) => (h === id ? next : h))
  }
  if (view.order?.includes(id)) {
    moved.order = view.order.map((o) => (o === id ? next : o))
  }
  return moved
}

/** Yang menyebut kolom `id` di tabelnya sendiri; tanpa `next`, dibuang. */
const moveOwnSteps = (steps: Step[], id: string, next?: string) =>
  steps.map((step): Step => {
    if (step.kind === "fill") {
      return { ...step, values: step.values.flatMap(moveTo(id, next)) }
    }
    if (step.kind === "open" && step.column === id) {
      return { ...step, column: next }
    }
    if (step.kind === "add" && step.link === id) {
      return { ...step, link: next }
    }
    return step
  })
const moveTo =
  (id: string, next?: string) =>
  <T extends { column?: string }>(item: T): T[] =>
    item.column !== id ? [item] : next ? [{ ...item, column: next }] : []

const moveFilter = (item: FilterItem, id: string, next: string): FilterItem =>
  isFilterGroup(item)
    ? { ...item, filters: item.filters.map((f) => moveFilter(f, id, next)) }
    : item.column === id
      ? { ...item, column: next }
      : item

/**
 * Kolom `id` di tombol, pengingat, aturan, dan baris berulang diarahkan ke
 * `next`, atau dibuang bila kolomnya dihapus.
 */
function moveAutomation(
  { columns, automations }: DatabaseConfig,
  id: string,
  next?: string
): Pick<DatabaseConfig, "columns" | "automations"> {
  const move = moveTo(id, next)
  return {
    columns: columns.map((column) => {
      const { steps, reminder } = column
      if (steps) {
        return {
          ...column,
          steps: moveOwnSteps(steps, id, next),
        }
      }
      if (reminder?.unless?.column === id) {
        const [unless] = move(reminder.unless)
        return { ...column, reminder: { ...reminder, unless } }
      }
      return column
    }),
    ...(automations && {
      automations: {
        ...automations,
        rules: automations.rules?.flatMap((rule) => {
          // Tanpa salah satu syaratnya, ia akan berjalan terlalu sering.
          const lost =
            !next && allFilters([rule.when]).some((f) => f.column === id)
          const then = rule.then.flatMap(move)
          const steps = rule.steps && moveOwnSteps(rule.steps, id, next)
          if (lost || (then.length === 0 && !steps?.length)) return []
          return [
            {
              ...rule,
              when: next ? moveFilter(rule.when, id, next) : rule.when,
              then,
              ...(steps && { steps }),
            },
          ]
        }),
        repeats: automations.repeats?.map((repeat) =>
          repeat.column === id ? { ...repeat, column: next } : repeat
        ),
        ...(automations.rowOrder && {
          rowOrder: automations.rowOrder.flatMap((other) =>
            other !== id ? [other] : next ? [next] : []
          ),
        }),
      },
    }),
  }
}

/** `target` adalah tabel dari baris tempat rumusnya berdiri, bila lain. */
type FormulaChange = (formula: string, target?: string) => string

const mapContent = <T extends Content>(
  item: T,
  change: FormulaChange,
  target?: string
): T =>
  item.kind === "formula"
    ? { ...item, value: change(String(item.value), target) }
    : item
const mapFilter = (
  item: Filter,
  change: FormulaChange,
  target?: string
): Filter =>
  item.formula === undefined
    ? item
    : { ...item, formula: change(item.formula, target) }
const mapFilters = (
  items: FilterItem[],
  change: FormulaChange,
  target?: string
): FilterItem[] =>
  items.map((item) =>
    isFilterGroup(item)
      ? { ...item, filters: mapFilters(item.filters, change, target) }
      : mapFilter(item, change, target)
  )

/** Ubah semua rumus di langkah-langkah tombol. */
export const mapSteps = (steps: Step[], change: FormulaChange): Step[] =>
  steps.map((step): Step => {
    switch (step.kind) {
      case "fill":
      case "add":
        return {
          ...step,
          values: step.values.map((v) => mapContent(v, change)),
        }
      case "change":
        return {
          ...step,
          filters: mapFilters(step.filters, change, step.table),
          values: step.values.map((v) => mapContent(v, change, step.table)),
        }
      case "duplicate":
      case "delete":
      case "show":
      case "export":
      case "push":
        return step.filters
          ? {
              ...step,
              filters: mapFilters(step.filters, change, step.table),
            }
          : step
      case "open":
        return step.formula === undefined
          ? step
          : { ...step, formula: change(step.formula) }
      case "copy":
      case "control":
        return { ...step, content: mapContent(step.content, change) }
      default:
        return step
    }
  })

export const mapLook = (look: ButtonLook, change: FormulaChange) => ({
  ...look,
  ...(look.label && { label: change(look.label) }),
  ...(look.disabled && { disabled: change(look.disabled) }),
  ...(look.message?.kind === "formula" && {
    message: { ...look.message, value: change(String(look.message.value)) },
  }),
})

/**
 * Ubah semua rumus di sebuah tabel. `target` diisi untuk rumus yang berdiri di
 * baris yang dipilih tombol, bukan di baris tabel ini.
 */
export function mapFormulas(
  config: DatabaseConfig,
  change: FormulaChange
): DatabaseConfig {
  const { automations } = config
  return {
    ...config,
    columns: config.columns.map((column) => {
      const { formula, initial, steps, look } = column
      if (!formula && !initial && !steps && !look) return column
      return {
        ...column,
        ...(formula && { formula: change(formula) }),
        ...(initial && { initial: mapContent(initial, change) }),
        ...(steps && { steps: mapSteps(steps, change) }),
        ...(look && { look: mapLook(look, change) }),
      }
    }),
    views: config.views.map((view) => ({
      ...view,
      filters: mapFilters(view.filters, change),
      ...(view.colors && {
        colors: view.colors.map((rule) => ({
          ...rule,
          when: mapFilter(rule.when, change),
        })),
      }),
    })),
    ...(automations && {
      automations: {
        ...automations,
        ...(automations.rules && {
          rules: automations.rules.map((rule) => ({
            ...rule,
            then: rule.then.map((v) => mapContent(v, change)),
            ...(rule.steps && { steps: mapSteps(rule.steps, change) }),
          })),
        }),
        ...(automations.schedules && {
          schedules: automations.schedules.map((schedule) => ({
            ...schedule,
            steps: mapSteps(schedule.steps, change),
          })),
        }),
      },
    }),
  }
}

const retargetSteps = (
  steps: Step[],
  table: string,
  id: string,
  next: string
) =>
  steps.map((step): Step =>
    (step.kind === "add" || step.kind === "change") && step.table === table
      ? {
          ...step,
          values: step.values.map((v) =>
            v.column === id ? { ...v, column: next } : v
          ),
        }
      : step
  )

/**
 * Yang membaca atau mengisi kolom `id` di `table` dari tabel ini memakai
 * penggantinya, `next`.
 */
export const retargetColumn =
  (table: string, id: string, next: string): Change =>
  (config) => {
    const moved = mapFormulas(config, (formula, target) => {
      const outside = formula.replaceAll(
        `{${table}/${id}}`,
        `{${table}/${next}}`
      )
      return target === table
        ? outside.replaceAll(`{${id}}`, `{${next}}`)
        : outside
    })
    const rules = moved.automations?.rules
    // Syaratnya sengaja tidak ikut: nilainya belum tentu cocok dengan jenis
    // yang baru, dan tombolnya tidak boleh mengubah baris yang salah.
    return {
      ...moved,
      columns: moved.columns.map((column) => {
        const { rollup, steps } = column
        if (steps) {
          return {
            ...column,
            steps: retargetSteps(steps, table, id, next),
          }
        }
        if (rollup?.column !== id) return column
        const relation = config.columns.find((c) => c.id === rollup.relation)
        return relation?.relation?.table === table
          ? { ...column, rollup: { ...rollup, column: next } }
          : column
      }),
      ...(rules?.some(({ steps }) => steps) && {
        automations: {
          ...moved.automations,
          rules: rules.map((rule) =>
            rule.steps
              ? { ...rule, steps: retargetSteps(rule.steps, table, id, next) }
              : rule
          ),
        },
      }),
    }
  }

/** Ganti kolom `id` di tempatnya; yang memakainya di tabel ini ikut berpindah. */
export const replaceColumn =
  (id: string, column: Column): Change =>
  (current) => {
    const config = mapFormulas(current, (formula, target) => {
      const prefix = target === undefined ? "" : BUTTON_ROW
      return formula.replaceAll(`{${prefix}${id}}`, `{${prefix}${column.id}}`)
    })
    const moved = moveAutomation(config, id, column.id)
    return {
      ...moved,
      columns: moved.columns.map((c) =>
        c.id === id
          ? c.was?.includes(column.id)
            ? // Penggantiannya diurungkan.
              column
            : { ...column, was: [...(c.was ?? []), id] }
          : c
      ),
      views: config.views.map((view) => ({
        ...moveView(view, id, column.id),
        sorts: view.sorts.map((s) =>
          s.column === id ? { ...s, column: column.id } : s
        ),
      })),
    }
  }

/** Hanya satu kolom yang menamai barisnya. */
export const setDisplayColumn =
  (id: string): Change =>
  (config) => ({
    ...config,
    columns: config.columns.map((column) => {
      const { display, ...rest } = column
      if (column.id === id && column.type !== "title") {
        return { ...rest, display: true }
      }
      return display ? rest : column
    }),
  })

export const removeColumn =
  (id: string): Change =>
  (config) => {
    const moved = moveAutomation(config, id)
    // Yang beku tinggal sampai kolom di kirinya.
    const leftOf = (view: View) => {
      const ids = orderedIds(config, view)
      return ids[ids.indexOf(id) - 1]
    }
    return {
      ...moved,
      columns: moved.columns.filter((c) => c.id !== id || c.type === "title"),
      views: config.views.map((view) => ({
        ...moveCalculation(view, id),
        ...(view.form?.required && {
          form: {
            ...view.form,
            required: view.form.required.filter((r) => r !== id),
          },
        }),
        ...(view.frozen === id && { frozen: leftOf(view) }),
        ...(view.order && { order: view.order.filter((o) => o !== id) }),
        ...(view.hidden && { hidden: view.hidden.filter((h) => h !== id) }),
        ...(view.colors && {
          colors: view.colors.filter(
            (rule) => rule.when.column !== id && rule.column !== id
          ),
        }),
        filters: withoutColumn(view.filters, id),
        sorts: view.sorts.filter((s) => s.column !== id),
      })),
    }
  }

export const changeRules =
  (change: (rules: Rule[]) => Rule[]): Change =>
  (config) => ({
    ...config,
    automations: {
      ...config.automations,
      rules: change(config.automations?.rules ?? []),
    },
  })

export const changeRepeats =
  (change: (repeats: Repeat[]) => Repeat[]): Change =>
  (config) => ({
    ...config,
    automations: {
      ...config.automations,
      repeats: change(config.automations?.repeats ?? []),
    },
  })

export const changeSchedules =
  (change: (schedules: Schedule[]) => Schedule[]): Change =>
  (config) => ({
    ...config,
    automations: {
      ...config.automations,
      schedules: change(config.automations?.schedules ?? []),
    },
  })

export const lockTable =
  (lock: TableLock | undefined): Change =>
  (config) => ({ ...config, automations: { ...config.automations, lock } })

/** Tampilan baru tepat setelah `after`; di paling akhir bila tidak ada. */
export const addView =
  (view: View, after?: string | null): Change =>
  (config) => {
    if (config.views.some((v) => v.id === view.id)) return config
    const views = [...config.views]
    const index = views.findIndex((v) => v.id === after)
    // `null` berarti paling depan.
    const at = after === null ? 0 : index < 0 ? views.length : index + 1
    views.splice(at, 0, view)
    return { ...config, views }
  }

/** Pindahkan tampilan ke depan tampilan `before`, atau ke akhir. */
export const placeView =
  (id: string, before: string | null): Change =>
  (config) => {
    const view = config.views.find((v) => v.id === id)
    if (!view || id === before) return config
    const views = config.views.filter((v) => v.id !== id)
    const index = views.findIndex((v) => v.id === before)
    views.splice(index < 0 ? views.length : index, 0, view)
    return { ...config, views }
  }

export const copyView = (view: View, views: View[]): View => ({
  ...structuredClone(view),
  id: newId(),
  name: uniqueName(`${view.name} (copy)`, views),
})

/** Tampilan terakhir tidak bisa dihapus; barisnya sendiri tidak terpengaruh. */
export const removeView =
  (id: string): Change =>
  (config) => {
    const views = config.views.filter((v) => v.id !== id)
    return views.length === 0 ? config : { ...config, views }
  }

export const changeView =
  (id: string, change: (view: View) => Partial<View>): Change =>
  (config) => ({
    ...config,
    views: config.views.map((v) => (v.id === id ? { ...v, ...change(v) } : v)),
  })

export const changeForm = (
  id: string,
  change: (form: FormSettings) => FormSettings
) => changeView(id, ({ form = {} }) => ({ form: { ...form, ...change(form) } }))

// ── Mengganti jenis kolom ────────────────────────────────────────────────────

const MAX_OPTIONS = 200
const MAX_OPTION_NAME = 100

export type Conversion = {
  /** Kolom pengganti. ID-nya baru, jadi isi lama tetap ada di barisnya. */
  column: Column
  /** Nilai baru per baris yang terisi. */
  values: Record<string, Value>
  /** Banyaknya sel yang isinya hilang atau berkurang. */
  lost: number
}

/**
 * Membaca tulisan sebagai isi kolom berjenis `type`. Pilihan yang belum ada
 * ditambahkan ke `options`, kecuali `known`: isinya baris tabel lain.
 */
export function textReader(
  {
    type,
    options: existing = [],
    format,
    dates,
    relation,
  }: Pick<Column, "type" | "options" | "format" | "dates" | "relation">,
  known = false
) {
  const options = [...existing]
  const byName = new Map<string, string | null>()
  for (const { id, name } of options) {
    const key = lower(name)
    // Dua baris bernama sama tidak bisa dibedakan dari tulisannya.
    if (!byName.has(key)) byName.set(key, id)
    else if (known) byName.set(key, null)
  }
  const optionFor = (name: string): string | null => {
    const found = byName.get(lower(name))
    if (found !== undefined) return found
    if (
      known ||
      name.length > MAX_OPTION_NAME ||
      options.length >= MAX_OPTIONS
    ) {
      return null
    }
    const option = createOption(name, options)
    options.push(option)
    byName.set(lower(name), option.id)
    return option.id
  }

  /** Hasil null berarti tidak terbaca. */
  const read = (text: string): { value: Value; partial?: boolean } => {
    switch (type) {
      case "number":
        return { value: readNumber(text, format) ?? null }
      case "date":
        return { value: readRange(text, dates?.date === "dmy") }
      case "checkbox":
        if (/^(ya|yes|true|1|x|✓|✅)$/i.test(text)) return { value: true }
        return { value: /^(tidak|no|false|0)$/i.test(text) ? false : null }
      case "select":
        return { value: optionFor(text) }
      case "relation":
      case "multi": {
        // Namanya sendiri bisa berisi koma.
        const whole = byName.get(lower(text))
        const names = whole
          ? [text]
          : text.split(",").flatMap((name) => name.trim() || [])
        const ids = names.map(optionFor)
        const all = [...new Set(ids.filter((id) => id !== null))]
        const found = relation?.single ? all.slice(0, 1) : all
        return {
          value: found.length > 0 ? found : null,
          partial: ids.includes(null) || found.length < all.length,
        }
      }
      default:
        return { value: text || null }
    }
  }
  return { options, read }
}

/** Isi sel menurut jenis kolom yang baru. Tidak mengubah apa pun. */
export function convertColumn(
  column: Column,
  type: ColumnType,
  rows: Record<string, Values>
): Conversion {
  const { options, read } = textReader({ type, options: column.options })

  /** Hasil null berarti tidak bisa diubah. */
  const convert = (value: Value): { value: Value; partial?: boolean } => {
    if (isChoice(column.type) && isChoice(type)) {
      const ids = selectedOptions(column, value).map((o) => o.id)
      return type === "multi"
        ? { value: ids }
        : { value: ids[0], partial: ids.length > 1 }
    }
    // Angka apa adanya, tanpa pemisah ribuan atau tanda persen.
    return read(
      column.type === "number"
        ? String(value)
        : plainValue(column, value).trim()
    )
  }

  const values: Record<string, Value> = {}
  let lost = 0
  for (const [row, stored] of Object.entries(rows)) {
    const value = readValue(stored, column)
    if (value === null || value === false) continue
    const result = convert(value)
    if (result.value === null || result.partial) lost++
    if (result.value !== null) values[row] = result.value
  }
  const next: Column = { ...column, id: newId(), type }
  // Semuanya hanya berarti untuk jenis yang lama.
  delete next.format
  delete next.dates
  delete next.appearance
  delete next.reminder
  delete next.status
  delete next.initial
  delete next.look
  if (options.length > 0) next.options = options
  return { column: next, values, lost }
}
