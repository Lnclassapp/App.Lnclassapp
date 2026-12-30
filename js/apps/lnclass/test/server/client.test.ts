import type { HttpBindings } from "@hono/node-server"
import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import { clientIp, isOutdatedBrowser, isPrefetch, lnclassApp } from "#server/http/client.ts"
import type { AppEnv } from "#server/http/env.ts"
import vectors from "./allow-browser.vectors.json" with { type: "json" }

const app = new Hono<AppEnv>().get("/ip", (c) => c.text(clientIp(c))).get("/prefetch", (c) => c.json(isPrefetch(c)))
async function ipOf(headers: Record<string, string>, remoteAddress?: string): Promise<string> {
  const incoming = { socket: { remoteAddress, remotePort: 1, remoteFamily: "IPv4" } } as unknown as HttpBindings["incoming"]
  const reply = await app.request("/ip", { headers }, remoteAddress ? { incoming } : {})
  return reply.status === 200 ? reply.text() : String(reply.status)
}

describe("adresse du visiteur", () => {
  it.each([
    ["la prise réseau, sans proxy", {}, "41.66.1.2", "41.66.1.2"],
    ["IPv4 vue en IPv6", {}, "::ffff:41.66.1.2", "41.66.1.2"],
    ["la dernière adresse qui n'est pas un proxy", { "X-Forwarded-For": "41.66.1.2, 10.0.0.4" }, "10.0.0.1", "41.66.1.2"],
    ["une adresse écrite par le client ne compte pas", { "X-Forwarded-For": "1.1.1.1, 41.66.1.2" }, "10.0.0.1", "41.66.1.2"],
    ["ce qui n'est pas une adresse est ignoré", { "X-Forwarded-For": "unknown, 41.66.1.2:443, x" }, "10.0.0.1", "41.66.1.2"],
    ["IPv6", { "X-Forwarded-For": "2001:db8::1, fd00::1" }, "10.0.0.1", "2001:db8::1"],
    ["que des proxys : la plus lointaine", { "X-Forwarded-For": "10.0.0.9, 10.0.0.4" }, "10.0.0.1", "10.0.0.9"],
    [
      "Forwarded, que le client peut écrire, ne compte jamais",
      { Forwarded: 'for="[2001:db8::2]:80";proto=https', "X-Forwarded-For": "41.66.1.2" },
      "10.0.0.1",
      "41.66.1.2",
    ],
    ["Forwarded seul ne compte pas non plus", { Forwarded: "for=1.1.1.1" }, "41.66.1.2", "41.66.1.2"],
    ["deux en-têtes qui se contredisent : refusé", { "Client-Ip": "1.1.1.1", "X-Forwarded-For": "41.66.1.2" }, "10.0.0.1", "400"],
    ["sans prise (rendu d'une page)", {}, undefined, "127.0.0.1"],
  ] as const)("%s", async (_title, headers, remote, expected) => {
    expect(await ipOf(headers as Record<string, string>, remote)).toBe(expected)
  })
})

describe("navigateur", () => {
  it.each(vectors as [string, boolean][])("allow_browser de Rails : %s → %s", (agent, blocked) => {
    expect(isOutdatedBrowser(agent)).toBe(blocked)
  })

  const FLOOR = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/111.0.0.0 Mobile Safari/537.36"
  it.each([
    [`${FLOOR} Hotwire Native Android; LnclassStudentAndroid/1.0`, "android_student"],
    [`${FLOOR} Hotwire Native Android; LnclassTeacherAndroid/1.0`, "android_teacher"],
    [`${FLOOR} LnclassTeacherAndroid/1.0`, null],
    [`${FLOOR} Hotwire Native Android`, null],
    [`${FLOOR} LnclassStudentAndroid/1.0`, null],
    [FLOOR, null],
  ])("coque %s → %s", (agent, expected) => expect(lnclassApp(agent)).toBe(expected))

  it("une lecture préchargée se reconnaît à ses en-têtes", async () => {
    const read = async (headers: Record<string, string>) => (await app.request("/prefetch", { headers })).json()
    expect(await read({ "X-Sec-Purpose": "prefetch" })).toBe(true)
    expect(await read({ "Sec-Purpose": "prefetch;prerender" })).toBe(true)
    expect(await read({ Purpose: "prefetch" })).toBe(true)
    expect(await read({})).toBe(false)
  })
})
