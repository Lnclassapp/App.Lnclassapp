import { BlockList, isIP } from "node:net"
import { HTTPException } from "hono/http-exception"
import { config } from "#server/config.ts"
import type { AppContext } from "./env.ts"

/** ActionDispatch::RemoteIp::TRUSTED_PROXIES. */
const TRUSTED = new BlockList()
for (const [network, prefix] of [
  ["127.0.0.0", 8],
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["169.254.0.0", 16],
] as const)
  TRUSTED.addSubnet(network, prefix, "ipv4")
TRUSTED.addAddress("::1", "ipv6")
TRUSTED.addSubnet("fc00::", 7, "ipv6")
TRUSTED.addSubnet("fe80::", 10, "ipv6")

const withoutPort = (address: string): string =>
  address.match(/^\[(.+)\](?::\d+)?$/)?.[1] ?? address.match(/^([\d.]+):\d+$/)?.[1] ?? address
const addresses = (header: string | undefined): string[] =>
  (header ?? "")
    .split(/[,\s]+/)
    .map(withoutPort)
    .filter((address) => isIP(address) !== 0)
const isTrusted = (address: string): boolean => TRUSTED.check(address, isIP(address) === 6 ? "ipv6" : "ipv4")
/** Les « for= » de l'en-tête Forwarded, qui passe avant X-Forwarded-For (Rack 3). */
const forwardedFor = (header: string): string => [...header.matchAll(/for="?([^";,\s]+)"?/gi)].map((match) => match[1]).join(",")

/**
 * request.remote_ip de Rails : la dernière adresse qui n'est pas un de nos proxys, sinon la première connue.
 * Chaque proxy ajoute la sienne à la fin : ce qu'un client écrit lui-même reste plus loin, sans effet.
 */
export function clientIp(c: AppContext): string {
  const forwarded = c.req.header("forwarded")
  const xForwarded = c.req.header("x-forwarded-for")
  const clients = addresses(c.req.header("client-ip")).reverse()
  const proxied = addresses(forwarded ? forwardedFor(forwarded) : xForwarded).reverse()
  const firstClient = clients.at(-1)
  // Deux en-têtes qui se contredisent : attaque par usurpation, refusée comme en Rails.
  if (firstClient && proxied.length > 0 && !proxied.includes(firstClient)) throw new HTTPException(400)
  const remote = remoteAddress(c)
  const known = [...proxied, ...clients]
  return [...known, remote].find((address) => !isTrusted(address)) ?? known.at(-1) ?? remote
}

function remoteAddress(c: AppContext): string {
  // Sans prise réseau : un test, ou un appel interne pendant le rendu d'une page.
  const address = c.env?.incoming?.socket.remoteAddress ?? "127.0.0.1"
  return address.replace(/^::ffff:(?=[\d.]+$)/, "")
}

/** request.host_with_port : l'hôte public, donné par le proxy s'il y en a un. */
export function publicHost(c: AppContext): string {
  const forwarded = c.req.header("x-forwarded-host")?.split(/,\s?/).at(-1)
  return forwarded || c.req.header("host") || new URL(c.req.url).host
}
export const hostname = (host: string): string => host.replace(/:\d+$/, "").toLowerCase()

/** request.base_url. En production, le proxy porte le HTTPS (assume_ssl) : ce que Node reçoit est du HTTP. */
export function baseUrl(c: AppContext): string {
  const forwarded = c.req.header("x-forwarded-proto")?.split(",")[0]?.trim()
  const scheme = config().local ? (forwarded ?? new URL(c.req.url).protocol.replace(":", "")) : "https"
  return `${scheme}://${publicHost(c)}`
}

export const userAgent = (c: AppContext): string => c.req.header("user-agent") ?? ""

/** ADR-0084 : une coque Lnclass porte le marqueur de Hotwire Native et son jeton ; le jeton seul ne compte pas. */
export function lnclassApp(agent: string): "android_student" | "android_teacher" | null {
  if (!/(Turbo|Hotwire) Native/.test(agent)) return null
  if (agent.includes("LnclassStudentAndroid/")) return "android_student"
  return agent.includes("LnclassTeacherAndroid/") ? "android_teacher" : null
}

const PREFETCH_HEADERS = ["x-sec-purpose", "sec-purpose", "purpose"]
/** Une lecture préchargée ne change jamais la session. */
export const isPrefetch = (c: AppContext): boolean =>
  c.req.method === "GET" && PREFETCH_HEADERS.some((name) => c.req.header(name)?.includes("prefetch"))

/** allow_browser : plus vieux que ce que nos styles demandent. Un bandeau le dit, rien n'est refusé (ADR-0051). */
export function isOutdatedBrowser(agent: string): boolean {
  if (/bot|Chrome-Lighthouse/i.test(agent) || /\b(?:OPR|Opera|Vivaldi|MicroMessenger)\//.test(agent)) return false
  if (/MSIE |Trident\//.test(agent)) return true
  const chrome = agent.match(/\b(?:Chrome|CriOS)\/(\d+)/)
  if (chrome) return Number(chrome[1]) < 111
  const firefox = agent.match(/\bFirefox\/(\d+)/)
  if (firefox) return Number(firefox[1]) < 128
  if (!agent.includes("AppleWebKit/") || agent.includes("Android")) return false
  const safari = agent.match(/\bVersion\/(\d+)(?:\.(\d+))?/) ?? agent.match(/\bOS (\d+)(?:[_.](\d+))? like Mac/)
  if (!safari) return false
  const [major, minor] = [Number(safari[1]), Number(safari[2] ?? 0)]
  return major < 16 || (major === 16 && minor < 4)
}
