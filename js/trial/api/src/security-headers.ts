const YEAR_SECONDS = 365 * 24 * 3600

/** Les en-têtes de toute réponse, API et pages. csp : voir contentPolicy. */
export function securityHeaders(csp: string, secure: boolean): Record<string, string> {
  return {
    "Content-Security-Policy": csp,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    // Essai privé : aucun moteur de recherche.
    "X-Robots-Tag": "noindex, nofollow",
    ...(secure ? { "Strict-Transport-Security": `max-age=${YEAR_SECONDS}` } : {}),
  }
}

/** inline : empreintes des scripts et styles écrits dans index.html par le build ; tout autre code en ligne est refusé. */
export function contentPolicy(inline: { scripts: readonly string[]; styles: readonly string[] }): string {
  const sources = (hashes: readonly string[]) => ["'self'", ...hashes.map((hash) => `'sha256-${hash}'`)].join(" ")
  return [
    "default-src 'none'",
    `script-src ${sources(inline.scripts)}`,
    `style-src ${sources(inline.styles)}`,
    // KaTeX place ses formules avec des attributs style : ils ne peuvent pas lancer de code.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")
}
