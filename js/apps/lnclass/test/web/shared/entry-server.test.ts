import { expect, it, vi } from "vitest"

/** TanStack Start ne tourne qu'une fois l'application construite : ici, son contrôle de l'adresse et le chemin qu'il reçoit. */
vi.mock("@tanstack/react-start/server-entry", () => ({
  default: { fetch: async (request: Request) => new Response(new URL(request.url).pathname) },
  createServerEntry: (entry: { fetch(request: Request, options: unknown): Promise<Response> }) => ({
    async fetch(request: Request, options: unknown) {
      try {
        decodeURI(new URL(request.url).pathname)
      } catch {
        return new Response(null, { status: 400 })
      }
      return entry.fetch(request, options)
    },
  }),
}))

const { default: entry } = await import("#web/entry-server.ts")

it.each([
  ["/exercises/100%", "/exercises/100%25"],
  ["/courses/a%zz?q=1", "/courses/a%25zz"],
  ["/courses/thales%20", "/courses/thales%2520"],
  ["/courses/thales", "/courses/thales"],
])("%s : la page est rendue, pas refusée", async (address, read) => {
  const context = { nonce: "n", apiFetch: async () => new Response() }
  const page = await entry.fetch(new Request(`https://lnclass.test${address}`), { context } as never)
  expect(page.status).toBe(200)
  expect(await page.text()).toBe(read)
})
