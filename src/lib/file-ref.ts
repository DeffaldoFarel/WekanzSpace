/**
 * Alamat file yang diunggah: `wekanz-file:<id record>/<nama file>`. Server
 * mengganti huruf tertentu di namanya, jadi kolom file menambahkan nama aslinya
 * sebagai bagian ketiga.
 */
export const FILE_SCHEME = "wekanz-file:"

export const isFileUrl = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith(FILE_SCHEME)

export const withName = (url: string, name: string) =>
  `${url}/${encodeURIComponent(name)}`

/** Nama file saat diunggah, sejauh diketahui dari alamatnya. */
export const fileName = (url: string) =>
  decodeURIComponent(url.slice(url.lastIndexOf("/") + 1))

/** Gambar yang bisa ditampilkan langsung oleh browser. */
export const isImage = (url: string) =>
  /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(fileName(url))
