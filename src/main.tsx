import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"

import "./index.css"
import { ThemeProvider } from "@/components/theme-provider"
import { Tips } from "@/components/tips"
import { Toaster } from "@/components/ui/sonner"
import { bf } from "@/lib/baseforge"
import { queryClient } from "@/lib/pages"
import { warmUp } from "@/lib/warm-up"
import { router } from "@/router"

// Yang belum masuk mengunduhnya di halaman masuk.
if (bf.auth.user) warmUp()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster />
        <Tips />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>
)
