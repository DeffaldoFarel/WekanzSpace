import { useEffect, useRef } from "react"

const GAP = 16
const FRAME = 1000 / 30

/**
 * Kisi titik yang membesar dan menerang mengikuti gelombang pelan. Hanya
 * hiasan: diam bila pengguna meminta gerak dikurangi.
 */
export function DotField({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext("2d")
    if (!canvas || !context) return
    const still = window.matchMedia("(prefers-reduced-motion: reduce)")
    let frame = 0
    let last = 0

    const draw = (time: number) => {
      // Ukurannya nol selama kolomnya disembunyikan di layar sempit.
      const { clientWidth: width, clientHeight: height } = canvas
      if (!width || !height) return
      const ratio = window.devicePixelRatio || 1
      if (
        canvas.width !== Math.round(width * ratio) ||
        canvas.height !== Math.round(height * ratio)
      ) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      // Mengikuti tema, juga bila diganti selagi halaman terbuka.
      context.fillStyle = getComputedStyle(canvas).color
      const t = time / 1000
      // Pusat riak ikut berpindah pelan supaya polanya tidak berulang di tempat.
      const cx = width * (0.5 + 0.35 * Math.sin(t * 0.17))
      const cy = height * (0.4 + 0.25 * Math.cos(t * 0.13))
      for (let y = GAP / 2; y < height; y += GAP) {
        for (let x = GAP / 2; x < width; x += GAP) {
          const wave =
            Math.sin(x * 0.011 + t * 0.6) +
            Math.sin(y * 0.014 - t * 0.45) +
            Math.sin((x + y) * 0.007 + t * 0.3) +
            Math.sin(Math.hypot(x - cx, y - cy) * 0.018 - t * 1.1)
          const lit = Math.max(0, Math.min(1, wave / 2.4))
          const size = 1.5 + lit * 3.5
          context.globalAlpha = 0.1 + lit * 0.55
          context.fillRect(x - size / 2, y - size / 2, size, size)
        }
      }
    }

    const tick = (time: number) => {
      frame = requestAnimationFrame(tick)
      if (time - last < FRAME) return
      last = time
      draw(time)
    }
    const start = () => {
      cancelAnimationFrame(frame)
      if (still.matches) draw(0)
      else frame = requestAnimationFrame(tick)
    }

    // Gambar diam perlu digambar ulang bila ukurannya berubah.
    const resized = new ResizeObserver(() => {
      if (still.matches) draw(0)
    })
    resized.observe(canvas)
    still.addEventListener("change", start)
    start()
    return () => {
      cancelAnimationFrame(frame)
      resized.disconnect()
      still.removeEventListener("change", start)
    }
  }, [])

  return <canvas ref={ref} aria-hidden="true" className={className} />
}
