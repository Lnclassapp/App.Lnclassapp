import type { ClassroomRepositoryPort } from "../../../classroom/ports/classroom-repository-port.ts"
import type { TeachingRepositoryPort } from "../../../classroom/ports/teaching-repository-port.ts"
import type { Actor } from "../../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../../identity/ports/audit-log-port.ts"
import type { SchoolRepositoryPort } from "../../../school/ports/school-repository-port.ts"
import type { Clock } from "../../../shared/clock.ts"
import type { ErrorRecord } from "../../../shared/errors.ts"
import { isBlank } from "../../../shared/natural-key.ts"
import type { Result } from "../../../shared/result.ts"
import type { TransactionPort } from "../../../shared/transaction-port.ts"
import type { MessageInput } from "../../dtos/message-input.ts"
import { Message } from "../../entities/message.ts"
import type { AttachmentKind } from "../../ports/attachment-store-port.ts"
import type { IllustrationRepositoryPort } from "../../ports/illustration-repository-port.ts"
import type { PushPassPort } from "../../ports/push-pass-port.ts"
import { present } from "../present.ts"
import { Parution, type ParutionDependencies } from "./parution.ts"

/** pushPass : demandé à la parution d'une annonce qui prévient les élèves (ADR-0147 : elle part tout de suite). */
export type WritingDependencies = ParutionDependencies & {
  schools: SchoolRepositoryPort
  classrooms: ClassroomRepositoryPort
  teachings: TeachingRepositoryPort
  auditLog: AuditLogPort
  illustrations: IllustrationRepositoryPort
  transaction: TransactionPort
  clock: Clock
  pushPass: PushPassPort
}

/** archived : celles que la parution a archivées (plafond), la plus ancienne d'abord, que le toast nomme. */
export type Saved = { readonly message: Message; readonly archived: readonly Message[] }

/** Tels qu'envoyés, même forgés ; un null de classroomIds : une classe inconnue. */
export type Targets = {
  readonly scope: string
  readonly schoolId: number | null
  readonly audience: string | null
  readonly classroomIds: readonly (number | null)[]
  readonly teachableClassroomIds: readonly number[]
}

const KINDS: readonly AttachmentKind[] = ["image", "audio"]
const presence = (value: string | null): string | null => (isBlank(value) ? null : value)

/** Ce que la création et la modification partagent : destinataires, saisie validée, dessin choisi, fichiers et journal. */
export abstract class Writing<Dependencies extends WritingDependencies> extends Parution<Dependencies> {
  /**
   * Les valeurs envoyées, même forgées, vont telles quelles à la policy, qui refuse ; une absence prend la valeur du formulaire
   * du rôle. Une classe inconnue reste dans la liste (null) : la policy la refuse.
   */
  protected async targets(actor: Actor | null, dto: MessageInput): Promise<Targets> {
    const scope = presence(dto.scope) ?? (actor?.isTeam ? "national" : "school")
    const classrooms = []
    for (const publicId of dto.classroomPublicIds) classrooms.push(await this.deps.classrooms.findByPublicId({ publicId }))
    return {
      scope,
      schoolId: scope === "school" ? await this.#schoolId(actor, dto) : null,
      audience: presence(dto.audience) ?? (actor?.isTeacher ? "classrooms" : null),
      classroomIds: classrooms.map((classroom) => classroom?.id ?? null),
      teachableClassroomIds: await this.#teachable(actor, classrooms),
    }
  }

  /** L'établissement nommé par l'équipe (sa fiche), ou celui de l'acteur. */
  async #schoolId(actor: Actor | null, dto: MessageInput): Promise<number | null> {
    const publicId = presence(dto.schoolPublicId)
    if (publicId === null) return actor?.schoolId ?? null

    return (await this.deps.schools.findByPublicId({ publicId }))?.id ?? null
  }

  /** Les classes cochées que l'enseignant peut viser : actives, de son établissement, et où il enseigne. */
  async #teachable(
    actor: Actor | null,
    classrooms: readonly ({ id: number; schoolId: number; isActive: boolean } | null)[],
  ): Promise<number[]> {
    if (!actor?.isTeacher) return []

    const open = classrooms.flatMap((classroom) => (classroom?.isActive && classroom.schoolId === actor.schoolId ? [classroom.id] : []))
    const taught = await this.deps.teachings.classroomIdsFor({ teacherId: actor.userId })
    return taught.filter((id) => open.includes(id))
  }

  /**
   * Les erreurs de la saisie, du dessin choisi et de la policy (aucune classe cochée), ensemble sous leurs champs. live :
   * l'annonce déjà publiée qu'une modification garde en ligne ; carriedId : le dessin de l'équipe que porte l'annonce modifiée.
   */
  protected async formErrors(
    dto: MessageInput,
    allowed: Result,
    { now, live = null, carriedId = null }: { now: Date; live?: Message | null; carriedId?: number | null },
  ): Promise<{ errors: ErrorRecord | null; illustrationId: number | null }> {
    dto.isValidAt({ now, liveSince: live?.publishedAt ?? null, liveUntil: live?.endsAt ?? null })
    const illustrationId = await this.#libraryIllustrationId(dto, carriedId)
    if (!allowed.ok)
      for (const [attribute, codes] of Object.entries(allowed.errors)) for (const code of codes) dto.errors.add(attribute, code)
    return { errors: dto.errors.empty ? null : dto.errors.toRecord(), illustrationId }
  }

  /**
   * Un dessin de l'équipe inconnu ou retiré n'est pas dans la bibliothèque : l'erreur va sous « Illustration ». Celui que porte
   * l'annonce modifiée reste servi jusqu'à sa fin : la modification le garde, même retiré ; seul un nouveau choix est refusé.
   */
  async #libraryIllustrationId(dto: MessageInput, carriedId: number | null): Promise<number | null> {
    if (!dto.isLibraryIllustration) return null

    const illustration = await this.deps.illustrations.findByPublicId({ publicId: present(dto.illustration) })
    if (illustration && (!illustration.isRetired || illustration.id === carriedId)) return illustration.id

    dto.errors.add("illustration", "inclusion")
    return null
  }

  /** Ce que la saisie écrit sur l'annonce, en création comme en modification. */
  protected written(dto: MessageInput, targets: Targets, illustrationId: number | null, actor: Actor) {
    return {
      title: dto.title,
      body: dto.body,
      audience: present(Message.AUDIENCES.find((audience) => audience === targets.audience)),
      schoolId: targets.schoolId,
      classroomIds: targets.classroomIds.map(present),
      theme: dto.theme,
      illustration: dto.baseIllustration,
      illustrationId,
      status: dto.status,
      publishedAt: dto.publicationTime,
      endsAt: dto.endsAt,
      pushRequested: dto.isPushRequested && Message.isPushAllowed({ authorRole: actor.role, audience: targets.audience }),
    }
  }

  /** Un fichier envoyé remplace le précédent ; sinon la case « Retirer » l'efface. */
  protected async storeFiles(messageId: number, dto: MessageInput): Promise<void> {
    for (const kind of KINDS) {
      const upload = dto.upload(kind)
      if (upload) await this.deps.attachments.attach({ messageId, kind, ...upload })
      else if (dto.isRemoved(kind)) await this.deps.attachments.remove({ messageId, kind })
    }
  }

  /** Une annonce qui vient de paraître : au journal, dans les faits d'usage, et vers les élèves si elle les prévient. */
  protected async announce(message: Message, author: Actor, at: Date): Promise<void> {
    if (message.status !== "published") return

    await this.deps.auditLog.record({
      action: "message.published",
      actorId: message.authorId,
      at,
      subjectType: "Message",
      subjectId: message.id,
    })
    await this.recordPublication(message, author, at)
    if (message.pushRequested) await this.deps.pushPass.request()
  }
}
