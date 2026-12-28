import type { Actor } from "../../identity/entities/actor.ts"

type Reading = {
  readonly actor: Actor | null
  readonly ownerId: number
  readonly membership: { readonly revokedAt: Date | null; readonly admin: boolean } | null
}

/** Le propriétaire et les membres actifs lisent la salle ; le propriétaire et les membres admins la gèrent (ADR-0153). */
export const PrivateStudyRoomPolicy = {
  read: ({ actor, ownerId, membership }: Reading): boolean =>
    actor?.isStudent === true && (actor.userId === ownerId || membership?.revokedAt === null),

  manage: ({ actor, ownerId, membership }: Reading): boolean =>
    PrivateStudyRoomPolicy.read({ actor, ownerId, membership }) && (actor?.userId === ownerId || membership?.admin === true),
}
