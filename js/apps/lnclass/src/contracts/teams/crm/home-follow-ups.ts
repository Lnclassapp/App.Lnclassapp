import type { FollowUpReason } from "@lnclass/domain/crm/entities/follow-up-signals"

/** GET /teams/home-follow-ups : la carte « À relancer » de l'accueil de l'équipe. */
export type HomeFollowUpsModel = {
  /** Toutes mes écoles à relancer. */
  count: number
  /** Les trois premières, chacune avec sa première raison. */
  rows: { schoolName: string; reason: FollowUpReason }[]
}
