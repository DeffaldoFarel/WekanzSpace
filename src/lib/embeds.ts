/** Sematan siap tampil: tingginya mengikuti `ratio`, atau tetap `height`. */
export type Embed = {
  name: string
  src: string
  ratio?: number
  height?: number
  /** Lebar terbesar, untuk kiriman media sosial yang memang sempit. */
  width?: number
}

const WIDE = 16 / 9
const PAGE = 480

/** Alamat web dari ketikan orang, atau dari kode sematan `<iframe src="…">`. */
export function linkOf(text: string): string | undefined {
  const input =
    text.match(/<iframe\b[^>]*\ssrc=["']([^"']+)["']/i)?.[1] ?? text.trim()
  if (!input || /\s/.test(input)) return undefined
  const hasScheme =
    /^[a-z][a-z\d+.-]*:/i.test(input) && !/^[^/]*:\d/.test(input)
  let url: URL
  try {
    url = new URL(hasScheme ? input : `https://${input.replace(/^\/\//, "")}`)
  } catch {
    return undefined
  }
  if (!/^https?:$/.test(url.protocol)) return undefined
  // "catatan" saja bukan alamat; "contoh.id" iya.
  return hasScheme || url.hostname.includes(".") ? url.href : undefined
}

export const hostOf = (url: string) =>
  new URL(url).hostname.replace(/^www\./, "")

/** "90", "90s", atau "1m30s" menjadi detik. */
function seconds(time: string | null) {
  const parts = time?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)
  if (!parts) return 0
  const [hours, minutes, rest] = parts.slice(1).map((part) => Number(part ?? 0))
  return hours * 3600 + minutes * 60 + rest
}

function youtube({ hostname, pathname, searchParams }: URL): Embed | undefined {
  const [first, second] = pathname.split("/").slice(1)
  const embed = "https://www.youtube-nocookie.com/embed/"
  const list = searchParams.get("list")
  if (first === "playlist" && list) {
    return {
      name: "YouTube",
      src: `${embed}videoseries?list=${encodeURIComponent(list)}`,
      ratio: WIDE,
    }
  }
  const id =
    hostname === "youtu.be"
      ? first
      : ["shorts", "live", "embed"].includes(first)
        ? second
        : searchParams.get("v")
  if (!id || !/^[\w-]+$/.test(id)) return undefined
  const start = seconds(searchParams.get("t") ?? searchParams.get("start"))
  return {
    name: "YouTube",
    src: `${embed}${id}${start ? `?start=${start}` : ""}`,
    ratio: WIDE,
  }
}

/** Alamat bisa berisi "%" yang bukan kode. */
function decode(text: string) {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

function googleMaps({ href, pathname, searchParams }: URL): Embed | undefined {
  const name = "Google Maps"
  if (pathname.startsWith("/maps/embed"))
    return { name, src: href, height: PAGE }
  if (!/^\/maps(\/|$)/.test(pathname)) return undefined
  const named = pathname.match(/^\/maps\/(?:place|search)\/([^/@]+)/)?.[1]
  const [, lat, lng, zoom] =
    pathname.match(/@(-?[\d.]+),(-?[\d.]+)(?:,([\d.]+)z)?/) ?? []
  const center = lat && `${lat},${lng}`
  const place =
    searchParams.get("q") ??
    searchParams.get("query") ??
    (named ? decode(named.replaceAll("+", " ")) : center)
  if (!place) return undefined
  const query = new URLSearchParams({ q: place, output: "embed" })
  if (center) query.set("ll", center)
  if (zoom) query.set("z", String(Math.round(Number(zoom))))
  return { name, src: `https://www.google.com/maps?${query}`, height: PAGE }
}

function googleDocs({ pathname }: URL): Embed | undefined {
  const [, kind, id] =
    pathname.match(
      /^\/(document|spreadsheets|presentation|forms)\/(?:u\/\d+\/)?d\/((?:e\/)?[\w-]+)/
    ) ?? []
  if (!id) return undefined
  const base = `https://docs.google.com/${kind}/d/${id}/`
  switch (kind) {
    case "document":
      return { name: "Google Dokumen", src: `${base}preview`, height: 600 }
    case "spreadsheets":
      return { name: "Google Spreadsheet", src: `${base}preview`, height: PAGE }
    case "presentation":
      return { name: "Google Slide", src: `${base}embed`, ratio: WIDE }
    default:
      return {
        name: "Google Formulir",
        src: `${base}viewform?embedded=true`,
        height: 640,
      }
  }
}

function spotify({ pathname }: URL): Embed | undefined {
  const [, kind, id] =
    pathname.match(
      /^\/(?:intl-[\w-]+\/)?(?:embed\/)?(track|album|playlist|artist|episode|show)\/(\w+)/
    ) ?? []
  if (!id) return undefined
  return {
    name: "Spotify",
    src: `https://open.spotify.com/embed/${kind}/${id}`,
    height: kind === "track" || kind === "episode" ? 80 : 352,
  }
}

function vimeo({ pathname, searchParams }: URL): Embed | undefined {
  const [, id, inPath] =
    pathname.match(/^\/(?:video\/)?(\d+)(?:\/(\w+))?\/?$/) ?? []
  // Video yang tidak terdaftar punya kunci di alamatnya.
  const key = inPath ?? searchParams.get("h")
  return id
    ? {
        name: "Vimeo",
        src: `https://player.vimeo.com/video/${id}${key ? `?h=${encodeURIComponent(key)}` : ""}`,
        ratio: WIDE,
      }
    : undefined
}

/** Layanan yang alamat sematannya cukup disusun dari satu ID. */
const byId = (pattern: RegExp, build: (id: string, kind: string) => Embed) => {
  return ({ pathname }: URL): Embed | undefined => {
    const { id, kind = "" } = pathname.match(pattern)?.groups ?? {}
    return id ? build(id, kind) : undefined
  }
}

const providers: [RegExp, (url: URL) => Embed | undefined][] = [
  [/^((www|m|music)\.)?youtube(-nocookie)?\.com$|^youtu\.be$/, youtube],
  [/^((www|maps)\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$/, googleMaps],
  [/^docs\.google\.com$/, googleDocs],
  [
    /^drive\.google\.com$/,
    byId(/^\/file\/d\/(?<id>[\w-]+)/, (id) => ({
      name: "Google Drive",
      src: `https://drive.google.com/file/d/${id}/preview`,
      height: PAGE,
    })),
  ],
  [/^open\.spotify\.com$/, spotify],
  [/^((www|player)\.)?vimeo\.com$/, vimeo],
  [
    /^(www\.)?loom\.com$/,
    byId(/^\/(?:share|embed)\/(?<id>\w+)/, (id) => ({
      name: "Loom",
      src: `https://www.loom.com/embed/${id}`,
      ratio: WIDE,
    })),
  ],
  [
    /^(www\.|embed\.)?figma\.com$/,
    byId(
      /^\/(?<kind>design|file|proto|board|slides)\/(?<id>\w+)/,
      (id, kind) => ({
        name: "Figma",
        src: `https://embed.figma.com/${kind === "file" ? "design" : kind}/${id}?embed-host=share`,
        height: PAGE,
      })
    ),
  ],
  [
    /^codepen\.io$/,
    byId(/^\/(?<kind>[\w-]+)\/(?:pen|embed)\/(?<id>\w+)/, (id, user) => ({
      name: "CodePen",
      src: `https://codepen.io/${user}/embed/${id}?default-tab=result`,
      height: 400,
    })),
  ],
  [
    /^((www|mobile)\.)?(twitter|x)\.com$/,
    byId(/^\/\w+\/status\/(?<id>\d+)/, (id) => ({
      name: "X",
      src: `https://platform.twitter.com/embed/Tweet.html?id=${id}`,
      height: 400,
      width: 550,
    })),
  ],
  [
    /^(www\.)?instagram\.com$/,
    byId(/^\/(?:[\w.]+\/)?(?<kind>p|reel|tv)\/(?<id>[\w-]+)/, (id, kind) => ({
      name: "Instagram",
      src: `https://www.instagram.com/${kind}/${id}/embed`,
      height: 640,
      width: 550,
    })),
  ],
  [
    /^(www\.)?tiktok\.com$/,
    byId(/\/video\/(?<id>\d+)/, (id) => ({
      name: "TikTok",
      src: `https://www.tiktok.com/player/v1/${id}`,
      height: 640,
      width: 360,
    })),
  ],
  [
    /^soundcloud\.com$/,
    (url) =>
      /^\/[\w-]+\/[\w-]+/.test(url.pathname)
        ? {
            name: "SoundCloud",
            src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url.origin + url.pathname)}`,
            height: 166,
          }
        : undefined,
  ],
]

/** Sematan dari layanan yang dikenal. */
export function knownEmbed(link: string): Embed | undefined {
  const url = new URL(link)
  for (const [host, build] of providers) {
    if (host.test(url.hostname)) return build(url)
  }
  return undefined
}

/**
 * Yang ditampilkan untuk sebuah alamat. Situs lain disematkan apa adanya,
 * kecuali aplikasi ini sendiri: isinya akan bisa mengendalikan halaman ini.
 */
export function embedOf(link: string, ownOrigin: string): Embed | undefined {
  const href = linkOf(link)
  if (!href) return undefined
  const url = new URL(href)
  if (url.origin === ownOrigin) return undefined
  const known = knownEmbed(url.href)
  if (known) return known
  return url.protocol === "https:"
    ? { name: hostOf(url.href), src: url.href, height: PAGE }
    : undefined
}
