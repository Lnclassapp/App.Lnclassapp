import type { PushCandidate, PushVariables } from "./push-candidate.ts"

/** I18n.t de Rails : le domaine ne connaît que la clé et ses variables (`count` choisit le pluriel). */
export type Translate = (key: string, variables?: PushVariables) => string
type Fields = { readonly title: string; readonly body: string; readonly url: string; readonly tag: string }

/** Le texte d'une notification, issu d'un gabarit fermé par motif. tag : un seul affichage par motif. */
export class PushMessage {
  readonly title: string
  readonly body: string
  readonly url: string
  readonly tag: string

  constructor(fields: Fields) {
    this.title = fields.title
    this.body = fields.body
    this.url = fields.url
    this.tag = fields.tag
  }

  /** Seules `material` et `count` entrent dans un texte : ni nom, ni note, ni titre d'annonce. */
  static for(candidate: PushCandidate, translate: Translate): PushMessage {
    const { motive, url } = candidate
    const variables = Object.fromEntries(Object.entries(candidate.variables).filter(([name]) => name === "material" || name === "count"))
    return new PushMessage({
      title: translate("communication.push.title"),
      body: translate(`communication.push.messages.${motive}${kindOf(candidate)}.body`, variables),
      url,
      tag: motive,
    })
  }

  with(changes: Partial<Fields>): PushMessage {
    return new PushMessage({ ...this, ...changes })
  }
}

/** « résultat » a deux textes : une copie corrigée (copy) ou une médaille (medal). */
function kindOf({ motive, variables }: PushCandidate): string {
  if (motive !== "result") return ""
  if (variables.kind === undefined) throw new Error("un résultat sans sa nature (kind)")
  return `.${variables.kind}`
}
