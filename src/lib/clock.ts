import { useSyncExternalStore } from "react"
import { thisMinute, today } from "./calendar"

function subscribe(listener: () => void) {
  const timer = setInterval(listener, 15_000)
  // Tab yang lama tidak dibuka bisa melewatkan pergantian hari.
  document.addEventListener("visibilitychange", listener)
  return () => {
    clearInterval(timer)
    document.removeEventListener("visibilitychange", listener)
  }
}

/** Hari ini; komponennya digambar ulang saat hari berganti. */
export const useToday = () => useSyncExternalStore(subscribe, () => today())
export const useMinute = () =>
  useSyncExternalStore(subscribe, () => thisMinute())
