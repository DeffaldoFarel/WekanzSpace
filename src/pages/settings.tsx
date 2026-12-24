import { useState, type ReactNode } from "react"
import { DownloadIcon } from "lucide-react"
import { toast } from "sonner"
import { runExport } from "@/components/page-actions"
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
    <section className="flex flex-col items-start gap-4 border-t py-6">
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
      <h1 className="text-xl font-semibold tracking-tight">Pengaturan</h1>
      <p className="mt-1 mb-6 text-xs text-muted-foreground">{user.email}</p>
      <Section title="Profil">
        <NameForm name={user.name ?? ""} />
      </Section>
      <Section
        title="Kata sandi"
        description="Setelah diganti, perangkat lain harus masuk lagi."
      >
        <PasswordForm />
      </Section>
      <Section
        title="Ekspor semua catatan"
        description="Satu ZIP berisi halaman sebagai Markdown, tabel sebagai CSV, dan semua lampirannya. Isi sampah dan riwayat tidak ikut."
      >
        <Button variant="outline" onClick={() => void runExport()}>
          <DownloadIcon /> Ekspor semua
        </Button>
      </Section>
      <Section
        title="Hapus akun"
        description="Akun dan semua catatan dihapus permanen, termasuk isi sampah."
      >
        <DeleteAccount />
      </Section>
    </div>
  )
}

function NameForm({ name }: { name: string }) {
  const { busy, error, onSubmit } = useSubmit(async ({ name }) => {
    await bf.auth.updateProfile({ name: name.trim() })
    toast.success("Nama diganti.")
  })
  return (
    <form className="flex w-full max-w-xs flex-col gap-3" onSubmit={onSubmit}>
      <Field
        label="Nama"
        name="name"
        autoComplete="name"
        maxLength={100}
        defaultValue={name}
      />
      <FormError>{error}</FormError>
      <Button type="submit" className="self-start" disabled={busy}>
        Simpan nama
      </Button>
    </form>
  )
}

function PasswordForm() {
  const { busy, error, onSubmit } = useSubmit(
    async ({ current, password }, form) => {
      await bf.auth.changePassword(current, password)
      form.reset()
      toast.success("Kata sandi diganti.")
    }
  )
  return (
    <form className="flex w-full max-w-xs flex-col gap-3" onSubmit={onSubmit}>
      <Field
        label="Kata sandi sekarang"
        name="current"
        type="password"
        autoComplete="current-password"
      />
      <Field
        label="Kata sandi baru"
        hint="Minimal 8 karakter."
        name="password"
        type="password"
        minLength={8}
        autoComplete="new-password"
      />
      <FormError>{error}</FormError>
      <Button type="submit" className="self-start" disabled={busy}>
        Ganti kata sandi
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
        Hapus akun
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <AlertDialogContent>
          <form className="contents" onSubmit={onSubmit}>
            <AlertDialogHeader>
              <AlertDialogTitle>Hapus akun dan semua catatan?</AlertDialogTitle>
              <AlertDialogDescription>
                Semua halaman, tabel, file, dan riwayat Anda akan dihapus.
                Tindakan ini tidak bisa dibatalkan, jadi ekspor dulu bila masih
                membutuhkannya.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="flex flex-col gap-3">
              <Field
                label="Kata sandi"
                name="confirmation"
                type="password"
                autoComplete="current-password"
              />
              <FormError>{error}</FormError>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Batal</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy ? "Menghapus…" : "Hapus permanen"}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
