import { useEffect, useMemo } from "react"
import { queryOptions, useQueries, useQuery } from "@tanstack/react-query"
import { ClientResponseError, type BatchRequest } from "@wekanz/baseforge"
import { generateNKeysBetween } from "fractional-indexing"
import { toast } from "sonner"
import type { Stored } from "./auto-saver"
import { bf, errorMessage, inTransactions, saveVersioned } from "./baseforge"
import type { CellEdit } from "./cell-blocks"
import { applyRules, assign, initialValues, seenKey } from "./automation"
import { today } from "./calendar"
import { useToday } from "./clock"
import { saveEverything } from "./documents"
import { edit, pendingValue } from "./edits"
import {
  cachedPages,
  createPage,
  deletePage,
  pageCreated,
  queryClient,
  refreshPages,
  renamePage,
  startPage,
  usePages,
} from "./pages"
import { lastSibling, type Page } from "./page-tree"
import {
  addColumn,
  changeColumn,
  convertColumn,
  defaultDatabase,
  insertColumn,
  newId,
  numberRows,
  removeColumn,
  replaceColumn,
  uniqueName,
  type ButtonAction,
  type Column,
  type ColumnType,
  type Conversion,
  type DatabaseConfig,
  type Value,
  type Values,
  type View,
  type ViewType,
} from "./table"
import { Tables, reverseColumns } from "./tables"

export type Database = DatabaseConfig & { id: string; version: string }

const databases = () => bf.collection("databases")
const properties = () => bf.collection("page_properties")
const userId = () => bf.auth.user?.id ?? ""

type DatabaseRecord = DatabaseConfig & { id: string; updated: string }
const toDatabase = (record: DatabaseRecord): Database => ({
  id: record.id,
  columns: record.columns ?? [],
  views: record.views ?? [],
  ...(record.automations && { automations: record.automations }),
  version: record.updated,
})

const toConfig = ({
  columns,
  views,
  automations,
}: Database): DatabaseConfig => ({
  columns,
  views,
  // Tanpa isi tidak dikirim, supaya server lama tetap bisa menyimpan.
  ...(automations && { automations }),
})

// ── Database ─────────────────────────────────────────────────────────────────

const configKey = (id: string) => `database:${id}`

const databasesQuery = () =>
  queryOptions({
    queryKey: ["databases", userId()],
    refetchOnMount: false,
    queryFn: async () => {
      const records = await databases().getFullList<DatabaseRecord>(500, {
        sort: "created",
      })
      return records.map((record) => ({
        ...toDatabase(record),
        ...pendingValue<DatabaseConfig>(configKey(record.id)),
      }))
    },
  })

export const useDatabases = () => useQuery(databasesQuery())
export const fetchDatabases = () => queryClient.fetchQuery(databasesQuery())

const NONE: Database[] = []
export function useDatabaseIds(): ReadonlySet<string> {
  const list = useDatabases().data ?? NONE
  return useMemo(() => new Set(list.map((d) => d.id)), [list])
}

export const cachedDatabases = () =>
  queryClient.getQueryData(databasesQuery().queryKey) ?? NONE

const setDatabases = (update: (list: Database[]) => Database[]) =>
  queryClient.setQueryData(
    databasesQuery().queryKey,
    (list) => list && update(list)
  )

export async function createDatabase(
  parent: string | null,
  { title = "", type }: { title?: string; type?: ViewType } = {}
) {
  const page = await createPage(parent, title)
  if (!page) return null
  try {
    const record = await databases().createWithId<DatabaseRecord>(page.id, {
      userId: userId(),
      page: page.id,
      ...defaultDatabase(type),
    })
    setDatabases((list) => [...list, toDatabase(record)])
    return page
  } catch (error) {
    toast.error(errorMessage(error))
    await deletePage(page.id)
    return null
  }
}

export function updateDatabase(
  id: string,
  change: (config: DatabaseConfig) => DatabaseConfig
) {
  void queryClient.cancelQueries({ queryKey: databasesQuery().queryKey })
  edit<DatabaseConfig>(
    configKey(id),
    () => {
      const current = cachedDatabases().find((d) => d.id === id)
      if (!current) throw new Error("This table isn’t loaded yet.")
      return {
        value: toConfig(current),
        version: current.version,
        save: async (value, expected) =>
          (
            await saveVersioned(() =>
              databases().update(id, value, { expectedUpdated: expected })
            )
          ).updated,
        load: async () => {
          const database = toDatabase(
            await databases().getOne<DatabaseRecord>(id)
          )
          return { value: toConfig(database), version: database.version }
        },
        onChange: ({ value, version }) =>
          setDatabases((list) =>
            list.map((d) => (d.id === id ? { id, ...value, version } : d))
          ),
      }
    },
    change
  )
}

// ── Isi sel ──────────────────────────────────────────────────────────────────

type PropertiesRecord = {
  id: string
  database: string
  properties: Values | null
  updated: string
}
type RowValues = Record<string, Stored<Values>>

const valuesKey = (row: string) => `values:${row}`

const valuesQuery = (database: string) =>
  queryOptions({
    queryKey: ["values", userId(), database],
    queryFn: async (): Promise<RowValues> => {
      const records = await properties().getFullList<PropertiesRecord>(500, {
        filter: `database = "${database}"`,
        sort: "created",
      })
      return Object.fromEntries(
        records.map((record) => [
          record.id,
          {
            value:
              pendingValue<Values>(valuesKey(record.id)) ??
              record.properties ??
              {},
            version: record.updated,
          },
        ])
      )
    },
  })

export const fetchRowValues = (database: string) =>
  queryClient.fetchQuery(valuesQuery(database))

// ── Tabel yang sudah dihitung ────────────────────────────────────────────────

const NO_PAGES: Page[] = []
const tablesCache = new WeakMap<
  Page[],
  { databases: Database[]; tables: Tables }
>()

/** Dipakai bersama oleh semua tampilan selama datanya belum berubah. */
export function getTables(databases: Database[], pages: Page[]): Tables {
  const known = tablesCache.get(pages)
  if (known?.databases === databases) return known.tables
  const tables = new Tables(databases, pages)
  tablesCache.set(pages, { databases, tables })
  return tables
}

export const useTables = () =>
  getTables(useDatabases().data ?? NONE, usePages().data ?? NO_PAGES)

/** Penghitung untuk `needs`; undefined sampai isinya dimuat. */
export function useReader(tables: Tables, needs: string[]) {
  const { data, error } = useStoredRows(needs)
  const day = useToday()
  const reader = useMemo(() => {
    if (!data || data.length !== needs.length) return undefined
    const byTable = new Map(needs.map((table, i) => [table, data[i]]))
    return tables.reader(
      (table, page) => byTable.get(table)?.[page]?.value,
      day,
      (table, page) => byTable.get(table)?.[page]?.version
    )
  }, [tables, needs, data, day])
  return { reader, error }
}

/** Isi beberapa tabel sekaligus; undefined sampai semuanya dimuat. */
export function useStoredRows(ids: string[]) {
  return useQueries({
    queries: ids.map((id) => valuesQuery(id)),
    combine: combineValues,
  })
}

type ValuesResult = { data?: RowValues; error: Error | null }
const combineValues = (results: ValuesResult[]) => {
  const data = results.flatMap((r) => (r.data ? [r.data] : []))
  return {
    data: data.length === results.length ? data : undefined,
    error: results.find((result) => !result.data && result.error)?.error,
  }
}

/** Kolom dan pembaca baris sebuah tabel, termasuk rumus dan relasinya. */
export function useTable(id: string) {
  const tables = useTables()
  const needs = tables.needs(id)
  const { reader, error } = useReader(tables, needs)
  const readRow = useMemo(
    () => reader && ((page: Page) => reader.row(id, page)),
    [reader, id]
  )
  return {
    columns: tables.columns(id),
    pages: tables.rowPages(id),
    /** Undefined selama isinya masih dimuat. */
    readRow,
    error,
    retry: () =>
      needs.forEach((table) => {
        void queryClient.refetchQueries({
          queryKey: valuesQuery(table).queryKey,
        })
      }),
  }
}

async function loadValues(
  database: string,
  row: string
): Promise<Stored<Values>> {
  try {
    const record = await properties().getOne<PropertiesRecord>(row)
    // Baris yang pernah ada di tabel lain mulai dari kosong di sini.
    const value = record.database === database ? record.properties : null
    return { value: value ?? {}, version: record.updated }
  } catch (error) {
    if (error instanceof ClientResponseError && error.status === 404) {
      return { value: {}, version: "" }
    }
    throw error
  }
}

/** Perubahan beserta yang diisi oleh aturan tabelnya. */
function withRules(database: string, row: string, patch: Values): Values {
  const config = cachedDatabases().find((d) => d.id === database)
  const rules = config?.automations?.rules
  // Template hanya pola; aturannya berjalan di baris yang dibuat darinya.
  if (!rules?.length || cachedPages().find((p) => p.id === row)?.template) {
    return patch
  }
  const before = cachedValues(database, row) ?? {}
  return applyRules(rules, config!.columns, before, patch, today())
}

export function setValues(database: string, row: string, change: Values) {
  const patch = withRules(database, row, change)
  editValues(database, row, (values) => ({ ...values, ...patch }))
}

function editValues(
  database: string,
  row: string,
  change: (values: Values) => Values
) {
  const { queryKey } = valuesQuery(database)
  void queryClient.cancelQueries({ queryKey })
  edit<Values>(
    valuesKey(row),
    () => ({
      ...(queryClient.getQueryData(queryKey)?.[row] ?? {
        value: {},
        version: "",
      }),
      save: async (value, version) => {
        await pageCreated(row)
        const data = { database, properties: value }
        const record = await saveVersioned(() =>
          version
            ? properties().update(row, data, { expectedUpdated: version })
            : properties().createWithId(row, {
                ...data,
                userId: userId(),
                page: row,
              })
        )
        return record.updated
      },
      load: () => loadValues(database, row),
      onChange: (stored) =>
        queryClient.setQueryData(
          queryKey,
          (rows) => rows && { ...rows, [row]: stored }
        ),
    }),
    change
  )
}

// ── Nomor otomatis ───────────────────────────────────────────────────────────

const numbering = new Set<string>()

/**
 * Beri nomor ke baris yang belum punya. Dipanggil setiap kali barisnya berubah,
 * jadi dari mana pun baris dibuat, nomornya menyusul saat tabelnya dibuka.
 */
export async function numberNewRows(database: string) {
  if (numbering.has(database)) return
  numbering.add(database)
  try {
    const { queryKey } = valuesQuery(database)
    // Diperiksa lagi setelahnya: baris baru bisa datang selama menyimpan.
    for (let round = 0; round < 3; round++) {
      let found = false
      const rows = queryClient.getQueryData(queryKey)
      const config = cachedDatabases().find((d) => d.id === database)
      if (!rows || !config) return
      const pages = getTables(cachedDatabases(), cachedPages()).rowPages(
        database
      )
      for (const column of config.columns) {
        if (column.type !== "serial") continue
        const { id } = column
        const { numbers, next } = numberRows(
          pages,
          column,
          (row) => rows[row]?.value[id]
        )
        if (numbers.length === 0) continue
        found = true
        updateDatabase(
          database,
          changeColumn(id, (current) => ({
            next: Math.max(current.next ?? 1, next),
          }))
        )
        await inBatches(numbers, ([row, number]) => {
          const before = rows[row]?.value[id]
          // Tab lain bisa sudah lebih dulu memberinya nomor.
          editValues(database, row, (values) =>
            values[id] === before ? { ...values, [id]: number } : values
          )
        })
      }
      if (!found) return
    }
  } catch {
    // Belum tersambung ke server; dicoba lagi saat barisnya berubah.
  } finally {
    numbering.delete(database)
  }
}

export const setValue = (
  database: string,
  row: string,
  column: string,
  value: Value
) => setValues(database, row, { [column]: value })

const idList = (value: Value | undefined) => (Array.isArray(value) ? value : [])
/** Isi baris yang sudah dimuat, dengan perubahan yang belum tersimpan. */
export const cachedValues = (database: string, row: string) =>
  queryClient.getQueryData(valuesQuery(database).queryKey)?.[row]?.value

/** Nomori baris baru selama tabelnya tampil. `rows` berganti bersama isinya. */
export function useNumbering(database: string, rows: unknown) {
  useEffect(() => {
    if (rows) void numberNewRows(database)
  }, [database, rows])
}

/** Isi sebuah sel. `column` adalah kolom dari useTable. */
export function setCell(
  database: string,
  row: string,
  column: Column,
  value: Value
) {
  const { id, relation, options = [] } = column
  if (!relation) return setValue(database, row, id, value)
  const chosen = idList(value)
  if (!relation.column) {
    // Tautan ke baris yang sedang di sampah tetap disimpan.
    const known = new Set(options.map((option) => option.id))
    const hidden = idList(cachedValues(database, row)?.[id]).filter(
      (other) => !known.has(other)
    )
    return setValue(database, row, id, [...chosen, ...hidden])
  }
  // Sisi baliknya disimpan di baris-baris tabel seberang.
  // Baris yang baru saja dibuat belum ada di pilihannya.
  const sources = new Set([...options.map((option) => option.id), ...chosen])
  for (const source of sources) {
    const linked = idList(
      cachedValues(relation.table, source)?.[relation.column]
    )
    const wanted = chosen.includes(source)
    if (linked.includes(row) === wanted) continue
    setValue(
      relation.table,
      source,
      relation.column,
      wanted ? [...linked, row] : linked.filter((other) => other !== row)
    )
  }
}

/** Isi kolom di barisnya sesuai pengaturan tombol `column`. */
export function pressButton(database: string, row: string, column: Column) {
  const columns = cachedDatabases().find((d) => d.id === database)?.columns
  const values = cachedValues(database, row) ?? {}
  const patch = assign(column.button ?? [], columns ?? [], values, today())
  if (Object.keys(patch).length > 0) setValues(database, row, patch)
}

/** Jangan ingatkan lagi untuk tanggal ini. */
export const dismissReminder = (
  database: string,
  row: string,
  column: string,
  value: string
) => setValue(database, row, seenKey(column), value)

/** `values` ditambah isi awal kolom yang tidak disebut di sana. */
function withInitial(database: string, values: Values): Values {
  const config = cachedDatabases().find((d) => d.id === database)
  return { ...initialValues(config?.columns ?? [], today()), ...values }
}

export async function createRow(database: string, values: Values, title = "") {
  const page = await createPage(database, title)
  const all = withInitial(database, values)
  if (page && Object.keys(all).length > 0) setValues(database, page.id, all)
  return page
}

/** Baris kosong yang langsung bisa diisi, tanpa menunggu server. */
export function startRow(database: string, values: Values): string {
  const id = startPage(database)
  const all = withInitial(database, values)
  if (Object.keys(all).length > 0) setValues(database, id, all)
  return id
}

// ── Mengganti jenis kolom ────────────────────────────────────────────────────

/** Hitung dulu hasilnya, supaya isi yang akan hilang bisa ditanyakan. */
export async function planConversion(
  database: string,
  column: Column,
  type: ColumnType
): Promise<Conversion> {
  // Dibaca ulang dari server: tab lain mungkin sudah mengubah isinya.
  await saveEverything()
  const rows = await fetchRowValues(database)
  return convertColumn(
    column,
    type,
    Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, row.value]))
  )
}

/**
 * Isi baru ditulis ke semua baris lebih dulu, baru kolomnya diganti. Bila
 * terputus di tengah jalan, tabelnya masih memakai kolom lama yang utuh.
 */
export async function applyConversion(
  database: string,
  id: string,
  { column, values }: Conversion
) {
  await inBatches(Object.entries(values), ([row, value]) =>
    setValue(database, row, column.id, value)
  )
  swapColumn(database, id, column)
}

/** Sedikit demi sedikit, supaya server tidak menerima ribuan simpanan sekaligus. */
async function inBatches<T>(items: T[], change: (item: T) => void) {
  for (let i = 0; i < items.length; i += 20) {
    items.slice(i, i + 20).forEach(change)
    await saveEverything()
  }
}

/** Isi satu kolom di banyak baris. `column` adalah kolom dari useTable. */
export const setCells = (
  database: string,
  column: Column,
  values: [row: string, value: Value][]
) => inBatches(values, ([row, value]) => setCell(database, row, column, value))

/** Isi banyak sel di berbagai baris dan kolom. */
export async function changeCells(database: string, edits: CellEdit[]) {
  const rows = new Map<string, CellEdit[]>()
  for (const change of edits) {
    const known = rows.get(change.row)
    if (known) known.push(change)
    else rows.set(change.row, [change])
  }
  await inBatches([...rows], ([row, changes]) => {
    const values: Values = {}
    for (const { column, value } of changes) {
      if (column.type === "title") renamePage(row, String(value ?? ""))
      else if (column.type === "relation") setCell(database, row, column, value)
      else values[column.id] = value
    }
    if (Object.keys(values).length > 0) setValues(database, row, values)
  })
}

/** Banyak baris baru sekaligus, di urutan paling akhir. Mengembalikan ID-nya. */
export async function createRows(
  database: string,
  rows: { title: string; values: Values }[]
): Promise<string[]> {
  await pageCreated(database)
  const positions = generateNKeysBetween(
    lastSibling(cachedPages(), database),
    null,
    rows.length
  )
  const requests: BatchRequest[] = []
  const ids = rows.map(({ title, values }, index) => {
    const page = crypto.randomUUID()
    const properties = withRules(database, page, withInitial(database, values))
    const create = (collection: string, data: object) =>
      requests.push({
        action: "create",
        collection,
        id: page,
        data: { userId: userId(), ...data },
      })
    create("pages", { title, parent: database, position: positions[index] })
    if (Object.keys(properties).length > 0) {
      create("page_properties", { page, database, properties })
    }
    return page
  })
  try {
    await inTransactions(requests)
  } finally {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: valuesQuery(database).queryKey,
      }),
      refreshPages(),
    ])
  }
  return ids
}

/** Salin kolom beserta isinya ke sebelah kanannya. Mengembalikan ID salinannya. */
export async function duplicateColumn(database: string, id: string) {
  const columnsOf = () =>
    cachedDatabases().find((d) => d.id === database)?.columns ?? []
  const source = columnsOf().find((c) => c.id === id)
  if (!source) throw new Error("This column has been deleted.")
  await saveEverything()
  const rows = await fetchRowValues(database)
  const copy: Column = {
    ...source,
    id: newId(),
    name: uniqueName(`${source.name.slice(0, 80)} (copy)`, columnsOf()),
  }
  // Satu tanggal tidak perlu diingatkan dua kali.
  delete copy.reminder
  await inBatches(
    Object.entries(rows).flatMap(([row, { value }]) =>
      value[id] === undefined || value[id] === null
        ? []
        : [[row, value[id]] as const]
    ),
    ([row, value]) => setValue(database, row, copy.id, value)
  )
  updateDatabase(database, insertColumn(copy, "right", id))
  return copy.id
}

/**
 * Baris baru dari tombol, terhubung dengan baris tombolnya bila diminta.
 * Mengembalikan halamannya, atau null bila gagal.
 */
export async function addRowFrom(
  database: string,
  row: string,
  { table, values, link }: Extract<ButtonAction, { kind: "add" }>
) {
  const configs = cachedDatabases()
  const target = configs.find((d) => d.id === table)
  if (!target) throw new Error("The table this button adds to was deleted.")
  const page = await createRow(
    table,
    assign(values, target.columns, {}, today())
  )
  const relation = configs
    .find((d) => d.id === database)
    ?.columns.find((c) => c.id === link)?.relation
  if (!page || relation?.table !== table) return page
  if (relation.column) setValue(table, page.id, relation.column, [row])
  else {
    const linked = idList(cachedValues(database, row)?.[link!])
    setValue(database, row, link!, [...linked, page.id])
  }
  return page
}

/** Nyalakan sub-baris: pasangan relasi induk dan bagiannya. */
export const addNesting = (database: string, view: string) =>
  addHiddenPair(database, view, ["Parent item", "Sub-items"], (nest) => ({
    nest,
  }))

/** Nyalakan ketergantungan di linimasa. */
export const addDependencies = (database: string, view: string) =>
  addHiddenPair(database, view, ["Blocked by", "Blocking"], (column) => ({
    dependency: { column },
  }))

/** Relasi dua arah ke tabel yang sama, tersembunyi sampai ditampilkan. */
function addHiddenPair(
  database: string,
  view: string,
  [name, reverseName]: [string, string],
  use: (column: string) => Partial<View>
) {
  const first = addRelation(database, database, { name, reverseName })
  updateDatabase(database, (config) => {
    const pair = config.columns
      .filter((c) => c.id === first || c.relation?.column === first)
      .map((c) => c.id)
    return {
      ...config,
      views: config.views.map((v) => ({
        ...v,
        hidden: [...new Set([...(v.hidden ?? []), ...pair])],
        ...(v.id === view && use(first)),
      })),
    }
  })
}

/** Ganti kolom `id`, juga di hitungan tabel lain yang membacanya. */
export function swapColumn(database: string, id: string, column: Column) {
  updateDatabase(database, replaceColumn(id, column))
  for (const other of cachedDatabases()) {
    for (const { id: user, rollup, action, formula } of other.columns) {
      if (formula?.includes(`{${database}/${id}}`)) {
        updateDatabase(
          other.id,
          changeColumn(user, (current) => ({
            formula: current.formula?.replaceAll(
              `{${database}/${id}}`,
              `{${database}/${column.id}}`
            ),
          }))
        )
      }
      if (
        action?.kind === "add" &&
        action.table === database &&
        action.values.some((value) => value.column === id)
      ) {
        const values = action.values.map((value) =>
          value.column === id ? { ...value, column: column.id } : value
        )
        updateDatabase(
          other.id,
          changeColumn(user, () => ({ action: { ...action, values } }))
        )
      }
      const relation = other.columns.find((c) => c.id === rollup?.relation)
      if (rollup?.column !== id || relation?.relation?.table !== database) {
        continue
      }
      updateDatabase(
        other.id,
        changeColumn(user, (current) => ({
          rollup: { ...current.rollup!, column: column.id },
        }))
      )
    }
  }
}

// ── Relasi ───────────────────────────────────────────────────────────────────

/** Hubungkan dua tabel. Mengembalikan ID kolomnya di `database`. */
export function addRelation(
  database: string,
  target: string,
  { name, reverseName }: { name: string; reverseName?: string }
): string {
  const columnsOf = (id: string) =>
    cachedDatabases().find((d) => d.id === id)?.columns ?? []
  const column: Column = {
    id: newId(),
    name: uniqueName(name, columnsOf(database)),
    type: "relation",
    relation: { table: target },
  }
  updateDatabase(database, addColumn(column))
  if (reverseName) {
    const reverse: Column = {
      id: newId(),
      name: uniqueName(reverseName, columnsOf(target)),
      type: "relation",
      relation: { table: database, column: column.id },
    }
    updateDatabase(target, addColumn(reverse))
  }
  return column.id
}

/** Hapus kolom. Sisi balik sebuah relasi ikut terhapus. */
export function deleteColumn(database: string, id: string) {
  const reverses = reverseColumns(cachedDatabases(), database, id)
  updateDatabase(database, removeColumn(id))
  for (const { table, column } of reverses) {
    updateDatabase(table, removeColumn(column.id))
  }
}
