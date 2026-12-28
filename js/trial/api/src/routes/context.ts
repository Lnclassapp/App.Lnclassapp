import { isIPv6 } from "node:net"
import type { HttpBindings } from "@hono/node-server"
import type { ApiError, Student, SyncResult } from "@lnclass/trial-contract"
import type { Context, MiddlewareHandler } from "hono"
import { bodyLimit } from "hono/body-limit"

export type Env = {
  Bindings: Partial<HttpBindings>
  Variables: { student: Student; results: SyncResult[] }
}

type FailureStatus = 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 503
export const failure = (c: Context, status: FailureStatus, error: string) => c.json<ApiError>({ error }, status)

/** La taille est jugée avant de lire le corps. */
export const limitBody = (maxSize: number): MiddlewareHandler => bodyLimit({ maxSize, onError: (c) => failure(c, 413, "too_large") })

/** Le corps en JSON, ou undefined s'il n'en est pas : le message de l'erreur, qui recopie le corps, n'est jamais gardé. */
export async function readJson(c: Context): Promise<unknown> {
  const text = await c.req.text()
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** X-Forwarded-For ne se croit que derrière notre proxy ; sa dernière valeur est la seule que le proxy ait écrite. */
export function clientIp(c: Context<Env>, trustProxy: boolean): string {
  const forwarded = trustProxy ? c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() : undefined
  return networkOf(forwarded || c.env?.incoming?.socket.remoteAddress || "unknown")
}

// Un abonné IPv6 reçoit tout un /64 : on compte le réseau, pas l'adresse.
export function networkOf(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped?.[1]) return mapped[1]
  if (!isIPv6(ip)) return ip
  const [head = "", tail] = ip.split("::")
  const left = head === "" ? [] : head.split(":")
  const right = tail ? tail.split(":") : []
  const gap = tail === undefined ? [] : new Array<string>(Math.max(8 - left.length - right.length, 0)).fill("0")
  const network = [...left, ...gap, ...right].slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16))
  return `${network.join(":")}::/64`
}
