import { useEffect, useLayoutEffect, useMemo } from "react"
import { queryOptions, useQueries, useQuery } from "@tanstack/react-query"
import { ClientResponseError, type BatchRequest } from "@wekanz/baseforge"
import { generateNKeysBetween } from "fractional-indexing"
import type { Stored } from "./auto-saver"
import {
  bf,
  showError,
  inTransactions,
  saveVersioned,
  loadAll,
} from "./baseforge"
import { whileLive } from "./freshness"
import type { CellEdit } from "./cell-blocks"
import {
  applyRules,
  ranKey,
  initialValues,
  resultValue,
  seenKey,
  type Calculate,
} from "./automation"
import { today } from "./calendar"
import { useToday } from "./clock"
import { saveEverything } from "./documents"
import { edit, finish, pendingValue } from "./edits"
import {
  allCachedPages,
  cachedPages,
  cachedPlainPages,
  createPage,
  deletePage,
  fetchAllPages,
  movePage,
  pageCreated,
  queryClient,
  refreshPages,
  renamePage,
  restorePage,
  showRowNames,
  startPage,
  stopLoading,
  trashPage,
  trashPages,
  usePages,
  usePlainPages,
} from "./pages"
import { lastPosition, lastSibling, type Page } from "./page-tree"
import { changedText, patch as patchConfig, same } from "./patch"
import {
  NEST_PAIR,
  addColumn,
  changeColumn,
  changeView,
  convertColumn,
  defaultDatabase,
  hiddenPair,
  insertColumn,
  newId,
  numberRows,
  removeColumn,
  replaceColumn,
  retargetColumn,
  uniqueName,
  upgradeColumn,
  type Column,
  type ColumnType,
  type Conversion,
  type DatabaseConfig,
  type FormulaTest,
  type Rule,
  type Value,
  type Values,
  type View,
  type ViewType,
} from "./table"
import {
  Tables,
  namedByColumn,
  reverseColumns,
  rowNames,
  scopeOf,
  type ButtonPlace,
  type Reader,
  type RowPlace,
} from "./tables"
import { clearUndo, quietly, record } from "./undo"

export type Database = DatabaseConfig & { id: string; version: string }

const databases = () => bf.collection("databases")
const properties = () => bf.collection("page_properties")
const userId = () => bf.auth.user?.id ?? ""

type DatabaseRecord = DatabaseConfig & { id: string; updated: string }
const toDatabase = (record: DatabaseRecord): Database => ({
  id: record.id,
  columns: (record.columns ?? []).map(upgradeColumn),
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
    staleTime: whileLive,
    queryFn: async () => {
      const records = await loadAll<DatabaseRecord>("databases")
      return records.map((record) => ({
        ...toDatabase(record),
        ...pendingValue<DatabaseConfig>(configKey(record.id)),
      }))
    },
  })

export const useDatabases = () => useQuery(databasesQuery())
export const fetchDatabases = () =>
  queryClient.fetchQuery({ ...databasesQuery(), staleTime: 0 })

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

/** Tampilkan perubahan dari tempat lain. Lihat live.ts. */
export function receiveDatabase(
  record: DatabaseRecord,
  deleted: boolean
): boolean {
  const { id, updated } = record
  const { queryKey } = databasesQuery()
  if (queryClient.isFetching({ queryKey }) > 0 || pendingValue(configKey(id))) {
    return false
  }
  const known = cachedDatabases().find((d) => d.id === id)
  if (deleted) {
    if (known) setDatabases((list) => list.filter((d) => d.id !== id))
  } else if (!known) {
    setDatabases((list) => [...list, toDatabase(record)])
  } else if (known.version < updated) {
    setDatabases((list) =>
      list.map((d) => (d.id === id ? toDatabase(record) : d))
    )
  }
  return true
}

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
    // Pemuatan yang dimulai sebelum ini belum berisi tabelnya.
    await stopLoading(databasesQuery().queryKey)
    setDatabases((list) => [...list, toDatabase(record)])
    return page
  } catch (error) {
    showError(error)
    await deletePage(page.id)
    return null
  }
}

/** Tabel baru dengan susunan yang sudah jadi: semuanya, atau tidak sama sekali. */
export async function createTable(
  page: Pick<Page, "id" | "title" | "icon" | "parent">,
  config: DatabaseConfig
) {
  const { id, title, icon, parent } = page
  if (parent) await pageCreated(parent)
  const create = (collection: string, data: object): BatchRequest => ({
    action: "create",
    collection,
    id,
    data: { userId: userId(), ...data },
  })
  await inTransactions([
    create("pages", {
      title,
      parent,
      position: lastPosition(cachedPages(), parent),
      ...(icon && { icon }),
    }),
    create("databases", { page: id, ...config }),
  ])
  await Promise.all([fetchAllPages(), fetchDatabases()])
}

type ConfigChange = (config: DatabaseConfig) => DatabaseConfig

export function updateDatabase(id: string, change: ConfigChange) {
  const from = configNow(id)
  saveConfig(id, change)
  const to = configNow(id)
  if (!from || !to) return
  // Kuncinya hanya dibuka dengan sengaja, bukan dengan Ctrl+Z.
  if (from.automations?.lock !== to.automations?.lock) return clearUndo()
  if (same(withoutFolds(from), withoutFolds(to))) return
  // Nama dan keterangan disimpan setiap hurufnya selagi diketik.
  const typed = changedText(from, to)
  record({
    from,
    to,
    place:
      typed && /(name|description)\/$/.test(typed)
        ? `${configKey(id)}/${typed}`
        : undefined,
    apply: (from, to) =>
      saveConfig(id, (config) => patchConfig(from, to, config)),
  })
}

const configNow = (id: string) => {
  const database = cachedDatabases().find((d) => d.id === id)
  return database && toConfig(database)
}
/** Kelompok yang dilipat bukan perubahan yang perlu diurungkan. */
const withoutFolds = (config: DatabaseConfig): DatabaseConfig => ({
  ...config,
  views: config.views.map((view) => ({ ...view, collapsed: undefined })),
})

function saveConfig(id: string, change: ConfigChange) {
  void stopLoading(databasesQuery().queryKey)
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
    staleTime: whileLive,
    queryFn: async (): Promise<RowValues> => {
      const records = await loadAll<PropertiesRecord>("page_properties", {
        filter: `database = "${database}"`,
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
  queryClient.fetchQuery({ ...valuesQuery(database), staleTime: 0 })

/** Tampilkan perubahan dari tempat lain. Lihat live.ts. */
export function receiveValues(
  { id, database, properties, updated }: PropertiesRecord,
  deleted: boolean
): boolean {
  const { queryKey } = valuesQuery(database)
  if (queryClient.isFetching({ queryKey }) > 0 || pendingValue(valuesKey(id))) {
    return false
  }
  const known = queryClient.getQueryData(queryKey)?.[id]
  if (deleted ? !known : known && known.version >= updated) return true
  queryClient.setQueryData(queryKey, (rows) => {
    if (!rows) return rows
    const next = { ...rows }
    if (deleted) delete next[id]
    else next[id] = { value: properties ?? {}, version: updated }
    return next
  })
  return true
}

/** Muat ulang semua tabel beserta isinya. */
export function refreshTables() {
  void queryClient.invalidateQueries(databasesQuery())
  void queryClient.invalidateQueries({ queryKey: ["values", userId()] })
}

/** Muat isi tabel-tabel ini. Yang sedang tampil sudah yang terbaru. */
export async function loadTables(ids: string[]) {
  const cache = queryClient.getQueryCache()
  const others = ids.filter((id) => {
    const { queryKey } = valuesQuery(id)
    return !isLoaded(id) || !cache.find({ queryKey })?.isActive()
  })
  if (others.length === 0) return
  // Yang belum tersimpan tidak boleh tertimpa isi lama dari server.
  await saveEverything()
  await Promise.all(others.map(fetchRowValues))
}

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

/** Tabel yang harus dimuat untuk menamai barisnya. */
const nameNeeds = (databases: Database[], pages: Page[]): string[] => {
  const named = namedByColumn(databases)
  if (named.length === 0) return []
  const tables = getTables(databases, pages)
  return [...new Set(named.flatMap(({ id }) => tables.needs(id)))]
}

/** Jaga nama baris yang diambil dari kolom lain. Cukup sekali di aplikasi. */
export function useRowNames() {
  const databases = useDatabases().data ?? NONE
  const pages = usePlainPages().data ?? NO_PAGES
  const needs = useMemo(() => nameNeeds(databases, pages), [databases, pages])
  const { data } = useStoredRows(needs)
  const day = useToday()
  const names = useMemo(() => {
    if (!data || data.length !== needs.length) return undefined
    const byTable = new Map(needs.map((table, i) => [table, data[i]]))
    return rowNames(
      databases,
      pages,
      (table, row) => byTable.get(table)?.[row]?.value,
      day,
      (table, row) => byTable.get(table)?.[row]?.version
    )
  }, [databases, pages, needs, data, day])
  useLayoutEffect(() => {
    if (names) showRowNames(names)
  }, [names])
}

/** Seperti `useRowNames`, di luar aplikasinya. */
export async function loadRowNames() {
  const databases = cachedDatabases()
  const pages = cachedPlainPages()
  const needs = nameNeeds(databases, pages)
  await loadTables(needs)
  showRowNames(rowNames(databases, pages, cachedValues, today(), cachedVersion))
}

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

/**
 * Kolom dan pembaca baris sebuah tabel, termasuk rumus dan relasinya. Dengan
 * `view`, juga penguji rumus di filter dan warnanya.
 */
export function useTable(id: string, view?: View) {
  const tables = useTables()
  const needs = useMemo(() => {
    const own = tables.needs(id)
    const others = [
      ...tables.inputNeeds(id),
      ...(view ? tables.viewNeeds(id, view) : []),
    ]
    return others.length > 0 ? [...new Set([...own, ...others])] : own
  }, [tables, id, view])
  const { reader, error } = useReader(tables, needs)
  const readRow = useMemo(
    () => reader && ((page: Page) => reader.row(id, page)),
    [reader, id]
  )
  const formulaTest = useMemo(
    () => reader && formulaTester(tables, reader, id),
    [tables, reader, id]
  )
  return {
    formulaTest,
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

/**
 * Penguji baris `table` dari rumus syarat. `button` adalah tempat tombolnya
 * ditekan, bila syaratnya milik tombol itu.
 */
export const formulaTester =
  (
    tables: Tables,
    reader: Reader,
    table: string,
    button?: ButtonPlace
  ): FormulaTest =>
  (source) => {
    const { formula } = tables.expression(
      table,
      source,
      button && scopeOf(button)
    )
    if (formula?.type !== "checkbox") return null
    return ({ page }) =>
      reader.evaluate({ table, page }, formula, button) === true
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

/** Muat yang dibaca rumus di isi awal dan aturan tabel ini. */
export async function loadInputs(database: string) {
  const needs = getTables(cachedDatabases(), cachedPages()).inputNeeds(database)
  // Bila gagal, isian dari rumus dilewati saja.
  if (needs.length > 0) await loadTables(needs).catch(() => {})
}

/**
 * Penghitung rumus untuk isi awal dan aturan di baris `page`, dengan isi yang
 * belum tersimpan. Rumus yang tabelnya belum dimuat dilewati, daripada
 * mengisi hasil yang salah.
 */
function calculator(database: string, page: Page): Calculate {
  const tables = getTables(cachedDatabases(), cachedPages())
  return (column, source, values) => {
    const { formula, needs } = tables.expression(database, source)
    if (!formula || !needs.every(isLoaded)) return undefined
    const reader = tables.reader(
      (table, row) => (row === page.id ? values : cachedValues(table, row)),
      today(),
      cachedVersion
    )
    const value = reader.evaluate({ table: database, page }, formula)
    return resultValue(column, value, formula.type, formula.format)
  }
}

/** Baris yang belum ada di daftar halaman. */
export const newRow = (database: string, id: string, title = ""): Page => {
  const now = new Date().toISOString()
  return {
    id,
    title,
    parent: database,
    position: "",
    trashedAt: null,
    created: now,
    updated: now,
  }
}

/** Aturan yang langkah-langkahnya harus dijalankan di sebuah baris. */
export type Fired = {
  table: string
  row: string
  rule: Rule
  /** Tombol dan aturan yang menyebabkannya. */
  chain: readonly string[]
}
let onFired: (fired: Fired) => void = () => {}
/** Yang menjalankannya ada di rule-runner.ts. */
export const listenForRules = (listener: typeof onFired) => {
  onFired = listener
}
export const ruleKey = (table: string, rule: string) => `rule:${table}/${rule}`

type Cause = {
  /** Barisnya baru dibuat. */
  isNew?: boolean
  /** Isinya sebelum diubah, bila belum dimuat. */
  known?: Values
  chain?: readonly string[]
}

/** Perubahan beserta yang diisi oleh aturan tabelnya. */
function withRules(
  database: string,
  row: string,
  patch: Values,
  { isNew, known, chain = [] }: Cause = {},
  page = cachedPages().find((p) => p.id === row)
): ReturnType<typeof applyRules> {
  const config = cachedDatabases().find((d) => d.id === database)
  const rules = config?.automations?.rules
  // Template hanya pola; aturannya berjalan di baris yang dibuat darinya.
  if (!rules?.length || page?.template) return { values: patch, fired: [] }
  return applyRules(
    // Yang sedang berjalan tidak boleh memicu dirinya sendiri lagi.
    rules.map((rule) =>
      rule.steps && chain.includes(ruleKey(database, rule.id))
        ? { ...rule, steps: undefined }
        : rule
    ),
    config!.columns,
    known ?? cachedValues(database, row) ?? {},
    patch,
    today(),
    calculator(database, page ?? newRow(database, row)),
    isNew
  )
}

/** Tandai, atau lupakan, bahwa aturan itu sudah berjalan di baris ini. */
export const markRan = (
  table: string,
  row: string,
  rule: string,
  on: boolean
) =>
  editValues(table, row, (values) => {
    const next = { ...values }
    if (on) next[ranKey(rule)] = true
    else delete next[ranKey(rule)]
    return next
  })

/** Tunggu sampai baris dan isinya tersimpan. */
export async function rowSaved(row: string) {
  await pageCreated(row)
  await finish(valuesKey(row))
}

/** Mengembalikan cara mengurungkannya. */
export function setValues(
  database: string,
  row: string,
  change: Values,
  cause: Cause = {}
): () => void {
  const { values: to, fired } = withRules(database, row, change, cause)
  const { chain = [], known = cachedValues(database, row) ?? {} } = cause
  const from: Values = Object.fromEntries(
    Object.keys(to).map((column) => [column, known[column] ?? null])
  )
  if (Object.keys(to).length > 0) {
    editValues(database, row, (values) => ({ ...values, ...to }))
  }
  fired.forEach((rule) => onFired({ table: database, row, rule, chain }))
  const apply = (from: Values, to: Values) =>
    editValues(database, row, (values) => {
      const next = { ...values }
      for (const column of Object.keys(to)) {
        // Yang sudah diubah lagi setelahnya dibiarkan.
        if (sameValue(values[column], from[column])) {
          next[column] = to[column] ?? null
        }
      }
      return next
    })
  if (Object.keys(to).some((column) => !sameValue(from[column], to[column]))) {
    record({ from, to, apply })
  }
  return () => apply(to, from)
}

function editValues(
  database: string,
  row: string,
  change: (values: Values) => Values
) {
  const { queryKey } = valuesQuery(database)
  void stopLoading(queryKey)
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
        saveConfig(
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

const isLoaded = (database: string) =>
  queryClient.getQueryData(valuesQuery(database).queryKey) !== undefined

export const sameValue = (a: Value = null, b: Value = null) =>
  JSON.stringify(a) === JSON.stringify(b)

const idList = (value: Value | undefined) => (Array.isArray(value) ? value : [])
/** Isi baris yang sudah dimuat, dengan perubahan yang belum tersimpan. */
export const cachedValues = (database: string, row: string) =>
  queryClient.getQueryData(valuesQuery(database).queryKey)?.[row]?.value

/** Kapan isi baris itu terakhir disimpan. */
export const cachedVersion = (database: string, row: string) =>
  queryClient.getQueryData(valuesQuery(database).queryKey)?.[row]?.version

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
  // Yang di seberang hanya boleh punya satu, jadi yang lama dilepas.
  const single = columnsOf(relation.table).find((c) => c.id === relation.column)
    ?.relation?.single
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
      !wanted
        ? linked.filter((other) => other !== row)
        : single
          ? [row]
          : [...linked, row]
    )
  }
}

/** Jangan ingatkan lagi untuk tanggal ini. */
export const dismissReminder = (
  database: string,
  row: string,
  column: string,
  value: string
) => quietly(() => setValue(database, row, seenKey(column), value))

// ── Baris ────────────────────────────────────────────────────────────────────

/** Ke Sampah dan kembali, tanpa menjadi langkah baru di riwayat. */
const recordRow = (id: string, from: boolean, to: boolean) =>
  record({
    from,
    to,
    apply: async (_, trashed) => {
      const page = allCachedPages().find((p) => p.id === id)
      await (trashed ? trashPage(id) : page && restorePage(page))
    },
  })

/** Baris yang baru dibuat; mengurungkannya memindahkannya ke Sampah. */
export const rowCreated = (id: string) => recordRow(id, true, false)

export async function trashRow(id: string) {
  if (!(await trashPage(id))) return false
  recordRow(id, false, true)
  return true
}

/** Ubah urutan barisnya di dalam tabel. */
export function moveRow(id: string, to: Pick<Page, "parent" | "position">) {
  const page = allCachedPages().find((p) => p.id === id)
  if (page) {
    const { parent, position } = page
    record({
      from: { parent, position },
      to,
      apply: async (_, place) => void (await movePage(id, place)),
    })
  }
  return movePage(id, to)
}

/** `values` ditambah isi awal kolom yang tidak disebut di sana. */
function withInitial(database: string, values: Values, page: Page): Values {
  const config = cachedDatabases().find((d) => d.id === database)
  return initialValues(
    config?.columns ?? [],
    today(),
    values,
    calculator(database, page)
  )
}

export async function createRow(
  database: string,
  values: Values,
  title = "",
  chain?: readonly string[]
) {
  await loadInputs(database)
  const page = await createPage(database, title)
  if (!page) return null
  rowCreated(page.id)
  const all = withInitial(database, values, page)
  setValues(database, page.id, all, { isNew: true, chain })
  return page
}

/** Baris kosong yang langsung bisa diisi, tanpa menunggu server. */
export function startRow(
  database: string,
  values: Values,
  /** Kosong berarti di paling bawah. */
  position?: string
): string {
  const id = startPage(database, position)
  rowCreated(id)
  const all = withInitial(database, values, newRow(database, id))
  setValues(database, id, all, { isNew: true })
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
  // Mengurungkannya cukup dengan kolom lamanya; isinya masih ada di barisnya.
  await inBatches(Object.entries(values), ([row, value]) =>
    quietly(() => setValue(database, row, column.id, value))
  )
  swapColumn(database, id, column)
}

/** Sedikit demi sedikit, supaya server tidak menerima ribuan simpanan sekaligus. */
export async function inBatches<T>(items: T[], change: (item: T) => void) {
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

/**
 * Banyak baris baru sekaligus, di urutan paling akhir. Mengembalikan ID-nya.
 * Bila gagal di tengah jalan, yang sudah dibuat tetap ada dan bisa diurungkan.
 */
export async function createRows(
  database: string,
  rows: { title: string; values: Values }[],
  {
    onProgress,
    undoable = true,
    imported = false,
  }: {
    onProgress?: (done: number) => void
    undoable?: boolean
    /** Ribuan baris lama: aturannya mengisi kolom, tanpa langkah lainnya. */
    imported?: boolean
  } = {}
): Promise<string[]> {
  await Promise.all([pageCreated(database), loadInputs(database)])
  const positions = generateNKeysBetween(
    lastSibling(cachedPages(), database),
    null,
    rows.length
  )
  const requests: BatchRequest[] = []
  let created = 0
  const allFired: Fired[] = []
  const ids = rows.map(({ title, values }, index) => {
    const page = crypto.randomUUID()
    const draft = newRow(database, page, title)
    const { values: properties, fired } = withRules(
      database,
      page,
      withInitial(database, values, draft),
      { isNew: true },
      draft
    )
    for (const rule of fired) {
      if (imported) delete properties[ranKey(rule.id)]
      else allFired.push({ table: database, row: page, rule, chain: [] })
    }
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
    await inTransactions(requests, (end) => {
      created = requests
        .slice(0, end)
        .filter(({ collection }) => collection === "pages").length
      onProgress?.(created)
    })
  } finally {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: valuesQuery(database).queryKey,
      }),
      refreshPages(),
    ])
    if (undoable && created > 0) {
      const made = ids.slice(0, created)
      record({
        from: true,
        to: false,
        apply: (_, trashed) => trashPages(made, trashed),
      })
    }
  }
  allFired.forEach((fired) => onFired(fired))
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
  delete copy.display
  await inBatches(
    Object.entries(rows).flatMap(([row, { value }]) =>
      value[id] === undefined || value[id] === null
        ? []
        : [[row, value[id]] as const]
    ),
    ([row, value]) => quietly(() => setValue(database, row, copy.id, value))
  )
  updateDatabase(database, insertColumn(copy, "right", id))
  return copy.id
}

/** Hubungkan baris baru `added` ke `row` lewat relasi `link` di tabelnya. */
export function linkRow(
  database: string,
  row: string,
  link: string,
  added: RowPlace,
  chain?: readonly string[]
) {
  const relation = cachedDatabases()
    .find((d) => d.id === database)
    ?.columns.find((c) => c.id === link)?.relation
  if (relation?.table !== added.table) return
  if (relation.column) {
    setValues(
      added.table,
      added.page.id,
      { [relation.column]: [row] },
      { chain }
    )
  } else {
    const linked = relation.single
      ? []
      : idList(cachedValues(database, row)?.[link])
    setValues(database, row, { [link]: [...linked, added.page.id] }, { chain })
  }
}

/** Nyalakan sub-baris: pasangan relasi induk dan bagiannya. */
export const addNesting = (database: string, view: string) =>
  addHiddenPair(database, view, NEST_PAIR, (nest) => ({ nest }))

/** Nyalakan ketergantungan di linimasa. */
export const addDependencies = (database: string, view: string) =>
  addHiddenPair(database, view, ["Blocked by", "Blocking"], (column) => ({
    dependency: { column },
  }))

function addHiddenPair(
  database: string,
  view: string,
  names: [string, string],
  use: (column: string) => Partial<View>
) {
  const { ids, add } = hiddenPair(database, names)
  updateDatabase(database, (config) =>
    changeView(view, () => use(ids[0]))(add(config))
  )
}

/** Ganti kolom `id`, juga di rumus dan tombol mana pun yang memakainya. */
export function swapColumn(database: string, id: string, column: Column) {
  updateDatabase(database, replaceColumn(id, column))
  const retarget = retargetColumn(database, id, column.id)
  for (const other of cachedDatabases()) {
    const config = toConfig(other)
    if (JSON.stringify(retarget(config)) !== JSON.stringify(config)) {
      updateDatabase(other.id, retarget)
    }
  }
}

// ── Relasi ───────────────────────────────────────────────────────────────────

/** Hubungkan dua tabel. Mengembalikan ID kolomnya di `database`. */
const columnsOf = (id: string) =>
  cachedDatabases().find((d) => d.id === id)?.columns ?? []

export function addRelation(
  database: string,
  target: string,
  {
    name,
    reverseName,
    single,
  }: { name: string; reverseName?: string; single?: boolean }
): string {
  const column: Column = {
    id: newId(),
    name: uniqueName(name, columnsOf(database)),
    type: "relation",
    relation: { table: target, ...(single && { single }) },
  }
  updateDatabase(database, addColumn(column))
  if (reverseName) addReverse(database, target, column.id, reverseName)
  return column.id
}

/** Tampilkan relasi `column` milik `database` di tabel `target` juga. */
export function addReverse(
  database: string,
  target: string,
  column: string,
  name: string
) {
  const reverse: Column = {
    id: newId(),
    name: uniqueName(name, columnsOf(target)),
    type: "relation",
    relation: { table: database, column },
  }
  updateDatabase(target, addColumn(reverse))
}

/**
 * Hapus kolom. Sisi balik sebuah relasi ikut terhapus. Isinya tetap ada di
 * barisnya, jadi mengurungkannya mengembalikan semuanya.
 */
export function deleteColumn(database: string, id: string) {
  const reverses = reverseColumns(cachedDatabases(), database, id)
  updateDatabase(database, removeColumn(id))
  for (const { table, column } of reverses) {
    updateDatabase(table, removeColumn(column.id))
  }
}
