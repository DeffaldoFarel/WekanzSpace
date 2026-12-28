import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { ArrowLeftIcon, DownloadIcon } from "lucide-react"
import { toast } from "sonner"
import { BackgroundStatus } from "@/components/background-status"
import { ConnectedApps } from "@/components/connected-apps"
import { runExport } from "@/components/page-actions"
import { PhoneReminders } from "@/components/phone-reminders"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import { Field } from "@/components/form"
import { deleteAccount } from "@/lib/account"
import { bf, useCurrentUser } from "@/lib/baseforge"
import { canPush } from "@/lib/push"
import { changePassword } from "@/lib/scheduler"
import { useSubmit } from "@/lib/use-submit"
import { VERSION } from "@/lib/version"

const SECTIONS = [
  "Profile",
  "Password",
  "Connected apps",
  "Run in the background",
  ...(canPush ? ["Reminders on this phone"] : []),
  "Export all content",
  "Delete account",
]
const idOf = (title: string) =>
  `settings-${title.toLowerCase().replaceAll(" ", "-")}`

/** Judul dan penjelasan di kiri, pengaturannya di kanan. */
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
      id={idOf(title)}
      aria-label={title}
      className="grid scroll-mt-4 gap-3 border-b py-6 first:pt-0 last:border-b-0 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-6"
    >
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        {description && (
          <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-3">{children}</div>
    </section>
  )
}

/**
 * Bagian yang sedang dibaca ditandai. Yang dipilih dari daftar tetap ditandai
 * sampai digulir sendiri, karena bagian paling bawah tidak bisa naik ke atas.
 */
function SectionNav() {
  const [active, setActive] = useState(SECTIONS[0])
  const picked = useRef(false)

  useEffect(() => {
    const follow = () => {
      if (picked.current) return
      const last = document.getElementById(idOf(SECTIONS.at(-1)!))
      const bottom =
        last && last.getBoundingClientRect().bottom <= window.innerHeight
      const passed = SECTIONS.filter(
        (title) =>
          (document.getElementById(idOf(title))?.getBoundingClientRect().top ??
            Infinity) < 120
      )
      const scrolled = passed.length > 1
      setActive(
        bottom && scrolled ? SECTIONS.at(-1)! : (passed.at(-1) ?? SECTIONS[0])
      )
    }
    const release = () => (picked.current = false)
    const events = ["wheel", "touchmove", "keydown"]
    events.forEach((name) => window.addEventListener(name, release))
    document.addEventListener("scroll", follow, true)
    return () => {
      events.forEach((name) => window.removeEventListener(name, release))
      document.removeEventListener("scroll", follow, true)
    }
  }, [])

  return (
    <nav
      aria-label="Settings sections"
      className="min-w-0 max-lg:order-last max-lg:col-span-2 max-lg:border-b"
    >
      <ul className="flex gap-0.5 max-lg:overflow-x-auto lg:flex-col">
        {SECTIONS.map((title) => (
          <li key={title}>
            <button
              type="button"
              aria-current={active === title || undefined}
              className="w-full px-2 py-1.5 text-left text-sm whitespace-nowrap text-muted-foreground hover:bg-muted/60 hover:text-foreground aria-current:bg-muted aria-current:font-medium aria-current:text-foreground aria-current:shadow-[inset_0_-2px_0] aria-current:shadow-foreground lg:aria-current:shadow-[inset_2px_0_0] pointer-coarse:py-2.5"
              onClick={() => {
                picked.current = true
                setActive(title)
                const still = matchMedia(
                  "(prefers-reduced-motion: reduce)"
                ).matches
                document.getElementById(idOf(title))?.scrollIntoView({
                  behavior: still ? "auto" : "smooth",
                  block: "start",
                })
              }}
            >
              {title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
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
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-5 py-4 sm:px-6 lg:flex-row lg:gap-10 lg:py-16">
      <div className="grid grid-cols-[1fr_auto] items-center gap-4 lg:sticky lg:top-16 lg:flex lg:w-44 lg:shrink-0 lg:flex-col lg:items-stretch lg:self-start">
        <Link
          to="/"
          className={buttonVariants({
            variant: "ghost",
            size: "sm",
            className:
              "self-start justify-self-start text-muted-foreground max-lg:col-span-2",
          })}
        >
          <ArrowLeftIcon /> Back to Space
        </Link>
        <h1 className="px-2 text-xl font-semibold tracking-tight">Settings</h1>
        <SectionNav />
        <p className="flex items-center gap-2 px-2 text-xs text-muted-foreground">
          <img src="/logo.png" alt="" className="size-5" />
          <Link
            to="/whats-new"
            aria-label={`WekanzSpace ${VERSION}, what’s new`}
            data-tip="What’s new"
            className="hover:text-foreground hover:underline pointer-coarse:py-3"
          >
            WekanzSpace {VERSION}
          </Link>
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <Section title="Profile" description={user.email}>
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
          title="Run in the background"
          description="Lets repeating rows, automations at set times, and phone reminders run while WekanzSpace is closed. Add them from a table’s Options menu."
        >
          <BackgroundStatus settings />
        </Section>
        {canPush && (
          <Section
            title="Reminders on this phone"
            description="Get a notification when a reminder is due, even while WekanzSpace is closed. Its title and date are sent through Google."
          >
            <PhoneReminders />
          </Section>
        )}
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
      </div>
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

/** Formulirnya baru terbuka bila memang mau diganti. */
function PasswordForm() {
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async ({ current, password }) => {
    const running = await changePassword(current, password)
    toast.success("Password changed.")
    if (!running) {
      toast.warning(
        "WekanzSpace no longer runs in the background. Turn it on again below."
      )
    }
    setOpen(false)
  })
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Change password…
      </Button>
    )
  }
  return (
    <form className="flex w-full max-w-xs flex-col gap-3" onSubmit={onSubmit}>
      <Field
        label="Current password"
        name="current"
        type="password"
        autoComplete="current-password"
        autoFocus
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
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          Change password
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => setOpen(false)}
        >
          Cancel
        </Button>
      </div>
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
