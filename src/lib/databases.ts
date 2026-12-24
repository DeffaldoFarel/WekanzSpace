import { useMemo } from "react"
import { queryOptions, useQuery } from "@tanstack/react-query"
import { ClientResponseError } from "@wekanz/baseforge"
import { toast } from "sonner"
import type { Stored } from "./auto-saver"
import { bf, errorMessage, saveVersioned } from "./baseforge"
import { saveEverything } from "./documents"
import { edit, pendingValue } from "./edits"
import { createPage, deletePage, queryClient } from "./pages"
import {
  convertColumn,
  defaultDatabase,
  replaceColumn,
  type Column,
  type ColumnType,
  type Conversion,
  type DatabaseConfig,
  type Value,
  type Values,
  type ViewType,
} from "./table"

export type Database = DatabaseConfig & { id: string; version: string }

const databases = () => bf.collection("databases")
const properties = () => bf.collection("page_properties")
const userId = () => bf.auth.user?.id ?? ""

type DatabaseRecord = DatabaseConfig & { id: string; updated: string }
const toDatabase = (record: DatabaseRecord): Database => ({
  id: record.id,
  columns: record.columns ?? [],
  views: record.views ?? [],
  version: record.updated,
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
      const current = queryClient
        .getQueryData(databasesQuery().queryKey)
        ?.find((d) => d.id === id)
      if (!current) throw new Error("Tabel ini belum dimuat.")
      const { columns, views, version } = current
      return {
        value: { columns, views },
        version,
        save: async (value, expected) =>
          (
            await saveVersioned(() =>
              databases().update(id, value, { expectedUpdated: expected })
            )
          ).updated,
        load: async () => {
          const { version, ...value } = toDatabase(
            await databases().getOne<DatabaseRecord>(id)
          )
          return {
            value: { columns: value.columns, views: value.views },
            version,
          }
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

export const useRowValues = (database: string) =>
  useQuery(valuesQuery(database))
export const fetchRowValues = (database: string) =>
  queryClient.fetchQuery(valuesQuery(database))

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

export function setValues(database: string, row: string, patch: Values) {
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
    (values) => ({ ...values, ...patch })
  )
}

export const setValue = (
  database: string,
  row: string,
  column: string,
  value: Value
) => setValues(database, row, { [column]: value })

export async function createRow(database: string, values: Values, title = "") {
  const page = await createPage(database, title)
  if (page && Object.keys(values).length > 0) {
    setValues(database, page.id, values)
  }
  return page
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
  const entries = Object.entries(values)
  for (let i = 0; i < entries.length; i += 20) {
    for (const [row, value] of entries.slice(i, i + 20)) {
      setValue(database, row, column.id, value)
    }
    await saveEverything()
  }
  updateDatabase(database, replaceColumn(id, column))
}
