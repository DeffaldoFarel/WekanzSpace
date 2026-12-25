import {
  Navigate,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import { AppLayout } from "@/components/app-layout"
import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/baseforge"
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
} from "@/pages/auth"
import type { RowSearch } from "@/lib/row-panel"
import { HomePage, PageRoute } from "@/pages/page"
import { SettingsPage } from "@/pages/settings"
import { TrashPage } from "@/pages/trash"

const root = createRootRoute()
const app = createRoute({
  getParentRoute: () => root,
  id: "app",
  component: AppLayout,
})

const routeTree = root.addChildren([
  app.addChildren([
    createRoute({
      getParentRoute: () => app,
      path: "/",
      component: HomePage,
    }),
    createRoute({
      getParentRoute: () => app,
      path: "/p/$pageId",
      validateSearch: ({ row, peek }: Record<string, unknown>): RowSearch =>
        typeof row !== "string"
          ? {}
          : peek === "center"
            ? { row, peek }
            : { row },
      component: PageRoute,
    }),
    createRoute({
      getParentRoute: () => app,
      path: "/trash",
      component: TrashPage,
    }),
    createRoute({
      getParentRoute: () => app,
      path: "/settings",
      component: SettingsPage,
    }),
  ]),
  createRoute({
    getParentRoute: () => root,
    path: "/login",
    component: LoginPage,
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/register",
    component: RegisterPage,
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/forgot-password",
    component: ForgotPasswordPage,
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/reset-password",
    component: ResetPasswordPage,
  }),
])

export const router = createRouter({
  routeTree,
  defaultNotFoundComponent: () => <Navigate to="/" replace />,
  defaultErrorComponent: ({ error }) => (
    <div className="flex h-full min-h-60 flex-col items-center justify-center gap-3 p-6 text-sm">
      <p>Something went wrong: {errorMessage(error)}</p>
      <Button variant="outline" onClick={() => window.location.reload()}>
        Reload
      </Button>
    </div>
  ),
})

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}
