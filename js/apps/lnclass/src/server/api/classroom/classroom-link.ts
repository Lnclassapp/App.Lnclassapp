import { JoinCode } from "@lnclass/domain/classroom/entities/join-code"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { ClassroomLinkModel } from "#contracts/classroom/classroom-links.ts"
import type { PosterCard } from "#contracts/classroom/posters.ts"
import { baseUrl } from "#server/http/client.ts"
import type { AppContext } from "#server/http/env.ts"
import type { ClassroomHeaderQueryRow } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"
import type { Poster } from "#server/infrastructure/classroom/queries/poster-query.ts"

/** join_classroom_url : l'adresse entière, pour WhatsApp, une copie, un QR ou une affiche. */
export const joinUrl = (c: AppContext, linkToken: string): string => `${baseUrl(c)}/c/${linkToken}`

/** Le bloc du lien, ou null pour qui ne gère pas la classe : le jeton et le code ne partent alors jamais. */
export const linkModel = (c: AppContext, classroom: ClassroomHeaderQueryRow, actor: Actor): ClassroomLinkModel | null =>
  classroom.isLinkShownTo(actor)
    ? {
        publicId: classroom.publicId,
        name: classroom.name,
        joinUrl: joinUrl(c, classroom.linkToken),
        joinCode: JoinCode.display(classroom.joinCode),
      }
    : null

export const posterCard = (c: AppContext, { classroomName, schoolName, linkToken }: Poster): PosterCard => ({
  classroomName,
  schoolName,
  joinUrl: joinUrl(c, linkToken),
})
