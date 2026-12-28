import type { DragEndEvent } from "@dnd-kit/core"

// Yang berpindah tempat meluncur dari letak lamanya. Letaknya dicatat sebelum
// datanya diubah, lalu dibandingkan setiap kali isinya digambar ulang. Yang
// digerakkan hanya `transform`, jadi tata letaknya langsung benar.

const TIMING = { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" }
/** Perubahan yang datang setelah ini bukan akibat dari yang dicatat. */
const WAIT_MS = 500
/** Lebih banyak dari ini terlalu berat untuk digerakkan bersamaan. */
const MOST = 500

/** Baris tabel, dan apa pun yang bertanda `data-settle`. */
const SETTLES = "[data-settle], tr:not([data-rest])"

type Point = { x: number; y: number }
type Key = string | Element
type Seen = Point & {
  element: Element
  /** Geraknya: dari sejauh ini ke letak sebenarnya. */
  from?: Point & { animation: Animation }
}
type Lifted = {
  is: (element: HTMLElement) => boolean
  /** Letak di layar; kosong bila di sumbu itu ia tidak ikut kursornya. */
  x?: number
  y?: number
}

const isCalm = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Yang sedang bergerak di tiap daerah. */
const running = new WeakMap<Element, () => void>()
/** Yang perubahannya sedang diikuti. */
const waiting = new WeakSet<Element>()

/** Sisa jarak yang belum ditempuh. */
function offset({ from }: Seen): Point {
  const progress = from?.animation.effect?.getComputedTiming().progress ?? 1
  return from
    ? { x: from.x * (1 - progress), y: from.y * (1 - progress) }
    : { x: 0, y: 0 }
}

/** Unsurnya bisa dibuat ulang di tempat lain, jadi dikenali dari ID-nya. */
function keyed(area: Element, items: string): [Key, HTMLElement][] {
  const counts = new Map<string, number>()
  return [...area.querySelectorAll<HTMLElement>(items)].map((element) => {
    const id = element.dataset.settle || element.dataset.row
    if (!id) return [element, element]
    // Satu baris bisa tampil di beberapa kelompok atau hari.
    const count = counts.get(id) ?? 0
    counts.set(id, count + 1)
    return [`${id}#${count}`, element]
  })
}

/**
 * Dipanggil tepat sebelum isi `area` berubah. `lifted` adalah yang baru
 * dilepas, dan berangkat dari letak kursornya; yang baru muncul dan cocok
 * dengan `reveal` memudar masuk.
 */
export function settle(
  area: Element | null | undefined,
  {
    items = SETTLES,
    lifted,
    reveal,
  }: { items?: string; lifted?: Lifted; reveal?: string } = {}
) {
  if (!area || isCalm()) return

  // Diukur dari sudut isi daerahnya, supaya menggulir tidak dianggap berpindah.
  const origin = () => {
    const { left, top } = area.getBoundingClientRect()
    return { x: left - area.scrollLeft, y: top - area.scrollTop }
  }
  const seen = new Map<Key, Seen>()
  const start = origin()
  for (const [key, element] of keyed(area, items)) {
    const { left, top } = element.getBoundingClientRect()
    const held = lifted?.is(element)
    seen.set(key, {
      element,
      x: ((held ? lifted?.x : undefined) ?? left) - start.x,
      y: ((held ? lifted?.y : undefined) ?? top) - start.y,
    })
  }
  running.get(area)?.()

  /** Yang bisa digulir; `data-settle-frame` menandai yang di dalam daerahnya. */
  const frames = [
    area as HTMLElement,
    ...area.querySelectorAll<HTMLElement>("[data-settle-frame]"),
  ]
  const known = new WeakSet(reveal ? area.querySelectorAll(reveal) : [])
  const animations = new Set<Animation>()
  const animate = (element: HTMLElement, steps: Keyframe[]) => {
    const animation = element.animate(steps, TIMING)
    animations.add(animation)
    const forget = () => {
      animations.delete(animation)
      if (animations.size > 0) return
      for (const frame of frames) delete frame.dataset.settling
    }
    animation.onfinish = forget
    animation.oncancel = forget
    return animation
  }

  const play = () => {
    const { innerWidth, innerHeight } = window
    const { x: left, y: top } = origin()
    const moves: (() => void)[] = []
    for (const [key, element] of keyed(area, items)) {
      const last = seen.get(key)
      const box = element.getBoundingClientRect()
      const isSame = last?.element === element
      const ahead = last && isSame ? offset(last) : { x: 0, y: 0 }
      const x = box.left - ahead.x - left
      const y = box.top - ahead.y - top
      if (!last) {
        seen.set(key, { element, x, y })
        continue
      }
      const isStill = Math.abs(last.x - x) < 0.5 && Math.abs(last.y - y) < 0.5
      if (isSame && isStill) continue
      const rest = offset(last)
      // Yang datang dari jauh cukup masuk dari tepi layar.
      const limit = (by: number, most: number) =>
        Math.max(-most, Math.min(most, by))
      const from = {
        x: limit(last.x + rest.x - x, innerWidth),
        y: limit(last.y + rest.y - y, innerHeight),
      }
      const now = { element, x, y }
      seen.set(key, now)
      const at = { x: x + left, y: y + top }
      const isSeen =
        Math.min(at.y, at.y + from.y) < innerHeight &&
        Math.max(at.y, at.y + from.y) + box.height > 0 &&
        Math.min(at.x, at.x + from.x) < innerWidth &&
        Math.max(at.x, at.x + from.x) + box.width > 0
      const isMoved = Math.abs(from.x) >= 0.5 || Math.abs(from.y) >= 0.5
      const isLifted = lifted?.is(last.element as HTMLElement)
      moves.push(() => {
        if (isSame) last.from?.animation.cancel()
        if (!isSeen || !isMoved) return
        const above = isLifted && !element.matches("td, th") && { zIndex: 20 }
        const animation = animate(element, [
          { transform: `translate(${from.x}px, ${from.y}px)`, ...above },
          { transform: "none", ...above },
        ])
        seen.set(key, { ...now, from: { ...from, animation } })
      })
    }
    if (reveal) {
      for (const element of area.querySelectorAll<HTMLElement>(reveal)) {
        if (known.has(element)) continue
        known.add(element)
        const { top, bottom } = element.getBoundingClientRect()
        if (bottom < 0 || top > innerHeight) continue
        moves.push(() => void animate(element, [{ opacity: 0 }, {}]))
      }
    }
    if (moves.length === 0 || moves.length > MOST) return
    // Yang masih di luar tepinya tidak memunculkan bilah gulir sebentar.
    for (const frame of frames) {
      if (
        frame.scrollHeight <= frame.clientHeight &&
        getComputedStyle(frame).overflowY === "auto"
      ) {
        frame.dataset.settling = ""
      }
    }
    for (const move of moves) move()
  }

  // Dipanggil setelah tiap penggambaran ulang, sebelum terlihat di layar.
  const observer = new MutationObserver(play)
  const stop = () => {
    observer.disconnect()
    waiting.delete(area)
  }
  const timer = setTimeout(stop, WAIT_MS)
  waiting.add(area)
  observer.observe(area, { childList: true, subtree: true })
  running.set(area, () => {
    clearTimeout(timer)
    stop()
    for (const animation of [...animations]) animation.cancel()
  })
  // Yang dilepas segera menggantikan bayangannya di kursor, juga bila tidak
  // jadi berpindah.
  play()
}

/** Dipanggil sebelum sebuah kelompok atau induk baris dilipat atau dibuka. */
export const settleFold = (inside: Element | null) =>
  settle(inside?.closest("[data-settle-area]"), { reveal: SETTLES })

/**
 * Dipanggil sebelum daftarnya digambar dengan urutan baru. Yang baru dilepas
 * atau dilipat sudah diikuti sejak sebelum datanya berubah.
 */
export function settleOrder(area: Element | null) {
  if (area && !waiting.has(area)) settle(area, { reveal: SETTLES })
}

/** Kotak polos yang bergeser dan melebar dari letak `from`. */
export function stretchFrom(element: Element, from: Element) {
  if (isCalm()) return
  const now = element.getBoundingClientRect()
  const last = from.getBoundingClientRect()
  if (now.width === 0 || now.height === 0 || last.width === 0) return
  const move = `translate(${last.left - now.left}px, ${last.top - now.top}px)`
  const size = `scale(${last.width / now.width}, ${last.height / now.height})`
  element.animate(
    [
      { transformOrigin: "0 0", transform: `${move} ${size}` },
      { transformOrigin: "0 0", transform: "none" },
    ],
    TIMING
  )
}

/** Isi yang diganti seluruhnya masuk dari kanan (1) atau kiri (-1). */
export function enterFrom(element: HTMLElement, side: 1 | -1) {
  if (isCalm()) return
  const frame = element.parentElement!
  // Yang masih di luar tepinya tidak memunculkan bilah gulir sebentar.
  const fits = frame.scrollWidth <= frame.clientWidth
  if (fits) frame.style.overflow = "hidden"
  const animation = element.animate(
    [{ opacity: 0, transform: `translateX(${side * 3}rem)` }, {}],
    TIMING
  )
  const release = () => {
    if (fits) frame.style.overflow = ""
  }
  animation.onfinish = release
  animation.oncancel = release
}

/** Seperti `settle`, untuk yang baru dilepas dari tarikan di dalam sebuah daerah. */
export function settleDrop(
  { activatorEvent, active }: Pick<DragEndEvent, "activatorEvent" | "active">,
  {
    axis,
    items,
    is,
  }: {
    /** Hanya ikut kursornya di sumbu ini. */
    axis?: "x" | "y"
    items?: string
    /** Bagian lain yang ikut terangkat. */
    is?: (element: HTMLElement) => boolean
  } = {}
) {
  const held = activatorEvent.target
  const box = active.rect.current.translated
  if (!(held instanceof Element) || !box) return
  settle(held.closest("[data-settle-area]"), {
    items,
    lifted: {
      is: (element) => element.contains(held) || (is?.(element) ?? false),
      x: axis === "y" ? undefined : box.left,
      y: axis === "x" ? undefined : box.top,
    },
  })
}
