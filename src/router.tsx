import {
  Navigate,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from "@tanstack/react-router"
import { AppLayout } from "@/components/app-layout"
import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/baseforge"
import type { RowSearch } from "@/lib/row-panel"
import { HomePage, PageRoute } from "@/pages/lazy-page"

const auth = () => import("@/pages/auth")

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
      component: lazyRouteComponent(() => import("@/pages/trash"), "TrashPage"),
    }),
    createRoute({
      getParentRoute: () => app,
      path: "/whats-new",
      component: lazyRouteComponent(
        () => import("@/pages/whats-new"),
        "WhatsNewPage"
      ),
    }),
    createRoute({
      getParentRoute: () => app,
      path: "/settings",
      component: lazyRouteComponent(
        () => import("@/pages/settings"),
        "SettingsPage"
      ),
    }),
  ]),
  createRoute({
    getParentRoute: () => root,
    path: "/login",
    component: lazyRouteComponent(auth, "LoginPage"),
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/register",
    component: lazyRouteComponent(auth, "RegisterPage"),
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/forgot-password",
    component: lazyRouteComponent(auth, "ForgotPasswordPage"),
  }),
  createRoute({
    getParentRoute: () => root,
    path: "/reset-password",
    component: lazyRouteComponent(auth, "ResetPasswordPage"),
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
