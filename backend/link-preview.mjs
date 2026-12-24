// Fungsi BaseForge yang membaca judul, keterangan, dan gambar sebuah tautan.
// Browser tidak boleh membaca situs lain, jadi server yang mengambilkannya.
// BaseForge sudah menolak alamat internal dan membatasi ukuran serta waktunya.
//
// Kedua fungsi di bawah dikirim sebagai teks, jadi tidak boleh memakai apa pun
// dari luar dirinya.

/** Keterangan dari kepala sebuah halaman. Alamatnya belum tentu lengkap. */
export function readPreview(html) {
  const names = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }
  const decode = (text) =>
    text.replace(
      /&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi,
      (all, hex, dec, name) => {
        if (name) return names[name.toLowerCase()] ?? all
        const code = hex ? parseInt(hex, 16) : Number(dec)
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
      }
    )
  const clean = (text, max) =>
    decode(text ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)

  const meta = {}
  const icons = []
  const tags = /<(meta|link)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi
  for (const [, tag, body] of html.matchAll(tags)) {
    const attributes = {}
    for (const [, name, , double, single, bare] of body.matchAll(
      /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g
    )) {
      attributes[name.toLowerCase()] ??= double ?? single ?? bare
    }
    if (tag.toLowerCase() === "meta") {
      const name = (attributes.property ?? attributes.name ?? "").toLowerCase()
      if (attributes.content?.trim()) meta[name] ??= attributes.content
    } else if (/(^|\s)icon(\s|$)/i.test(attributes.rel ?? "")) {
      if (attributes.href) icons.push(attributes.href)
    }
  }
  const title = html.match(/<title\b[^>]*>([^<]*)<\/title/i)?.[1]
  return {
    title: clean(meta["og:title"] ?? meta["twitter:title"] ?? title, 300),
    description: clean(
      meta["og:description"] ?? meta["twitter:description"] ?? meta.description,
      500
    ),
    image: clean(meta["og:image"] ?? meta["twitter:image"], 2000),
    icon: clean(
      icons.find((href) => !href.startsWith("data:")),
      2000
    ),
  }
}

/** Hasilnya null bila situsnya tidak bisa dibaca, apa pun sebabnya. */
export async function linkPreview(req, $http, read) {
  if (!req.auth) throw new Error("Perlu masuk lebih dulu.")
  const url = String(req.body.url ?? "")
  if (!/^https?:\/\//i.test(url) || url.length > 2000) {
    throw new Error("Alamatnya tidak dikenali.")
  }
  let response
  try {
    response = await $http.send({
      url,
      timeout: 8000,
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; LinkPreview/1.0)",
        accept: "text/html,application/xhtml+xml,*/*;q=0.5",
        "accept-language": "id,en;q=0.8",
      },
    })
  } catch {
    return null
  }
  if (response.status >= 400) return null
  const { headers, body } = response
  const ancestors = (headers["content-security-policy"] ?? "").match(
    /frame-ancestors([^;,]*)/i
  )?.[1]
  // Bila keduanya ada, browser hanya memakai frame-ancestors.
  const frame =
    ancestors === undefined
      ? !headers["x-frame-options"]
      : /(^|\s)(\*|https:)(\s|$)/i.test(ancestors)
  const isPage = /html/i.test(headers["content-type"] ?? "")
  return { ...read(isPage ? body : ""), frame }
}

export const linkPreviewFunction = {
  name: "link_preview",
  code: `return await (${linkPreview})(req, $http, ${readPreview})`,
  httpAllow: ["*"],
  timeoutMs: 10_000,
}
