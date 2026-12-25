import { lookup } from "node:dns"
import type { IncomingMessage } from "node:http"
import { get } from "node:https"
import { BlockList, isIP } from "node:net"

// Mengambil sesuatu dari alamat yang diberikan orang lain, jadi jaringan server
// ini sendiri tidak boleh tersentuh.

/** Alamat di dalam server atau jaringannya sendiri. */
const inside = new BlockList()
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  inside.addSubnet(address, prefix, "ipv4")
}
/** IPv6 umum semuanya di 2000::/3; sisanya untuk jaringan sendiri. */
const outside6 = new BlockList()
outside6.addSubnet("2000::", 3, "ipv6")
/** Di dalam 2000::/3, tetapi membungkus alamat IPv4. */
const wrapped = new BlockList()
wrapped.addSubnet("2002::", 16, "ipv6")
wrapped.addSubnet("2001::", 32, "ipv6")

export const isPublicAddress = (address: string) =>
  isIP(address) === 4
    ? !inside.check(address, "ipv4")
    : isIP(address) === 6 &&
      outside6.check(address, "ipv6") &&
      !wrapped.check(address, "ipv6")

/** Alamat berupa angka tidak lewat `lookup`, jadi ditolak di sini. */
export const isPublicUrl = (text: string) => {
  if (!URL.canParse(text)) return false
  const { protocol, username, password, hostname } = new URL(text)
  return (
    protocol === "https:" &&
    !username &&
    !password &&
    isIP(hostname.replace(/^\[|\]$/g, "")) === 0
  )
}

export class DownloadError extends Error {}
export type Download = {
  /** Alamat akhirnya, setelah dialihkan. */
  url: string
  headers: IncomingMessage["headers"]
  body: Buffer
}
type Options = {
  accept?: string
  /** Paling banyak sekian byte. */
  most: number
  timeout: number
  /** Berapa kali boleh dialihkan ke alamat lain. */
  redirects?: number
}

export function download(
  url: string,
  options: Options,
  request: typeof get = get
): Promise<Download> {
  const { accept = "*/*", most, timeout, redirects = 0 } = options
  const signal = AbortSignal.timeout(timeout)
  const visit = (address: string, left: number) =>
    new Promise<Download>((resolve, reject) => {
      if (!isPublicUrl(address)) {
        throw new DownloadError("Only public https addresses can be used.")
      }
      const asked = request(
        address,
        {
          headers: { Accept: accept, "User-Agent": "WekanzSpace" },
          signal,
          // Diperiksa pada alamat yang benar-benar dihubungi, bukan sebelumnya.
          lookup: (host, options, done) =>
            lookup(host, { ...options, all: true }, (error, addresses) => {
              if (error) return done(error, "", 0)
              const open = addresses.filter((a) => isPublicAddress(a.address))
              if (open.length === 0 || open.length < addresses.length) {
                return done(
                  new DownloadError("Only public https addresses can be used."),
                  "",
                  0
                )
              }
              if (options.all) return done(null, open as never)
              done(null, open[0].address, open[0].family)
            }),
        },
        (response) => {
          const { statusCode = 0, headers } = response
          const next = headers.location
          if (statusCode >= 300 && statusCode < 400 && next && left > 0) {
            response.resume()
            const target = URL.canParse(next, address)
              ? new URL(next, address).href
              : next
            visit(target, left - 1).then(resolve, reject)
            return
          }
          if (statusCode !== 200) {
            response.resume()
            reject(new DownloadError(`The address answered ${statusCode}.`))
            return
          }
          const parts: Buffer[] = []
          let size = 0
          response.on("data", (part: Buffer) => {
            size += part.length
            if (size <= most) return void parts.push(part)
            reject(new DownloadError("Too big."))
            response.destroy()
          })
          response.on("end", () =>
            resolve({ url: address, headers, body: Buffer.concat(parts) })
          )
          response.on("error", reject)
        }
      )
      asked.on("error", reject)
    })
  return visit(url, redirects)
}
