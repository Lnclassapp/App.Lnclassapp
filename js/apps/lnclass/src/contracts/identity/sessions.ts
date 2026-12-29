import { z } from "zod"
import { sentText, someField } from "#contracts/teams/some-field.ts"

export type EntryErrors = Record<string, string[] | undefined>

/** Un compte retenu par l'appareil : le prénom et le numéro masqué, jamais le numéro entier. */
export type KnownAccountModel = { publicId: string; firstName: string | null; initial: string; maskedContact: string | null }
/** account : celui dont on demande le code ; others : les autres de l'appareil. */
export type KnownAccountsModel = { account: KnownAccountModel; others: KnownAccountModel[] }

/** Le compte juste, dans la coque d'un autre rôle : l'app à ouvrir et son adresse. */
export type WrongAppModel = {
  shell: "android_student" | "android_teacher"
  app: "android_student" | "android_teacher" | "web"
  url: string
}

/**
 * L'écran de connexion (/login, /teacher). known : appareil reconnu ; contact : le numéro seul ; pin : le code ; new_account : numéro
 * sans compte ; both : numéro et code envoyés ensemble, puis refusés. Un refus (422, 429) rend le même modèle, avec ses erreurs.
 */
export type SignInModel = {
  stage: "known" | "contact" | "pin" | "new_account" | "both"
  contact: string | null
  known: KnownAccountsModel | null
  wrongApp: WrongAppModel | null
  errors: EntryErrors
}

// Le compte de l'appareil reste désigné, même d'une autre forme : c'est alors un compte inconnu, comme en Rails (known_device_posted?).
const fields = z.object({ contact: sentText, pin: sentText, device_account: z.string().optional().catch("") })
/** Un champ absent n'est pas un champ vide : contact seul, code seul, les deux, ou le code d'un compte de l'appareil. */
export const SignInBody = someField(fields)
/** Le même corps, relu pour un refus de débit : rien n'y est exigé. */
export const SentSignIn = fields
export type SentSignIn = z.infer<typeof fields>
