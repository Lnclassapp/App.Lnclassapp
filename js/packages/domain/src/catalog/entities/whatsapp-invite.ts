import { strip } from "./ruby-text.ts"

const HOST = "chat.whatsapp.com"
const CODE = /^[A-Za-z0-9]{10,40}$/
// Ce que URI.parse de Ruby accepte (RFC 3986) : new URL() corrigerait en silence une adresse mal écrite.
const HTTPS = /^https:\/\/([^/?#:@]*)(?::(\d*))?\/([^?#]*)(?:\?[^#]*)?(?:#(?:%[0-9a-f]{2}|[!$&-.0-9:;=@A-Z_a-z~/?])*)?$/i

export const WhatsappInvite = {
  HOST,
  /** → « https://chat.whatsapp.com/<code> », ou null pour toute autre adresse (autre hôte, HTTP, port, identifiant, chemin). */
  normalize(raw: string | null): string | null {
    const text = strip(raw ?? "")
    // Ruby refuse une adresse qui n'est pas en ASCII, requête comprise.
    const found = /[^\0-\x7f]/.test(text) ? null : HTTPS.exec(text)
    if (!found) return null

    const [, host = "", port = "", code = ""] = found
    if (host.toLowerCase() !== HOST || (port !== "" && Number(port) !== 443) || !CODE.test(code)) return null
    return `https://${HOST}/${code}`
  },
}
