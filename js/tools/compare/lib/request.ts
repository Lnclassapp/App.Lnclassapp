import { Agent, request } from "node:http"

export type Reply = { status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }
export type Sent = { method: string; port: number; path: string; headers?: Record<string, string>; body?: string | Buffer }

const agent = new Agent({ keepAlive: true, maxSockets: 4 })

/** Une adresse telle qu'un navigateur l'envoie : accents et signes interdits se codent, le reste part tel quel, même un « %ff » invalide. */
export const encoded = (path: string): string => path.replace(/[^\x21-\x7e]+|["<>\\^`{|}]+/gu, encodeURIComponent)

/** node:http et non fetch : l'en-tête Host est le nôtre, et une redirection n'est jamais suivie. */
export const send = ({ method, port, path, headers, body }: Sent): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const outgoing = request(
      {
        agent,
        method,
        port,
        path: encoded(path),
        host: "127.0.0.1",
        timeout: 60_000,
        headers: {
          host: "localhost",
          "x-forwarded-proto": "https",
          "x-forwarded-for": "203.0.113.7",
          ...headers,
          ...(body !== undefined && { "content-length": String(Buffer.byteLength(body)) }),
        },
      },
      (incoming) => {
        const chunks: Buffer[] = []
        incoming.on("data", (chunk: Buffer) => chunks.push(chunk))
        incoming.on("error", reject)
        incoming.on("end", () => resolve({ status: incoming.statusCode ?? 0, headers: incoming.headers, body: Buffer.concat(chunks) }))
      },
    )
    outgoing.on("timeout", () => outgoing.destroy(new Error(`${method} ${path} : pas de réponse en 60 s`)))
    outgoing.on("error", reject)
    outgoing.end(body)
  })

export const header = (reply: Reply, name: string): string => {
  const value = reply.headers[name]
  return Array.isArray(value) ? value.join("\n") : (value ?? "")
}

export const cookieHeader = (cookies: Readonly<Record<string, string>>): string =>
  Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ")
