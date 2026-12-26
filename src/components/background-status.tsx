import { useState } from "react"
import { toast } from "sonner"
import { AppDetails } from "@/components/connected-apps"
import { Field } from "@/components/form"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage, showError } from "@/lib/baseforge"
import {
  deviceZone,
  turnOffSchedules,
  turnOnSchedules,
  useScheduler,
  useSchedulerApp,
} from "@/lib/scheduler"
import { useSubmit } from "@/lib/use-submit"

/**
 * Apakah server boleh bekerja untuk akun ini selama aplikasinya tertutup.
 * `settings`: dengan semua pengaturannya, di halaman Settings.
 */
export function BackgroundStatus({ settings }: { settings?: boolean }) {
  const { data, error } = useScheduler()
  const app = useSchedulerApp()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  if (error) {
    return (
      <p role="alert" className="text-xs text-destructive">
        {errorMessage(error)}
      </p>
    )
  }
  if (!data) return <Skeleton className="h-8 w-full" />
  if (!data.on) {
    return asking ? (
      <div className="w-full border p-3">
        <BackgroundForm onClose={() => setAsking(false)} />
      </div>
    ) : (
      <div className="flex w-full flex-wrap items-center gap-3 border p-3 text-xs">
        <p className="min-w-0 flex-1 basis-56">
          {settings
            ? "Off. Nothing runs while WekanzSpace is closed."
            : "Automations at set times don’t run until this is turned on."}
        </p>
        <Button size="sm" onClick={() => setAsking(true)}>
          Run in the background
        </Button>
      </div>
    )
  }
  const moved = data.zone !== deviceZone()
  return (
    <div className="flex w-full flex-wrap items-center gap-3 text-xs text-muted-foreground">
      <p className="min-w-0 flex-1 basis-56">
        {settings ? "On" : "Runs in the background"}. Times are in {data.zone}.
        {moved &&
          ` Turn it off and on again${settings ? "" : " in Settings"} to use this device’s time zone.`}
      </p>
      {settings && (
        <div className="flex gap-1 text-foreground">
          {app && <AppDetails app={app} />}
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await turnOffSchedules()
                toast.success("Nothing runs in the background anymore.")
              } catch (reason) {
                showError(reason)
              } finally {
                setBusy(false)
              }
            }}
          >
            Turn off
          </Button>
        </div>
      )}
    </div>
  )
}

/** Minta password sekali, supaya server mendapat kuncinya sendiri. */
export function BackgroundForm({
  cancel = "Cancel",
  onClose,
}: {
  cancel?: string
  onClose: () => void
}) {
  const { busy, error, onSubmit } = useSubmit(async ({ scheduling }) => {
    await turnOnSchedules(scheduling)
    toast.success("WekanzSpace now runs in the background.")
    onClose()
  })
  return (
    <form className="flex w-full flex-col gap-3" onSubmit={onSubmit}>
      <Field
        label="Your password"
        hint="The server gets its own access to your workspace. You can turn it off in Settings."
        name="scheduling"
        type="password"
        autoComplete="current-password"
        autoFocus
      />
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          Turn on
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>
          {cancel}
        </Button>
      </div>
    </form>
  )
}
