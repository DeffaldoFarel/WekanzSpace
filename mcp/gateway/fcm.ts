import { createSign } from "node:crypto"
import { readFileSync } from "node:fs"

// Mengirim pemberitahuan ke aplikasi Android lewat Firebase Cloud Messaging.

const SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
/** Ponsel yang mati lebih lama dari ini tidak lagi menerimanya. */
const LIFETIME = `${2 * 24 * 3600}s`

type KeyFile = {
  project_id: string
  client_email: string
  private_key: string
  token_uri: string
}

const encoded = (part: object) =>
  Buffer.from(JSON.stringify(part)).toString("base64url")

export class Fcm {
  private readonly key: KeyFile | undefined
  private readonly address: string
  private token?: { value: string; until: number }

  /** Tanpa berkas kunci, servernya tetap berjalan tanpa pemberitahuan. */
  constructor(keyFile: string, address: string) {
    this.address = address
    try {
      this.key = JSON.parse(readFileSync(keyFile, "utf8")) as KeyFile
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    }
  }

  get available() {
    return this.key !== undefined
  }

  private async access(key: KeyFile): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value
    const now = Math.floor(Date.now() / 1000)
    const body = `${encoded({ alg: "RS256", typ: "JWT" })}.${encoded({
      iss: key.client_email,
      scope: SCOPE,
      aud: key.token_uri,
      iat: now,
      exp: now + 3600,
    })}`
    const signature = createSign("RSA-SHA256")
      .update(body)
      .sign(key.private_key, "base64url")
    const response = await fetch(key.token_uri, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${body}.${signature}`,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error(`Google: ${response.status}`)
    const { access_token: value, expires_in: seconds } =
      (await response.json()) as { access_token: string; expires_in: number }
    this.token = { value, until: Date.now() + (seconds - 300) * 1000 }
    return value
  }

  /**
   * `gone`: aplikasinya sudah dihapus dari ponsel itu. `refused`: tidak ada
   * gunanya diulang. Kegagalan yang sementara dilempar.
   */
  async send(
    device: string,
    data: Record<string, string>
  ): Promise<"sent" | "gone" | "refused"> {
    if (!this.key) return "refused"
    const response = await fetch(
      `${this.address}/v1/projects/${this.key.project_id}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await this.access(this.key)}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            fid: device,
            data,
            android: { priority: "HIGH", ttl: LIFETIME },
          },
        }),
        signal: AbortSignal.timeout(15_000),
      }
    )
    if (response.ok) return "sent"
    const reason = await response.text().catch(() => "")
    if (response.status === 404) return "gone"
    if (response.status === 401) this.token = undefined
    if (response.status === 400 || response.status === 403) {
      console.error(`FCM: ${response.status} ${reason.slice(0, 500)}`)
      return "refused"
    }
    throw new Error(`FCM: ${response.status} ${reason.slice(0, 200)}`)
  }
}
