import { createHash, createHmac } from "node:crypto"
import type { BucketConfig } from "#server/config.ts"
import { type ByteRange, FileNotFoundError, type ObjectHeaders, type StorageService } from "./storage-service.ts"

const TIMEOUT_MS = 60_000
const ATTEMPTS = 3

const sha256 = (data: string | Uint8Array): string => createHash("sha256").update(data).digest("hex")
const hmac = (key: string | Buffer, text: string): Buffer => createHmac("sha256", key).update(text).digest()
/** RFC 3986 : encodeURIComponent laisse passer !'()* que la signature attend échappés. */
const escaped = (text: string): string =>
  encodeURIComponent(text).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)

type SignInput = {
  readonly method: string
  readonly url: URL
  readonly headers: Readonly<Record<string, string>>
  readonly bodyHash: string
  readonly at: Date
  readonly region: string
  readonly accessKeyId: string
  readonly secretAccessKey: string
}

/** AWS Signature V4, sans paramètre d'adresse : ce que demandent Tigris, R2, MinIO et S3. Rend les en-têtes à envoyer. */
export function signV4({ method, url, headers, bodyHash, at, region, accessKeyId, secretAccessKey }: SignInput): Record<string, string> {
  const stamp = at.toISOString().replace(/[-:]|\.\d{3}/g, "")
  const day = stamp.slice(0, 8)
  const signed: Record<string, string> = { ...headers, host: url.host, "x-amz-content-sha256": bodyHash, "x-amz-date": stamp }
  const names = Object.keys(signed).sort()
  const canonicalHeaders = names.map((name) => `${name}:${signed[name]?.trim().replace(/ +/g, " ")}\n`).join("")
  const canonical = [method, url.pathname, "", canonicalHeaders, names.join(";"), bodyHash].join("\n")
  const scope = `${day}/${region}/s3/aws4_request`
  const key = [day, region, "s3", "aws4_request"].reduce<string | Buffer>((parent, part) => hmac(parent, part), `AWS4${secretAccessKey}`)
  const signature = hmac(key as Buffer, ["AWS4-HMAC-SHA256", stamp, scope, sha256(canonical)].join("\n")).toString("hex")
  const { host: _host, ...sent } = signed // fetch écrit Host lui-même
  return {
    ...sent,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`,
  }
}

/** service: S3 de config/storage.yml, sans SDK : quatre requêtes suffisent. */
export class S3Service implements StorageService {
  readonly #bucket: BucketConfig
  readonly #fetch: typeof fetch

  constructor(bucket: BucketConfig, { fetch: send = fetch }: { fetch?: typeof fetch } = {}) {
    this.#bucket = bucket
    this.#fetch = send
  }

  async upload(key: string, data: Uint8Array, { checksum, contentType, contentDisposition }: ObjectHeaders): Promise<void> {
    await this.#request("PUT", key, {
      body: data,
      headers: {
        "content-md5": checksum,
        ...(contentType && { "content-type": contentType }),
        ...(contentDisposition && { "content-disposition": contentDisposition }),
      },
    })
  }

  async stream(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array>> {
    const response = await this.#request("GET", key, range ? { headers: { range: `bytes=${range.first}-${range.last}` } } : {})
    if (!response) throw new FileNotFoundError(key)
    return response.body ?? new Blob([]).stream()
  }

  async exists(key: string): Promise<boolean> {
    return (await this.#request("HEAD", key)) !== null
  }

  async delete(key: string): Promise<void> {
    await this.#request("DELETE", key)
  }

  #url(key: string): URL {
    const { endpoint, bucket, forcePathStyle } = this.#bucket
    const url = new URL(endpoint)
    if (!forcePathStyle) url.host = `${bucket}.${url.host}`
    url.pathname = [...(forcePathStyle ? [bucket] : []), ...key.split("/")].map((part) => `/${escaped(part)}`).join("")
    return url
  }

  /** null : 404. Chaque requête peut être rejouée sans risque : une coupure ou un 5xx est retenté, comme le fait le SDK. */
  async #request(
    method: string,
    key: string,
    { body, headers = {} }: { body?: Uint8Array; headers?: Record<string, string> } = {},
  ): Promise<Response | null> {
    const url = this.#url(key)
    const { region, accessKeyId, secretAccessKey } = this.#bucket
    const bodyHash = sha256(body ?? "")
    for (let attempt = 1; ; attempt++) {
      const signed = signV4({ method, url, headers, bodyHash, at: new Date(), region, accessKeyId, secretAccessKey })
      const init: RequestInit = { method, headers: signed, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error" }
      if (body) init.body = body as Uint8Array<ArrayBuffer>
      const outcome = await this.#fetch(url, init).catch((error: unknown) => new Error("stockage injoignable", { cause: error }))
      if (outcome instanceof Response) {
        if (outcome.ok) return outcome
        await outcome.body?.cancel()
        if (outcome.status === 404 && method !== "PUT") return null
        if (outcome.status < 500) throw new Error(`stockage : ${method} refusé (${outcome.status})`)
      }
      if (attempt === ATTEMPTS) throw outcome instanceof Error ? outcome : new Error(`stockage : ${method} en échec (${outcome.status})`)
      await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt))
    }
  }
}
