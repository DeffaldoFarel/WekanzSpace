import { useSyncExternalStore } from "react"

const small = window.matchMedia("(max-width: 640px)")
const follow = (onChange: () => void) => {
  small.addEventListener("change", onChange)
  return () => small.removeEventListener("change", onChange)
}

/** Layar selebar ponsel, diikuti saat diputar atau dilebarkan. */
export const useSmallScreen = () =>
  useSyncExternalStore(follow, () => small.matches)
