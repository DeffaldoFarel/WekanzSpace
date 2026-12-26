import { useState, type ReactNode } from "react"
import { Link, Navigate, useNavigate } from "@tanstack/react-router"
import { toast } from "sonner"
import { Field } from "@/components/form"
import { Button } from "@/components/ui/button"
import { bf, returnTo, useCurrentUser } from "@/lib/baseforge"
import { useSubmit } from "@/lib/use-submit"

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
  const form = useSubmit(onSubmit)

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <form
        className="flex w-full max-w-xs flex-col gap-5"
        onSubmit={form.onSubmit}
      >
        <div>
          <img src="/logo.png" alt="" className="mb-4 size-12" />
          <p className="text-xs text-muted-foreground">WekanzSpace</p>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        </div>
        {children}
        {form.error && (
          <p role="alert" className="text-xs text-destructive">
            {form.error}
          </p>
        )}
        <Button type="submit" size="lg" disabled={form.busy}>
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

const EmailField = () => (
  <Field label="Email" name="email" type="email" autoComplete="email" />
)
const NewPasswordField = () => (
  <Field
    label="Password"
    hint="At least 8 characters."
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
      title="Log in"
      action="Log in"
      onSubmit={async ({ email, password }) => {
        const result = await bf.auth.login(email, password)
        if (bf.auth.isMfaRequired(result)) {
          throw new Error(
            "This account uses two-step verification, which isn’t supported yet."
          )
        }
      }}
      footer={
        <>
          <span>
            Don’t have an account?{" "}
            <Link to="/register" className={linkClass}>
              Sign up
            </Link>
          </span>
          <Link to="/forgot-password" className={linkClass}>
            Forgot password
          </Link>
        </>
      }
    >
      <EmailField />
      <Field
        label="Password"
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
      title="Create an account"
      action="Sign up"
      onSubmit={async ({ name, email, password }) => {
        // Link verifikasi di email otomatis kembali ke aplikasi ini.
        const back = returnTo("/")
        await bf.auth.register(email, password, name, undefined, back)
      }}
      footer={
        <span>
          Already have an account?{" "}
          <Link to="/login" className={linkClass}>
            Log in
          </Link>
        </span>
      }
    >
      <Field label="Name" name="name" autoComplete="name" maxLength={100} />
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
      <main className="flex min-h-svh items-center justify-center p-6">
        <div className="flex max-w-xs flex-col gap-3 text-sm">
          <h1 className="text-xl font-semibold tracking-tight">
            Check your email
          </h1>
          <p className="text-muted-foreground">
            If {sentTo} is registered, a link to create a new password has been
            sent.
          </p>
          {back}
        </div>
      </main>
    )
  }
  return (
    <AuthForm
      title="Forgot password"
      action="Send link"
      onSubmit={async ({ email }) => {
        await bf.auth.requestPasswordReset(email, returnTo("/reset-password"))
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
      title="New password"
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
