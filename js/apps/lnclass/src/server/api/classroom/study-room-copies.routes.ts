import { StudyRoomWindow } from "@lnclass/domain/classroom/entities/study-room-window"
import { SaveStudyRoomCopy } from "@lnclass/domain/classroom/use-cases/save-study-room-copy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type ErrorCode, failure } from "@lnclass/domain/shared/result"
import { studyRoomAnswersOf } from "#contracts/classroom/study-room-answers.ts"
import { StudyRoomCopyBody, type StudyRoomCopyModel, type StudyRoomSaveReply } from "#contracts/classroom/study-room-copies.ts"
import { readFormEntries, readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { fromRailsScripts, isRailsForm } from "#server/http/rails-pages.ts"
import { notFound, redirectTo } from "#server/http/responses.ts"
import type { StudyRoomAccess } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import type { StudyRoomSessionRow } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import { StudyRoomCopyRepository } from "#server/infrastructure/classroom/repositories/study-room-copy-repository.ts"
import { inStudyRoom, railsDraftKey, STUDY_ROOM } from "./study-room-activity.ts"
import { freezeSubject, settleSession } from "./study-room-lifecycle.ts"
import { frozenQuestions, isTakingPart, receivedCopy } from "./study-room-subject.ts"

const COPY = `${STUDY_ROOM}/seances/:public_id/copie`
const STATUSES = { expired: 409, forbidden: 403, invalid: 422, not_found: 404 } as const satisfies Partial<Record<ErrorCode, number>>
type Refusal = keyof typeof STATUSES

type Composition = { access: StudyRoomAccess; actor: Actor; session: StudyRoomSessionRow }

/** Seul un élève de la salle a une copie ; une séance échue est close avant d'être lue. */
const inSession = (action: (c: AppContext, composition: Composition) => Promise<Response>) =>
  inStudyRoom(async (c, access) => {
    const { actor } = access
    if (!actor?.isStudent) return notFound(c)
    const found = await access
      .sessions()
      .selectAll()
      .where("public_id", "=", c.req.param("public_id") ?? "")
      .executeTakeFirst()
    return found ? action(c, { access, actor, session: await settleSession(found) }) : notFound(c)
  })

const windowOf = ({ starts_at, ends_at }: StudyRoomSessionRow) => new StudyRoomWindow({ startsAt: starts_at, endsAt: ends_at })

/** study_room_copy_controller.js envoie les champs du formulaire et `revision` ; notre écran, du JSON. */
async function sentCopy(c: AppContext): Promise<{ revision?: unknown; answers: Record<string, unknown> }> {
  if (!isRailsForm(c)) return readJson(c, StudyRoomCopyBody)
  const entries = await readFormEntries(c)
  const revision = entries.findLast(([name]) => name === "revision")?.[1] ?? ""
  return { revision: /^\d+$/.test(revision) ? Number(revision) : null, answers: studyRoomAnswersOf(entries) }
}

export default (router: Router): void => {
  router.get(
    COPY,
    open(),
    secret(),
    inSession(async (c, { access, actor, session }) => {
      const { kind, room } = access
      const window = windowOf(session)
      const sheet = { sessionId: session.id, studentId: actor.userId }
      const isComposing = (await isTakingPart(sheet)) && window.isOpen(new Date()) && session.closed_at === null
      if (isComposing) await freezeSubject(access, session)
      const questions = isComposing ? await frozenQuestions(session.id) : null
      // Hors de la composition, l'écran de la séance dit où elle en est.
      if (!questions) return redirectTo(c, `/salle-de-revision/${kind}/${room.public_id}/seances/${session.public_id}`)
      const copy = await receivedCopy(sheet)
      return c.json<StudyRoomCopyModel>({
        publicId: session.public_id,
        title: session.title,
        room: { kind, publicId: room.public_id, name: room.name },
        remaining: window.remaining(new Date()),
        revision: copy?.revision ?? 0,
        answers: copy?.answers ?? {},
        questions,
        railsDraftKey: railsDraftKey(session, actor),
      })
    }),
  )

  router.patch(
    COPY,
    open(),
    secret(),
    fromRailsScripts({ form: true }),
    inSession(async (c, { access, actor, session }) => {
      const { revision, answers } = await sentCopy(c)
      const frozen = await freezeSubject(access, session)
      const result = frozen.ok
        ? await new SaveStudyRoomCopy({
            policy: ({ participant }) => participant,
            copies: new StudyRoomCopyRepository(),
            clock: systemClock,
          }).call({ sessionId: session.id, studentId: actor.userId, revision, answers })
        : // Avant le début, c'est « trop tôt » ; les autres refus du figement gardent leur sens.
          failure(frozen.code === "unavailable" ? "expired" : frozen.code)
      if (result.ok) {
        const remaining = windowOf(session).remaining(new Date())
        return c.json<StudyRoomSaveReply>({ status: "saved", ...result.value, remaining })
      }
      const { code } = result
      if (!isRefusal(code)) throw new Error(`copie refusée sans statut : ${code}`)
      return c.json<StudyRoomSaveReply>({ status: code }, STATUSES[code])
    }),
  )
}

const isRefusal = (code: ErrorCode): code is Refusal => Object.hasOwn(STATUSES, code)
