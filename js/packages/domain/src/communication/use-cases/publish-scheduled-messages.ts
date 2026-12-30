import type { TeachingRepositoryPort } from "../../classroom/ports/teaching-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Success, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Message } from "../entities/message.ts"
import type { PublishPolicy } from "../policies/publish-policy.ts"
import type { ErrorReporterPort } from "../ports/error-reporter-port.ts"
import type { LoggerPort } from "../ports/logger-port.ts"
import type { PushPassPort } from "../ports/push-pass-port.ts"
import { Frozen, Parution, type ParutionDependencies } from "./create-message/parution.ts"
import { present } from "./present.ts"

/** teacherFlag : l'enseignant peut-il encore écrire (teacher_announcements_enabled), lu à chaque passage. */
type Dependencies = ParutionDependencies & {
  users: UserRepositoryPort
  teachings: TeachingRepositoryPort
  policy: PublishPolicy
  teacherFlag: () => boolean | Promise<boolean>
  auditLog: AuditLogPort
  transaction: TransactionPort
  clock: Clock
  pushPass: PushPassPort
  reporter: ErrorReporterPort
  logger: LoggerPort
}

/** Publie les annonces programmées dont l'heure est venue, chacune sous le plafond de 3 de son auteur et journalisée (job, sans acteur). */
export class PublishScheduledMessages extends Parution<Dependencies> {
  /**
   * → le nombre d'annonces publiées. Une annonce en échec est signalée par son id seul et laisse les suivantes partir : sa
   * transaction est annulée, elle reste programmée et repasse au prochain tour.
   */
  async call(): Promise<Success<number>> {
    const { messages, clock, pushPass } = this.deps
    const now = clock.now()
    const published: Message[] = []
    for (const due of await messages.dueForPublication({ now })) if (await this.#publishSafely(due, now)) published.push(due)
    if (published.some((message) => message.pushRequested)) await pushPass.request()
    return success(published.length)
  }

  async #publishSafely(due: Message, now: Date): Promise<boolean> {
    try {
      return await this.deps.transaction.call(() => this.#publish(due, now))
    } catch (error) {
      if (!(error instanceof Frozen)) this.deps.reporter.report(error, { handled: true, context: { message_id: present(due.id) } })
      return false
    }
  }

  /**
   * Le verrou de l'auteur d'abord, puis l'annonce relue : archivée, reprogrammée ou déjà publiée par son auteur depuis la
   * lecture de la liste, elle n'est pas réécrite. Sa parution archive d'abord les plus anciennes en ligne de son auteur.
   */
  async #publish(due: Message, now: Date): Promise<boolean> {
    const { messages, users, auditLog, logger } = this.deps
    const live = await this.lockAuthor(due.authorId, now, due.capSchoolId)
    const message = present(await messages.findByPublicId({ publicId: present(due.publicId) }))
    if (message.status !== "scheduled" || present(message.publishedAt) > now) return false

    const id = present(message.id)
    const author = await users.actorFor({ userId: message.authorId, currentSchoolId: message.schoolId })
    if (author === null || !(await this.#isAllowed(message, author))) {
      await messages.update({ message: message.with({ status: "archived" }) })
      logger.warn(
        `[UseCases::Communication::PublishScheduledMessages] scheduled message archived, author no longer allowed: message_id=${id}`,
      )
      return false
    }

    await this.makeRoom(live)
    // Le statut seul est écrit : rien de ce qui a changé depuis la relecture n'est écrasé. Archivée, retirée ou reprogrammée
    // entre-temps : rien n'est écrit, ni archivé, ni journalisé.
    if ((await messages.publishScheduled({ id, now })) === null) throw new Frozen()

    await auditLog.record({ action: "message.published", actorId: message.authorId, at: now, subjectType: "Message", subjectId: id })
    await this.recordPublication(message, author, now)
    return true
  }

  /**
   * Les droits de l'auteur, revérifiés à l'heure de la parution : il a pu quitter l'école, perdre la classe, être anonymisé, ou
   * le drapeau des enseignants être coupé depuis la programmation. Sinon l'annonce est archivée, pas publiée.
   */
  async #isAllowed(message: Message, actor: Actor): Promise<boolean> {
    const { policy, teachings, teacherFlag } = this.deps
    if (actor.isTeacher && !(await teacherFlag())) return false

    const { schoolId, audience, classroomIds } = message
    const teachableClassroomIds = actor.isTeacher ? await teachings.classroomIdsFor({ teacherId: actor.userId, schoolId }) : []
    const scope = schoolId === null ? "national" : "school"
    return policy.call({ actor, scope, schoolId, audience, classroomIds, teachableClassroomIds }).ok
  }
}
