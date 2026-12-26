import { describe, expect, test } from "vitest"
import { describeSchedule, dueJobs, dueMoment, nextMoment } from "./schedule"
import {
  mapFormulas,
  type DatabaseConfig,
  type Schedule,
  type Step,
} from "./table"

const schedule = (patch: Partial<Schedule>): Schedule => ({
  id: "j",
  name: "Uji",
  every: "day",
  days: [],
  time: "07:00",
  steps: [],
  last: "",
  ...patch,
})

describe("jadwal", () => {
  test("jatuh tempo sekali untuk tiap waktunya", () => {
    const daily = schedule({ last: "2026-12-25T07:00" })
    expect(dueMoment(daily, "2026-12-26T06:59")).toBeNull()
    expect(dueMoment(daily, "2026-12-26T07:00")).toBe("2026-12-26T07:00")
    expect(
      dueMoment({ ...daily, last: "2026-12-26T07:00" }, "2026-12-26T23:59")
    ).toBeNull()
    expect(dueMoment({ ...daily, off: true }, "2026-12-26T08:00")).toBeNull()
  })

  test("yang terlewat hanya disusul sekali, dan tidak dari sebelum dinyalakan", () => {
    const monthly = schedule({
      every: "month",
      days: [31],
      last: "2026-10-31T07:00",
    })
    // Bulan pendek memakai hari terakhirnya.
    expect(dueMoment(monthly, "2026-12-05T10:00")).toBe("2026-11-30T07:00")
    expect(dueMoment(monthly, "2026-12-31T06:00")).toBe("2026-11-30T07:00")
    expect(
      dueMoment(monthly, "2026-12-05T10:00", "2026-12-01T00:00")
    ).toBeNull()
    expect(dueMoment(monthly, "2026-12-31T07:00", "2026-12-01T00:00")).toBe(
      "2026-12-31T07:00"
    )
  })

  test("mingguan memakai hari yang dipilih, tiap jam memakai awal jamnya", () => {
    // 26 Desember 2026 hari Sabtu.
    const weekly = schedule({ every: "week", days: [1] })
    expect(dueMoment(weekly, "2026-12-26T12:00")).toBe("2026-12-21T07:00")
    expect(nextMoment(weekly, "2026-12-26T12:00")).toBe("2026-12-28T07:00")
    const hourly = schedule({ every: "hour", last: "2026-12-26T11:20" })
    expect(dueMoment(hourly, "2026-12-26T11:59")).toBeNull()
    expect(dueMoment(hourly, "2026-12-26T12:01")).toBe("2026-12-26T12:00")
    expect(nextMoment(hourly, "2026-12-31T23:10")).toBe("2027-01-01T00:00")
  })

  test("waktu berikutnya melewati hari ini bila jamnya sudah lewat", () => {
    expect(nextMoment(schedule({}), "2026-12-26T06:59")).toBe(
      "2026-12-26T07:00"
    )
    expect(nextMoment(schedule({}), "2026-12-26T07:00")).toBe(
      "2026-12-27T07:00"
    )
    expect(
      nextMoment(schedule({ every: "month", days: [1] }), "2027-01-01T07:00")
    ).toBe("2027-02-01T07:00")
  })

  test("diurutkan menurut waktunya, dan bisa dibaca", () => {
    const tables = [
      { id: "a", automations: { schedules: [schedule({ id: "siang" })] } },
      {
        id: "b",
        automations: { schedules: [schedule({ id: "pagi", time: "05:30" })] },
      },
      { id: "c", automations: null },
    ]
    expect(
      dueJobs(tables, "2026-12-26T08:00", "").map((job) => job.schedule.id)
    ).toEqual(["pagi", "siang"])
    expect(describeSchedule(schedule({ every: "week", days: [1, 5] }))).toBe(
      "Every Monday and Friday at 7:00 AM"
    )
    expect(describeSchedule(schedule({ every: "hour" }))).toBe("Every hour")
  })

  test("rumus di langkahnya ikut berubah bersama tabelnya", () => {
    const step: Step = {
      kind: "add",
      table: "t",
      values: [{ column: "k", kind: "formula", value: "{lama}" }],
    }
    const config: DatabaseConfig = {
      columns: [],
      views: [],
      automations: { schedules: [schedule({ steps: [step] })] },
    }
    const changed = mapFormulas(config, (f) => f.replace("lama", "baru"))
    expect(changed.automations!.schedules![0].steps[0]).toMatchObject({
      values: [{ value: "{baru}" }],
    })
    expect(changed.automations).not.toHaveProperty("rules")
  })
})
