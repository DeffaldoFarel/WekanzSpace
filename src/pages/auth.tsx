import { useEffect, useState, type ReactNode } from "react"
import { Link, Navigate, useNavigate } from "@tanstack/react-router"
import { toast } from "sonner"
import { EyeIcon, EyeOffIcon } from "lucide-react"
import { AuthHeading, AuthShell } from "@/components/auth-shell"
import { Field } from "@/components/form"
import { Button } from "@/components/ui/button"
import { bf, returnTo, useCurrentUser } from "@/lib/baseforge"
import { useSubmit } from "@/lib/use-submit"
import { warmUp } from "@/lib/warm-up"

function AuthForm({
  title,
  description,
  action,
  onSubmit,
  children,
  corner,
}: {
  title: string
  description: string
  action: string
  onSubmit: (data: Record<string, string>) => Promise<void>
  children: ReactNode
  corner?: ReactNode
}) {
  const form = useSubmit(onSubmit)

  return (
    <AuthShell corner={corner}>
      <AuthHeading title={title}>{description}</AuthHeading>
      <form className="flex flex-col gap-4" onSubmit={form.onSubmit}>
        {children}
        {form.error && (
          <p role="alert" className="text-xs text-destructive">
            {form.error}
          </p>
        )}
        <Button type="submit" className="h-10" disabled={form.busy}>
          {action}
        </Button>
      </form>
    </AuthShell>
  )
}

const EmailField = () => (
  <Field
    label="Email"
    name="email"
    type="email"
    autoComplete="email"
    placeholder="you@example.com"
    className="h-10"
  />
)

/** Isian password dengan tombol untuk melihat yang diketik. */
function PasswordField({
  aside,
  ...props
}: Partial<React.ComponentProps<typeof Field>> & { aside?: ReactNode }) {
  const [shown, setShown] = useState(false)

  return (
    <Field
      label="Password"
      name="password"
      {...props}
      type={shown ? "text" : "password"}
      className="h-10 pr-10"
      aside={aside}
      trailing={
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Show password"
          aria-pressed={shown}
          className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
          onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOffIcon /> : <EyeIcon />}
        </Button>
      }
    />
  )
}

const NewPasswordField = () => (
  <PasswordField
    minLength={8}
    autoComplete="new-password"
    placeholder="At least 8 characters"
  />
)
/**
 * Halaman masuk dan daftar. Bila sesinya baru saja dibuat di sini, kedua
 * kolomnya bergeser membuka aplikasi (lihat index.css). Hasilnya benar hanya
 * bila sudah masuk sejak halaman ini dibuka, jadi tidak perlu animasi.
 */
function useEnterApp() {
  const user = useCurrentUser()
  const navigate = useNavigate()
  const [already] = useState(() => user !== null)
  // Halamannya langsung siap begitu berhasil masuk.
  useEffect(warmUp, [])

  useEffect(() => {
    if (already || !user) return
    void navigate({
      to: "/",
      replace: true,
      viewTransition: !window.matchMedia("(prefers-reduced-motion: reduce)")
        .matches,
    })
  }, [already, user, navigate])

  return already
}

const linkClass = "text-foreground underline underline-offset-4"

export function LoginPage() {
  if (useEnterApp()) return <Navigate to="/" replace />
  return (
    <AuthForm
      title="Welcome back!"
      description="Enter your details to log in to your workspace."
      action="Log in to WekanzSpace"
      onSubmit={async ({ email, password }) => {
        const result = await bf.auth.login(email, password)
        if (bf.auth.isMfaRequired(result)) {
          throw new Error(
            "This account uses two-step verification, which isn’t supported yet."
          )
        }
      }}
      corner={
        <>
          Don’t have an account?{" "}
          <Link to="/register" className={linkClass}>
            Sign up
          </Link>
        </>
      }
    >
      <EmailField />
      <PasswordField
        autoComplete="current-password"
        aside={
          <Link to="/forgot-password" className={linkClass}>
            Forgot password?
          </Link>
        }
      />
    </AuthForm>
  )
}

export function RegisterPage() {
  if (useEnterApp()) return <Navigate to="/" replace />
  return (
    <AuthForm
      title="Create your account"
      description="Your private workspace, ready in a minute."
      action="Create account"
      onSubmit={async ({ name, email, password }) => {
        // Link verifikasi di email otomatis kembali ke aplikasi ini.
        const back = returnTo("/")
        await bf.auth.register(email, password, name, undefined, back)
      }}
      corner={
        <>
          Already have an account?{" "}
          <Link to="/login" className={linkClass}>
            Log in
          </Link>
        </>
      }
    >
      <Field
        label="Name"
        name="name"
        autoComplete="name"
        maxLength={100}
        placeholder="Your name"
        className="h-10"
      />
      <EmailField />
      <NewPasswordField />
    </AuthForm>
  )
}

export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState("")
  const back = (
    <Link to="/login" className={linkClass}>
      Back to log in
    </Link>
  )
  if (sentTo) {
    return (
      <AuthShell>
        <AuthHeading title="Check your email">
          If {sentTo} is registered, a link to create a new password has been
          sent.
        </AuthHeading>
        <p className="text-center text-xs">{back}</p>
      </AuthShell>
    )
  }
  return (
    <AuthForm
      title="Forgot password"
      description="We’ll email you a link to create a new one."
      action="Send link"
      onSubmit={async ({ email }) => {
        await bf.auth.requestPasswordReset(email, returnTo("/reset-password"))
        setSentTo(email)
      }}
      corner={back}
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
      title="New password"
      description="Choose the password you’ll log in with."
      action="Save"
      onSubmit={async ({ password }) => {
        await bf.auth.confirmPasswordReset(token, password)
        toast.success("Password changed. Please log in.")
        await navigate({ to: "/login", replace: true })
      }}
    >
      <NewPasswordField />
    </AuthForm>
  )
}
