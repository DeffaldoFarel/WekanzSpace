import { readFile as readFromDisk, realpath, stat } from "node:fs/promises"
import { basename, isAbsolute } from "node:path"
import { ClientResponseError } from "@wekanz/baseforge"
import { bf, errorMessage } from "../src/lib/baseforge"
import { visitNodes } from "../src/lib/blocks"
import { cachedValues, loadTables, setValues } from "../src/lib/databases"
import { downloadFile, uploadFile, type Blocks } from "../src/lib/documents"
import {
  FILE_SCHEME,
  fileName,
  isFileUrl,
  isImage,
  withName,
} from "../src/lib/file-ref"
import { isInTrash, type Page } from "../src/lib/page-tree"
import { cachedPages, updatePage } from "../src/lib/pages"
import type { Answer, Change, Image } from "./changes"
import { download, DownloadError, isPublicUrl } from "./download"
import { lines, partOf, titleOf } from "./read"
import { shrinker, smallPng } from "./shrink"
import { whyFixed } from "./values"
import { ToolError, Workspace } from "./workspace"
import { appendBlock, refuseLocked } from "./write-pages"

// Gambar dan file lain di halaman dan di kolom file.

/** Batas yang sama dengan aplikasinya. */
const MAX_SIZE = 20 * 1024 * 1024
/** Seperti di aplikasinya, lihat src/lib/icon-image.ts. */
const ICON_SIZE = 192
const MAX_ICON = 300_000
const TOO_BIG = "Files can be at most 20 MB."

const extensionOf = (name: string) =>
  name.match(/\.([a-z\d]{1,8})$/i)?.[1].toLowerCase() ?? ""
const sizeOf = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`

type Source = { name: string; bytes: Buffer }

// ── Membaca ──────────────────────────────────────────────────────────────────

/** Dari isinya, karena namanya bisa keliru. Hanya yang bisa dilihat Claude. */
export function imageType(bytes: Buffer): string | undefined {
  const starts = bytes.toString("latin1", 0, 12)
  if (starts.startsWith("\x89PNG")) return "image/png"
  if (starts.startsWith("\xff\xd8\xff")) return "image/jpeg"
  if (/^GIF8[79]a/.test(starts)) return "image/gif"
  if (/^RIFF....WEBP$/s.test(starts)) return "image/webp"
}

const bytesOf = async (blob: Blob) => Buffer.from(await blob.arrayBuffer())

const SMALLER = [1568, 1200, 900, 700, 500, 350, 200]

/** Isi salinan yang lebih kecil; undefined bila tidak bisa dibuat. */
type Shrink = (size: number) => Promise<Buffer | undefined>

const shrinkStored =
  (file: string): Shrink =>
  async (size) => {
    try {
      return await bytesOf(await downloadFile(file, `${size}x${size}f`))
    } catch (error) {
      if (error instanceof ClientResponseError && error.status === 400) return
      throw error
    }
  }

/** Gambarnya apa adanya, atau dikecilkan sampai muat di jawaban. */
async function fitImage(
  { name, bytes }: Source,
  shrink: Shrink | undefined,
  most: number
): Promise<Image> {
  const fits = (bytes: Buffer): Image | undefined => {
    const mimeType = imageType(bytes)
    const data = bytes.toString("base64")
    return mimeType && data.length <= most ? { data, mimeType } : undefined
  }
  const image = fits(bytes)
  if (image) return image
  for (const size of shrink ? SMALLER : []) {
    const smaller = await shrink!(size)
    if (!smaller) break
    const image = fits(smaller)
    if (image) return image
  }
  throw new ToolError(
    `“${name}” can’t be shown here. JPEG, PNG, GIF, and WebP images can.`
  )
}

/** Baris yang sangat panjang dipotong, supaya bisa dibaca per bagian. */
const wrapped = (text: string) =>
  text
    .replaceAll("\r\n", "\n")
    .split("\n")
    .flatMap((line) => line.match(/.{1,2000}/gsu) ?? [""])

async function readPdf(name: string, bytes: Buffer): Promise<string[]> {
  // Pembacanya besar, jadi dimuat saat dibutuhkan saja.
  const { extractText } = await import("unpdf")
  let pages: string[]
  try {
    pages = (await extractText(new Uint8Array(bytes))).text
  } catch (error) {
    throw new ToolError(`“${name}” can’t be read: ${errorMessage(error)}`)
  }
  if (pages.every((text) => text.trim() === "")) {
    throw new ToolError(
      `“${name}” has ${pages.length} pages but no text in it. It’s probably a scan, which can’t be read here.`
    )
  }
  return pages.flatMap((text, i) => [
    `--- Page ${i + 1} of ${pages.length} ---`,
    ...wrapped(text),
  ])
}

function readText(bytes: Buffer): string[] | undefined {
  if (bytes.includes(0)) return
  try {
    return wrapped(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch {
    return
  }
}

async function openStored(file: string): Promise<Source> {
  const name = fileName(file)
  try {
    return { name, bytes: await bytesOf(await downloadFile(file)) }
  } catch (error) {
    if (error instanceof ClientResponseError && error.status === 404) {
      throw new ToolError(`The file “${name}” doesn’t exist anymore.`)
    }
    throw error
  }
}

const MEDIA = new Set(["image", "file"])

/** Alamat gambar atau file dari internet yang tampil di sebuah halaman. */
async function shownOnPage(wanted: string): Promise<string | undefined> {
  const { href } = new URL(wanted)
  // Pencariannya mengartikan beberapa tanda secara khusus.
  const part = wanted
    .split(/["\\%_&]/)
    .reduce((a, b) => (b.length > a.length ? b : a))
  const space = await Workspace.open()
  const records = await bf.collection("page_contents").getFullList(50, {
    filter: `content ~ "${part}"`,
    sort: "created",
  })
  let found: string | undefined
  for (const { id, content } of records) {
    if (isInTrash(space.pages, id)) continue
    visitNodes((content ?? []) as Blocks, ({ type, props }) => {
      const url = (props as { url?: unknown } | undefined)?.url
      if (!MEDIA.has(String(type)) || typeof url !== "string") return
      if (URL.canParse(url) && new URL(url).href === href) found = url
    })
  }
  return found
}

export async function readFile(
  { file: reference, offset = 1 }: { file: string; offset?: number },
  mostImage: number
): Promise<Answer> {
  const file = reference.trim()
  let source: Source
  let shrink: Shrink | undefined
  if (isFileUrl(file) && file.slice(FILE_SCHEME.length).includes("/")) {
    source = await openStored(file)
    shrink = shrinkStored(file)
  } else {
    // Gambar yang ditempel dari internet hanya tersimpan alamatnya. Alamat lain
    // tidak dibuka, supaya alat ini tidak bisa dipakai menghubungi siapa saja.
    const url = isPublicUrl(file) ? await shownOnPage(file) : undefined
    if (!url) {
      throw new ToolError(
        `“${file}” is not a file in WekanzSpace, nor an image or file from the web that one of its pages shows. Give the whole address as read_page shows it.`
      )
    }
    source = await fromUrl(url)
    const type = imageType(source.bytes)
    if (type && source.bytes.length * (4 / 3) > mostImage) {
      shrink = await shrinker(source.bytes, type)
      if (!shrink) {
        throw new ToolError(
          `“${source.name}” is too large to show from the web. Save it in WekanzSpace with add_file, then read that file.`
        )
      }
    }
  }
  const { name, bytes } = source
  const head = `${name}, ${sizeOf(bytes.length)}`
  if (imageType(bytes) || isImage(name)) {
    const image = await fitImage(source, shrink, mostImage)
    const whole = image.data.length === bytes.toString("base64").length
    return { text: whole ? head : `${head}, shown smaller`, image }
  }
  const body = bytes.toString("latin1", 0, 5).startsWith("%PDF-")
    ? await readPdf(name, bytes)
    : readText(bytes)
  if (!body) {
    throw new ToolError(
      `${head}: this kind of file can’t be read here. Images, PDFs, and text files can.`
    )
  }
  return { text: lines(head, "", partOf(body, offset).lines) }
}

// ── Menambah ─────────────────────────────────────────────────────────────────

/** Nama untuk alamat yang tidak menyebutkan jenisnya. */
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "text/csv": "csv",
  "text/plain": "txt",
}

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** Nama yang aman, dengan akhiran dari sumbernya bila belum ada. */
export function cleanName(wanted: string, source = "") {
  const name = wanted
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, "-")
    .replace(/^[\s.-]+|[\s.]+$/g, "")
  const extension = extensionOf(name) || extensionOf(source)
  const base = extensionOf(name) ? name.slice(0, -extension.length - 1) : name
  const kept = [...base].slice(0, 100).join("") || "file"
  return extension ? `${kept}.${extension}` : kept
}

async function fromUrl(url: string): Promise<Source> {
  try {
    const got = await download(url.trim(), {
      most: MAX_SIZE,
      timeout: 60_000,
      redirects: 5,
    })
    const type = got.headers["content-type"]?.split(";")[0].trim() ?? ""
    if (type === "text/html") {
      throw new ToolError(
        "That address opens a web page, not a file. Use the address of the file itself."
      )
    }
    const given = got.headers["content-disposition"]?.match(
      /filename\*=UTF-8''([^;]+)|filename="?([^";]+)/i
    )
    const last = new URL(got.url).pathname.split("/").at(-1)!
    const name = cleanName(decoded(given?.[1] ?? given?.[2] ?? last))
    const extension = EXTENSIONS[imageType(got.body) ?? type]
    return {
      name: extensionOf(name) || !extension ? name : `${name}.${extension}`,
      bytes: got.body,
    }
  } catch (error) {
    if (error instanceof ToolError) throw error
    const reason =
      error instanceof DownloadError
        ? error.message === "Too big."
          ? TOO_BIG
          : error.message
        : "The address can’t be reached."
    throw new ToolError(`The file couldn’t be downloaded. ${reason}`)
  }
}

/**
 * Agennya mungkin tidak boleh membaca semua yang ada di komputer ini. Yang bisa
 * diunggah hanya dokumen dan media, bukan kunci atau pengaturan.
 */
const FROM_DISK = new Set(
  "jpg jpeg png gif webp avif bmp pdf txt md csv tsv doc docx xls xlsx ppt pptx odt ods zip mp3 wav m4a mp4 webm mov".split(
    " "
  )
)

export async function fromDisk(path: string): Promise<Source> {
  // Alamat jaringan akan membuat Windows mengirim login ke komputer lain.
  if (!isAbsolute(path) || /^[\\/]{2}/.test(path)) {
    throw new ToolError("Give the full path of a file on this computer.")
  }
  let real: string
  let size: number
  try {
    real = await realpath(path)
    const about = await stat(real)
    if (!about.isFile()) throw new Error()
    size = about.size
  } catch {
    throw new ToolError(`There’s no file at “${path}”.`)
  }
  const hidden = real.split(/[\\/]/).some((part) => part.startsWith("."))
  if (hidden || !FROM_DISK.has(extensionOf(real))) {
    throw new ToolError(
      "Only documents, images, audio, and video can be added from this computer, and nothing from hidden folders. The user can upload other files in the app."
    )
  }
  if (size > MAX_SIZE) throw new ToolError(TOO_BIG)
  return { name: basename(real), bytes: await readFromDisk(real) }
}

const blockType = (name: string) =>
  isImage(name)
    ? "image"
    : /\.(mp4|webm)$/i.test(name)
      ? "video"
      : /\.(mp3|wav)$/i.test(name)
        ? "audio"
        : "file"

export async function addFile(
  {
    page: reference,
    column: wanted,
    name,
    url,
    text,
    path,
    use,
  }: {
    page: string
    column?: string
    name?: string
    url?: string
    text?: string
    path?: string
    use?: "cover" | "icon"
  },
  change: Change
): Promise<string> {
  const space = await Workspace.open()
  const page = space.page(reference)
  if (space.isTable(page.id)) {
    throw new ToolError(
      `“${titleOf(page)}” is a table. Give one of its rows, with column for a file column.`
    )
  }
  refuseLocked(space, page, wanted !== undefined)
  const table = space.isTable(page.parent) ? page.parent! : undefined
  if (wanted !== undefined && !table) {
    throw new ToolError(
      `“${titleOf(page)}” is not a row, so it has no columns.`
    )
  }
  const column = wanted === undefined ? undefined : space.column(table!, wanted)
  if (column && (column.type !== "file" || column.error)) {
    throw new ToolError(
      column.error
        ? `[${column.name}] ${whyFixed(column)}`
        : `[${column.name}] is not a file column.`
    )
  }

  if (use && column) {
    throw new ToolError("Give either column or use, not both.")
  }
  if ([url, text, path].filter((given) => given !== undefined).length !== 1) {
    throw new ToolError(
      `Give one source: url${path === undefined ? "" : ", path"} or text.`
    )
  }
  let source: Source
  if (text !== undefined) {
    if (!name || !extensionOf(name)) {
      throw new ToolError("Give a name with its kind, such as notes.csv.")
    }
    source = { name, bytes: Buffer.from(text, "utf8") }
  } else {
    source = url !== undefined ? await fromUrl(url) : await fromDisk(path!)
  }
  const { bytes } = source
  if (bytes.length === 0) throw new ToolError("The file is empty.")
  if (bytes.length > MAX_SIZE) throw new ToolError(TOO_BIG)

  if (use) return addLook(page, use, source, change)

  const full = cleanName(name ?? source.name, source.name)
  const uploaded = await uploadFile(
    page.id,
    new File([new Uint8Array(bytes)], full)
  )
  const about = `“${full}” (${sizeOf(bytes.length)})`
  try {
    if (!column) {
      const type = blockType(full)
      const block = { type, props: { url: uploaded, name: full, caption: "" } }
      const markdown = await appendBlock(space, page, block as never, change)
      return lines(
        `Added ${about} at the end of “${titleOf(page)}” (${page.id}):`,
        markdown,
        "To place it elsewhere, move that line with edit_page."
      )
    }
    const file = withName(uploaded, full)
    const filesNow = () => {
      const value = cachedValues(table!, page.id)?.[column.id]
      return Array.isArray(value) ? value : []
    }
    await loadTables([table!])
    setValues(table!, page.id, { [column.id]: [...filesNow(), file] })
    change.undoWith(async () => {
      await loadTables([table!])
      const left = filesNow().filter((other) => other !== file)
      setValues(table!, page.id, { [column.id]: left.length > 0 ? left : null })
    })
    return `Added ${about} to [${column.name}] of “${titleOf(page)}” (${page.id}): ${file}`
  } catch (error) {
    await discard(uploaded)
    throw error
  }
}

/** Buang file yang belum tampil di mana pun. */
const discard = (url: string) =>
  bf
    .collection("page_files")
    .delete(url.slice(FILE_SCHEME.length).split("/")[0])
    .catch(() => {})

/** Gambar sebagai sampul atau ikon halaman. */
async function addLook(
  page: Page,
  use: "cover" | "icon",
  { name, bytes }: Source,
  change: Change
): Promise<string> {
  const type = imageType(bytes)
  if (!type) {
    throw new ToolError(`The ${use} needs a PNG, JPEG, GIF, or WebP image.`)
  }
  const image = use === "icon" ? await iconOf(bytes, type) : { bytes, type }
  const base = name.replace(/\.[^.]*$/, "") || use
  const file = `${base}.${image.type.slice("image/".length).replace("jpeg", "jpg")}`
  const url = await uploadFile(
    page.id,
    new File([new Uint8Array(image.bytes)], cleanName(file, file), {
      type: image.type,
    })
  )
  const before = page[use] ?? null
  if (!(await updatePage(page.id, { [use]: url }))) {
    await discard(url)
    return ""
  }
  change.undoWith(() => {
    // Yang sudah diganti lagi setelahnya dibiarkan.
    const now = cachedPages().find(({ id }) => id === page.id)
    if (now?.[use] === url) return updatePage(page.id, { [use]: before })
  })
  return `“${titleOf(page)}” (${page.id}) now has “${file}” as its ${use}.`
}

/** Ikon ikut termuat di daftar halaman, jadi tidak boleh besar. */
async function iconOf(bytes: Buffer, type: string) {
  const small = await smallPng(bytes, type, ICON_SIZE)
  if (small) return { bytes: small, type: "image/png" }
  if (bytes.length <= MAX_ICON) return { bytes, type }
  throw new ToolError(
    "This image can’t be made smaller here. Use a PNG or JPEG, or an image under 300 KB."
  )
}
