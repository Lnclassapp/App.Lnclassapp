import type { ServerOptions } from "node:http"

/** Au-delà, Node répond 408 et coupe. Rien n'occupe la base pendant ce temps : la garde a déjà rendu sa connexion. */
export const SERVER_TIMEOUTS = {
  /** Caddy garde une connexion inactive 2 minutes : fermée ici avant lui, elle perdrait la requête qu'il y envoie (502). */
  keepAliveTimeout: 130_000,
  /** Des en-têtes tiennent en quelques Ko : une minute suffit au plus mauvais réseau. */
  headersTimeout: 60_000,
  /** La requête entière, corps compris. Les 5 minutes de Node coupaient une dictée de 10 Mo envoyée à moins de 280 kbit/s ; ici, 100. */
  requestTimeout: 15 * 60_000,
} as const satisfies ServerOptions
