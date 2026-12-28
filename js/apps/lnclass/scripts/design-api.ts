import type { ServerResponse } from "node:http"
import { json as readJson } from "node:stream/consumers"
import type { Plugin } from "vite"

const send = (response: ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, { "Content-Type": "application/json" })
  response.end(JSON.stringify(body))
}

/** Les réponses de démonstration du guide de style (`DesignController`), pour `pnpm dev` seulement. */
export function designReply(path: string, input: Readonly<Record<string, unknown>>): { status: number; body: unknown } {
  const [, subject, kind] = path.split("/")
  if (subject === "frame") return { status: 200, body: input }
  if (subject === "toasts") {
    const message = `Notification envoyée par le serveur à ${new Date().toISOString().slice(11, 19)}.`
    if (kind === "redirect") return { status: 200, body: { redirect: "/design", flash: { kind: "success", message } } }
    return { status: 200, body: { flash: { kind: kind ?? "success", message } } }
  }
  const name = typeof input["name"] === "string" ? input["name"].trim() : ""
  return name
    ? { status: 200, body: { flash: { kind: "success", message: `« ${name} » a été créé.` } } }
    : { status: 422, body: { errors: { name: ["Le nom complet est obligatoire"] } } }
}

export const designApi = (): Plugin => ({
  name: "design-api",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/api/design", (request, response, next) => {
      const input = request.method === "GET" ? Promise.resolve({}) : readJson(request)
      input
        .then((body) => {
          const reply = designReply(request.url?.split("?")[0] ?? "/", body as Record<string, unknown>)
          send(response, reply.status, reply.body)
        })
        .catch(next)
    })
  },
})
