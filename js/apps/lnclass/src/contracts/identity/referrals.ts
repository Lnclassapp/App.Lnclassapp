/** schoolLink : l'inscription avec l'établissement courant ; sponsorLink : sans établissement (ADR-0094 §11). */
export type ReferralInvite = { schoolName: string; schoolLink: string; sponsorLink: string; referredCount: number }
/** « Inviter un collègue » ; null : l'enseignant ne peut pas inviter. */
export type ReferralModel = { invite: ReferralInvite | null }
