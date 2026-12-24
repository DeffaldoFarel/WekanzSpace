import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { WEEKDAYS, nextDay } from "@/lib/automation"
import { formatRange, shiftDay, today, weekdayOf } from "@/lib/calendar"
import { updateDatabase, type Database } from "@/lib/databases"
import type { Page } from "@/lib/page-tree"
import { changeRepeats, type Repeat } from "@/lib/table"

/** Jadwal untuk membuat baris dari sebuah template. */
export function RepeatDialog({
  database,
  template,
  onClose,
}: {
  database: Database
  template: Page | null
  onClose: () => void
}) {
  return (
    <Dialog
      open={template !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent className="flex flex-col gap-4 sm:max-w-md">
        {template && (
          <RepeatForm
            key={template.id}
            database={database}
            template={template}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Senin lebih dulu. */
const WEEK = [1, 2, 3, 4, 5, 6, 0]

function RepeatForm({
  database,
  template,
  onClose,
}: {
  database: Database
  template: Page
  onClose: () => void
}) {
  const now = today()
  const saved = database.automations?.repeats?.find(
    (r) => r.template === template.id
  )
  const dates = database.columns.filter((c) => c.type === "date")
  const [every, setEvery] = useState<Repeat["every"] | "">(saved?.every ?? "")
  const [weekdays, setWeekdays] = useState(
    saved?.every === "week" ? saved.days : [weekdayOf(now)]
  )
  const [date, setDate] = useState(
    saved?.every === "month" ? saved.days[0] : Number(now.slice(8))
  )
  const [column, setColumn] = useState(
    saved ? (saved.column ?? "") : (dates[0]?.id ?? "")
  )
  const days = every === "week" ? weekdays : every === "month" ? [date] : []
  const validDate = Number.isInteger(date) && date >= 1 && date <= 31
  const valid =
    every === "" ||
    every === "day" ||
    (every === "week" ? weekdays.length > 0 : validDate)
  const repeat: Repeat | null =
    every && valid
      ? {
          template: template.id,
          every,
          days,
          ...(column && { column }),
          // Jadwal baru berlaku mulai hari ini.
          last: saved?.last ?? shiftDay(now, -1),
        }
      : null
  const next = repeat && nextDay(repeat, now)

  return (
    <>
      <div className="flex flex-col gap-1 pr-6">
        <DialogTitle>Ulangi “{template.title || "Tanpa judul"}”</DialogTitle>
        <DialogDescription>
          Baris baru dari template ini muncul sendiri menurut jadwal, saat
          WekanzSpace dibuka.
        </DialogDescription>
      </div>
      <label className="flex flex-col gap-1.5 text-xs">
        <span className="text-muted-foreground">Jadwal</span>
        <NativeSelect
          className="w-full"
          value={every}
          onChange={(event) => setEvery(event.target.value as Repeat["every"])}
        >
          <NativeSelectOption value="">Tidak berulang</NativeSelectOption>
          <NativeSelectOption value="day">Setiap hari</NativeSelectOption>
          <NativeSelectOption value="week">Setiap minggu</NativeSelectOption>
          <NativeSelectOption value="month">Setiap bulan</NativeSelectOption>
        </NativeSelect>
      </label>
      {every === "week" && (
        <div role="group" aria-label="Hari" className="flex flex-wrap gap-1">
          {WEEK.map((day) => {
            const chosen = weekdays.includes(day)
            return (
              <Button
                key={day}
                size="sm"
                variant={chosen ? "default" : "outline"}
                aria-pressed={chosen}
                onClick={() =>
                  setWeekdays(
                    chosen
                      ? weekdays.filter((d) => d !== day)
                      : [...weekdays, day]
                  )
                }
              >
                {WEEKDAYS[day]}
              </Button>
            )
          })}
        </div>
      )}
      {every === "month" && (
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">
            Tanggal (di bulan yang lebih pendek: hari terakhirnya)
          </span>
          <Input
            type="number"
            min={1}
            max={31}
            value={Number.isNaN(date) ? "" : date}
            onChange={(event) => setDate(event.target.valueAsNumber)}
          />
        </label>
      )}
      {every && dates.length > 0 && (
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">Isi tanggalnya ke kolom</span>
          <NativeSelect
            className="w-full"
            value={column}
            onChange={(event) => setColumn(event.target.value)}
          >
            {dates.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name || "Tanpa nama"}
              </NativeSelectOption>
            ))}
            <NativeSelectOption value="">Tidak diisi</NativeSelectOption>
          </NativeSelect>
        </label>
      )}
      <DialogFooter className="items-center">
        <p role="status" className="mr-auto text-xs text-muted-foreground">
          {next &&
            `Berikutnya: ${next === now ? "hari ini" : formatRange(next)}`}
        </p>
        <Button variant="outline" onClick={onClose}>
          Batal
        </Button>
        <Button
          disabled={!valid}
          onClick={() => {
            updateDatabase(
              database.id,
              changeRepeats((all) => [
                ...all.filter((r) => r.template !== template.id),
                ...(repeat ? [repeat] : []),
              ])
            )
            onClose()
          }}
        >
          Simpan
        </Button>
      </DialogFooter>
    </>
  )
}
