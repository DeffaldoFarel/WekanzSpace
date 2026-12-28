import { useState } from "react"
import { toast } from "sonner"
import { BackgroundForm } from "@/components/background-status"
import { Button } from "@/components/ui/button"
import { showError } from "@/lib/baseforge"
import { testPush, turnOffPush, turnOnPush, usePush } from "@/lib/push"
import { useScheduler } from "@/lib/scheduler"

/** Pengingat sebagai pemberitahuan di ponsel ini, di halaman Settings. */
export function PhoneReminders() {
  const on = usePush()
  const background = useScheduler().data?.on
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<void>, message: string) => {
    setBusy(true)
    try {
      await action()
      toast.success(message)
    } catch (error) {
      showError(error)
    } finally {
      setBusy(false)
    }
  }

  if (!on) {
    return (
      <Button
        variant="outline"
        disabled={busy}
        onClick={() =>
          void run(turnOnPush, "This phone now gets your reminders.")
        }
      >
        Turn on
      </Button>
    )
  }
  return (
    <div className="flex w-full flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        On. A reminder without a time arrives at 9:00 AM.
      </p>
      {background === false &&
        (asking ? (
          <div className="w-full border p-3">
            <BackgroundForm onClose={() => setAsking(false)} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 border p-3 text-sm">
            <p className="min-w-0 flex-1 basis-56">
              Reminders can’t be sent until WekanzSpace runs in the background.
            </p>
            <Button size="sm" onClick={() => setAsking(true)}>
              Run in the background
            </Button>
          </div>
        ))}
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void run(testPush, "Sent. It arrives in a moment.")}
        >
          Send a test
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            void run(turnOffPush, "This phone no longer gets your reminders.")
          }
        >
          Turn off reminders
        </Button>
      </div>
    </div>
  )
}
