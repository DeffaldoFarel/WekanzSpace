import { useState, type ReactNode } from "react"
import { DownloadIcon } from "lucide-react"
import { toast } from "sonner"
import { ConnectedApps } from "@/components/connected-apps"
import { runExport } from "@/components/page-actions"
import { SchedulerStatus } from "@/components/scheduler-status"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/form"
import { deleteAccount } from "@/lib/account"
import { bf, useCurrentUser } from "@/lib/baseforge"
import { useSubmit } from "@/lib/use-submit"
import { VERSION } from "@/lib/version"

function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col items-start gap-4 border-t py-6"
    >
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        {description && (
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </section>
  )
}

const FormError = ({ children }: { children: string }) =>
  children && (
    <p role="alert" className="text-xs text-destructive">
      {children}
    </p>
  )

export function SettingsPage() {
  const user = useCurrentUser()
  if (!user) return null
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 mb-6 text-xs text-muted-foreground">{user.email}</p>
      <Section title="Profile">
        <NameForm name={user.name ?? ""} />
      </Section>
      <Section
        title="Password"
        description="After a change, other devices have to log in again."
      >
        <PasswordForm />
      </Section>
      <Section
        title="Connected apps"
        description="Agents such as Claude that can use your workspace. Changing your password disconnects them all."
      >
        <ConnectedApps />
      </Section>
      <Section
        title="Schedules"
        description="Run scheduled actions and recurring rows on the server, also while WekanzSpace is closed. Add them from a table’s Options menu."
      >
        <SchedulerStatus settings />
      </Section>
      <Section
        title="Export all content"
        description="One ZIP with pages as Markdown, tables as CSV, and all attachments. Trash and history aren’t included."
      >
        <Button variant="outline" onClick={() => void runExport()}>
          <DownloadIcon /> Export all
        </Button>
      </Section>
      <Section
        title="Delete account"
        description="Your account and all your content are permanently deleted, including the Trash."
      >
        <DeleteAccount />
      </Section>
      <p className="flex items-center gap-2 border-t py-6 text-xs text-muted-foreground">
        <img src="/logo.png" alt="" className="size-6" />
        <span>WekanzSpace {VERSION}</span>
      </p>
    </div>
  )
}

function NameForm({ name }: { name: string }) {
  const [typed, setTyped] = useState(name)
  const changed = typed.trim() !== "" && typed.trim() !== name
  const { busy, error, onSubmit } = useSubmit(async ({ name }) => {
    await bf.auth.updateProfile({ name: name.trim() })
    toast.success("Name updated.")
  })
  return (
    <form className="flex w-full max-w-xs flex-col gap-3" onSubmit={onSubmit}>
      <Field
        label="Name"
        name="name"
        autoComplete="name"
        maxLength={100}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <FormError>{error}</FormError>
      <Button
        type="submit"
        className="self-start data-disabled:opacity-50"
        disabled={busy || !changed}
        // Fokusnya tidak hilang setelah tersimpan.
        focusableWhenDisabled
      >
        Save name
      </Button>
    </form>
  )
}

function PasswordForm() {
  const { busy, error, onSubmit } = useSubmit(
    async ({ current, password }, form) => {
      await bf.auth.changePassword(current, password)
      form.reset()
      toast.success("Password changed.")
    }
  )
  return (
    <form className="flex w-full max-w-xs flex-col gap-3" onSubmit={onSubmit}>
      <Field
        label="Current password"
        name="current"
        type="password"
        autoComplete="current-password"
      />
      <Field
        label="New password"
        hint="At least 8 characters."
        name="password"
        type="password"
        minLength={8}
        autoComplete="new-password"
      />
      <FormError>{error}</FormError>
      <Button type="submit" className="self-start" disabled={busy}>
        Change password
      </Button>
    </form>
  )
}

function DeleteAccount() {
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(({ confirmation }) =>
    deleteAccount(confirmation)
  )
  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        Delete account
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <AlertDialogContent>
          <form className="contents" onSubmit={onSubmit}>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Delete your account and all content?
              </AlertDialogTitle>
              <AlertDialogDescription>
                All your pages, tables, files, and history will be deleted. This
                can’t be undone, so export first if you still need them.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="flex flex-col gap-3">
              <Field
                label="Password"
                name="confirmation"
                type="password"
                autoComplete="current-password"
              />
              <FormError>{error}</FormError>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy ? "Deleting…" : "Delete permanently"}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
