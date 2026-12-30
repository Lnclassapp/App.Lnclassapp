import type { HttpBindings } from "@hono/node-server"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { SessionState } from "@lnclass/domain/identity/entities/session-state"
import type { Context, Hono } from "hono"
import type { Cookies } from "./cookies.ts"

export type Role = "student" | "teacher" | "school_admin" | "team"

type Variables = {
  requestId: string
  /** Le nonce CSP de la réponse : à poser sur chaque script en ligne d'une page. */
  nonce: string
  cookies: Cookies
  /** null : visiteur, ou compte de l'équipe dont le second facteur n'est pas vérifié. */
  actor: Actor | null
  session: SessionState | null
  /** « GET /api/courses/:slug » : le modèle de l'adresse, jamais l'adresse reçue (elle peut porter un jeton). */
  route: string | null
  guarded: boolean
  /** Un fichier refusé, ouvert dans un navigateur : la page est « Accès interdit » (orErrorPage). */
  refused: boolean
}

/** La page en cours de rendu, transmise aux appels d'API faits dans le même processus. */
export type PageVisit = {
  readonly actor: Actor | null
  readonly session: SessionState | null
  /** Trop de visites depuis cette adresse : plus rien n'est écrit pour elle (GrowthArrival). */
  readonly throttled: boolean
  /** Demandée en HEAD : lue par une machine, elle n'est pas une lecture (RecordArticleRead). */
  readonly head?: boolean
  /** Un appel de la page est tombé en panne (exception, non un refus) : la page entière rend 500, comme en Rails. */
  crashed?: boolean
}

export type AppEnv = { Bindings: Partial<HttpBindings> & { page?: PageVisit }; Variables: Variables }
/**
 * Le contexte que reçoivent nos fonctions. set est écrit en méthode pour qu'une route gardée, où l'acteur ne peut pas manquer,
 * puisse aussi les appeler : Context<…> refuserait son type plus étroit.
 */
export type AppContext = Omit<Context<AppEnv>, "set" | "get" | "var"> & {
  readonly var: Readonly<Variables>
  set<Key extends keyof Variables>(key: Key, value: Variables[Key]): void
}
/** Ce que reçoit un fichier *.routes.ts : `export default (router: Router) => { … }`. */
export type Router = Hono<AppEnv>
export type RoutesFile = (router: Router) => void

/** Derrière signedIn() ou roles(…) : l'acteur existe. */
export type SignedInEnv = { Variables: { actor: Actor; session: SessionState } }
/** Derrière sessionOnly() : la session existe, l'acteur peut manquer. */
export type SessionEnv = { Variables: { session: SessionState } }
