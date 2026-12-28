import { SendError } from "@lnclass/trial-queue"
import { describe, expect, it, vi } from "vitest"
import { ApiFailure, createApi } from "../../src/lib/api.ts"

function api(reply: () => Response | Promise<Response>) {
  const onReach = vi.fn()
  const onExpired = vi.fn()
  const send = vi.fn<typeof fetch>(async () => reply())
  return { client: createApi({ fetch: send, onReach, onExpired }), onReach, onExpired, send }
}
const failure = async (work: Promise<unknown>) => {
  const error = await work.then(
    () => null,
    (reason: unknown) => reason,
  )
  if (error instanceof ApiFailure) return `${error.kind} ${error.status}`
  return error instanceof SendError ? `envoi : ${error.message}` : error
}

describe("les requêtes de l'app", () => {
  it("à la même adresse, avec le cookie, sans cache ; la page ne voit aucun jeton", async () => {
    const { client, send } = api(() => Response.json({ copies: [] }))
    await client.copies()
    const [url, init] = send.mock.calls[0] ?? []
    expect(url).toBe("/api/v1/copies")
    expect(init).toMatchObject({ credentials: "same-origin", cache: "no-store" })
    expect(init?.headers).toBeUndefined()
  })

  it("401 : la session a expiré ; à la connexion : seulement un mauvais code", async () => {
    const { client, onExpired } = api(() => Response.json({ error: "x" }, { status: 401 }))
    expect(await failure(client.signIn("0700000001", "0000"))).toBe("http 401")
    expect(onExpired).not.toHaveBeenCalled()
    expect(await failure(client.home())).toBe("auth 401")
    expect(onExpired).toHaveBeenCalledOnce()
  })

  it("409 « autre compte » : la session est à refaire ; un autre 409 ne la touche pas", async () => {
    const changed = api(() => Response.json({ error: "account_changed" }, { status: 409 }))
    expect(await failure(changed.client.sendCopies("a", []))).toMatch(/^envoi : .*auth/)
    expect(changed.onExpired).toHaveBeenCalledOnce()
    const other = api(() => Response.json({ error: "autre" }, { status: 409 }))
    expect(await failure(other.client.sendCopies("a", []))).toMatch(/^envoi : .*http_409/)
    expect(other.onExpired).not.toHaveBeenCalled()
  })

  it("502, 503, 504 : comme pas de réseau ; 500 : le serveur est là", async () => {
    for (const status of [502, 503, 504]) {
      const { client, onReach } = api(() => new Response("", { status }))
      expect(await failure(client.home())).toBe(`network ${status}`)
      expect(onReach).toHaveBeenCalledWith(false)
    }
    const { client, onReach } = api(() => new Response("", { status: 500 }))
    expect(await failure(client.home())).toBe("http 500")
    expect(onReach).toHaveBeenCalledWith(true)
  })

  it("une réponse illisible n'est jamais prise pour une copie reçue", async () => {
    for (const body of ["<html>", "null", "{}"])
      expect(await failure(api(() => new Response(body)).client.sendCopies("a", []))).toMatch(/^envoi : .*unreadable/)
  })

  it("coupe une requête au bout de 20 secondes", async () => {
    vi.useFakeTimers()
    const never: typeof fetch = (_, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error())))
    const work = failure(createApi({ fetch: never }).home())
    await vi.advanceTimersByTimeAsync(20_000)
    vi.useRealTimers()
    expect(await work).toBe("network 0")
  })

  it("cutOff attend la fin des requêtes et ne dit ni « hors ligne » ni « expiré »", async () => {
    const never: typeof fetch = (_, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error())))
    const onReach = vi.fn()
    const client = createApi({ fetch: never, onReach })
    const work = failure(client.home())
    await client.cutOff()
    expect(await work).toBe("network 0")
    expect(onReach).not.toHaveBeenCalled()
  })
})
