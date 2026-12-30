// `ERB::Util.url_encode` encode aussi ! ' ( ) *, que encodeURIComponent laisse.
export const urlEncode = (text: string): string =>
  encodeURIComponent(text).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)

/** Sans numéro, WhatsApp demande à qui envoyer. */
export const whatsappUrl = (text: string, phone = ""): string => `https://wa.me/${phone}?text=${urlEncode(text)}`
export const smsShareUrl = (text: string): string => `sms:?body=${urlEncode(text)}`

/** Un événement du journal d'usage, posté sans rien attendre ; hors ligne, il n'est pas compté. */
export function reportBrowserEvent(name: string, details: Readonly<Record<string, string>> = {}): void {
  fetch("/api/analytics/browser-events", {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, ...details }),
  }).catch((error: unknown) => console.warn(`événement ${name} non envoyé`, error))
}
