import { useState, type ReactNode } from "react"
import { Link, Navigate, useNavigate } from "@tanstack/react-router"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { bf, errorMessage, requestEmail, useCurrentUser } from "@/lib/baseforge"

function AuthForm({
  title,
  action,
  onSubmit,
  children,
  footer,
}: {
  title: string
  action: string
  onSubmit: (data: Record<string, string>) => Promise<void>
  children: ReactNode
  footer?: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <form
        className="flex w-full max-w-xs flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault()
          const data = Object.fromEntries(
            new FormData(event.currentTarget)
          ) as Record<string, string>
          setBusy(true)
          setError("")
          try {
            await onSubmit(data)
          } catch (reason) {
            setError(errorMessage(reason))
          } finally {
            setBusy(false)
          }
        }}
      >
        <div>
          <p className="text-xs text-muted-foreground">WekanzSpace</p>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        </div>
        {children}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" disabled={busy}>
          {action}
        </Button>
        {footer && (
          <div className="flex flex-col gap-1 text-xs text-muted-foreground">
            {footer}
          </div>
        )}
      </form>
    </main>
  )
}

function Field({
  label,
  hint,
  ...props
}: React.ComponentProps<typeof Input> & { label: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={props.name}>{label}</Label>
      <Input id={props.name} required {...props} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

const EmailField = () => (
  <Field label="Email" name="email" type="email" autoComplete="email" />
)
const NewPasswordField = () => (
  <Field
    label="Kata sandi"
    hint="Minimal 8 karakter."
    name="password"
    type="password"
    minLength={8}
    autoComplete="new-password"
  />
)
const linkClass = "text-foreground underline underline-offset-4"

export function LoginPage() {
  if (useCurrentUser()) return <Navigate to="/" replace />
  return (
    <AuthForm
      title="Masuk"
      action="Masuk"
      onSubmit={async ({ email, password }) => {
        const result = await bf.auth.login(email, password)
        if (bf.auth.isMfaRequired(result)) {
          throw new Error(
            "Akun ini memakai verifikasi dua langkah, yang belum didukung."
          )
        }
      }}
      footer={
        <>
          <span>
            Belum punya akun?{" "}
            <Link to="/register" className={linkClass}>
              Daftar
            </Link>
          </span>
          <Link to="/forgot-password" className={linkClass}>
            Lupa kata sandi
          </Link>
        </>
      }
    >
      <EmailField />
      <Field
        label="Kata sandi"
        name="password"
        type="password"
        autoComplete="current-password"
      />
    </AuthForm>
  )
}

export function RegisterPage() {
  if (useCurrentUser()) return <Navigate to="/" replace />
  return (
    <AuthForm
      title="Buat akun"
      action="Daftar"
      onSubmit={async ({ name, email, password }) => {
        await bf.auth.register(email, password, name)
      }}
      footer={
        <span>
          Sudah punya akun?{" "}
          <Link to="/login" className={linkClass}>
            Masuk
          </Link>
        </span>
      }
    >
      <Field label="Nama" name="name" autoComplete="name" maxLength={100} />
      <EmailField />
      <NewPasswordField />
    </AuthForm>
  )
}

export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState("")
  const back = (
    <Link to="/login" className={linkClass}>
      Kembali ke halaman masuk
    </Link>
  )
  if (sentTo) {
    return (
      <main className="flex min-h-svh items-center justify-center p-6">
        <div className="flex max-w-xs flex-col gap-3 text-sm">
          <h1 className="text-xl font-semibold tracking-tight">
            Periksa email Anda
          </h1>
          <p className="text-muted-foreground">
            Jika {sentTo} terdaftar, tautan untuk membuat kata sandi baru sudah
            dikirim.
          </p>
          {back}
        </div>
      </main>
    )
  }
  return (
    <AuthForm
      title="Lupa kata sandi"
      action="Kirim tautan"
      onSubmit={async ({ email }) => {
        await requestEmail("request-password-reset", email, "/reset-password")
        setSentTo(email)
      }}
      footer={back}
    >
      <EmailField />
    </AuthForm>
  )
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  // Dibaca sekali: token ada di bagian # agar tidak terkirim ke server web.
  const [token] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get("reset_token")
  )
  if (!token) return <Navigate to="/forgot-password" replace />
  return (
    <AuthForm
      title="Kata sandi baru"
      action="Simpan"
      onSubmit={async ({ password }) => {
        await bf.auth.confirmPasswordReset(token, password)
        toast.success("Kata sandi diganti. Silakan masuk.")
        await navigate({ to: "/login", replace: true })
      }}
    >
      <NewPasswordField />
    </AuthForm>
  )
}
