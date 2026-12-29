import { DictationDraft } from "@lnclass/domain/crm/entities/dictation-draft"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { type ReceivedAudio, SubmitDictation } from "@lnclass/domain/crm/use-cases/submit-dictation"
import { addDays, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { DictationBody, type DictationReply, type InteractionFormModel, type NewDictationModel } from "#contracts/teams/crm/dictations.ts"
import { t } from "#i18n/server.ts"
import { mediaType, readJson, readMultipart } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { ContactRepository } from "#server/infrastructure/crm/repositories/contact-repository.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { submitDictation } from "#server/jobs/crm/dictation.job.ts"
import { crmOnly, generationLogger, generationModel } from "./base.ts"

const FOLLOW_UP_DELAY = 3 // jours, comme « Noter un échange »
/** L'audio (10 Mo au plus) et quelques champs : 1 Mo de marge pour l'enveloppe multipart. */
const MAX_REQUEST_BYTES = SubmitDictation.MAX_BYTES + 1024 * 1024
const NOTHING: ReceivedAudio = { io: new Uint8Array(), byteSize: 0 }

/** « Dicter un compte rendu » : l'audio est refusé avant tout stockage et tout appel ; rien n'est noté avant que la personne valide. */
export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/dictation/new", team(), crmOnly, async (c) => {
    const school = await new SchoolRepository().findByPublicId({ publicId: c.req.param("school_public_id") })
    if (!school) return notFound(c)
    const generationPublicId = c.req.queries("generation")?.at(-1) ?? null
    if (generationPublicId === null || isBlank(generationPublicId))
      return c.json({ schoolPublicId: school.publicId, prefill: null } satisfies NewDictationModel)

    // Une dictée terminée de cette école seulement.
    const generation = await new GenerationRepository().findByPublicId({ publicId: generationPublicId })
    if (!generation?.isDone || generation.kind !== "dictation" || generation.schoolId !== school.id) return notFound(c)
    const draft = DictationDraft.fromContent(generation.content)
    const form = await prefilledForm(school, draft)
    return c.json({
      schoolPublicId: school.publicId,
      prefill: { generationPublicId, structured: draft.structured, form },
    } satisfies NewDictationModel)
  })

  router.post("/api/teams/schools/:school_public_id/dictation", team(), crmOnly, async (c) => {
    // Avant de lire le corps : la taille annoncée se refuse d'abord.
    if (Number(c.req.header("content-length") ?? 0) > MAX_REQUEST_BYTES) return refuse(c, "too_large", 422)
    const audio = await receivedAudio(c)
    if (audio === null) return c.json({ generation: null } satisfies DictationReply)

    const generations = new GenerationRepository()
    const result = await new SubmitDictation({
      generations,
      schools: new SchoolRepository(),
      policy: new ManageCrmPolicy(),
      logger: generationLogger,
      typeOf: audioType,
      enqueue: submitDictation,
    }).call({ actor: c.var.actor, schoolPublicId: c.req.param("school_public_id"), audio })
    if (!result.ok) {
      if (result.code === "not_found") return notFound(c)
      if (result.code === "conflict") return refuse(c, "running", 409)
      if (result.code === "unavailable") return refuse(c, "unavailable", 503)
      return refuse(c, String(result.errors.audio?.[0] ?? "empty"), 422)
    }
    const { generation } = result.value
    // Relue après la demande : un travail déjà exécuté est montré fini, pas en attente.
    const current = (await generations.findByPublicId({ publicId: generation.publicId ?? "" })) ?? generation
    return c.json({ generation: await generationModel(current) } satisfies DictationReply)
  })
}

const refuse = (c: AppContext, code: string, status: 409 | 422 | 503): Response =>
  c.json({ errors: { audio: [t(`teams.crm.dictations.recorder.errors.${code}`)] } }, status)

/** Le fichier reçu ; toute autre valeur est un fichier absent ; null si le champ manque. */
async function receivedAudio(c: AppContext): Promise<ReceivedAudio | null> {
  if (!mediaType(c).startsWith("multipart/form-data")) {
    const { audio } = await readJson(c, DictationBody)
    return audio === undefined ? null : NOTHING
  }
  const form = await readMultipart(c)
  const file = form.file("audio")
  if (file) return { io: file.bytes, byteSize: file.bytes.byteLength }
  return "audio" in form.fields ? NOTHING : null
}

/** « Noter un échange », pré-rempli : rien n'est enregistré avant que la personne le valide. */
async function prefilledForm(school: { id: number; publicId: string }, draft: DictationDraft): Promise<InteractionFormModel> {
  const contacts = await new ContactRepository().activeForSchool({ schoolId: school.id })
  const now = systemClock.now()
  return {
    schoolPublicId: school.publicId,
    values: {
      source: "dictation",
      kind: draft.kind,
      outcome: draft.outcome,
      contact_name: draft.contactName,
      contact_public_id: null,
      next_step: draft.nextStep,
      note: draft.note,
      occurred_at: now.toISOString().slice(0, 16),
      create_follow_up: draft.followUpInDays !== null,
      follow_up_due_on: addDays(toCalendarDate(now), draft.followUpInDays ?? FOLLOW_UP_DELAY),
    },
    contacts: contacts.flatMap(({ publicId, fullName }) => (publicId === null ? [] : [{ publicId, name: fullName }])),
  }
}

const EBML = "\x1a\x45\xdf\xa3"
const WEBM_VIDEO = ["V_VP8", "V_VP9", "V_AV1"]
// Les flux Ogg qui ne sont pas du son, au décalage 29 : Marcel leur donne un autre type.
const OTHER_OGG = ["pusHead", "peex   ", "LAC", "CM     ", "daala", "theora", "BCD", "RGB", "VS ", "YUV", "ideo"]
const MP4_BRANDS: Readonly<Record<string, string>> = {
  ftypisom: "video/mp4",
  "ftypM4V ": "video/mp4",
  ftypmp41: "video/mp4",
  ftypmp42: "video/mp4",
  "ftypM4A ": "audio/mp4",
  "ftypM4B ": "audio/mp4",
  "ftypF4A ": "audio/mp4",
  "ftypF4B ": "audio/mp4",
}

/** Le type réel par les octets magiques seuls (ceux de Marcel) : ni le nom, ni le type annoncé par le navigateur. */
function audioType(bytes: Uint8Array): string | null {
  const head = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.byteLength, 8192)).toString("latin1")
  if (head.startsWith("OggS")) {
    if (head.startsWith("OpusHead", 28) || head.startsWith("vorbis", 29)) return "audio/ogg"
    return OTHER_OGG.some((mark) => head.startsWith(mark, 29)) ? null : "application/ogg"
  }
  if (head.startsWith(EBML)) {
    const has = (mark: string) => head.slice(4, 4096 + mark.length).includes(mark)
    if (has("B\x82") && has("webm") && WEBM_VIDEO.some(has)) return "video/webm"
    return head.startsWith("\x93\x42\x82\x88matroska", 4) ? "video/x-matroska" : "application/x-matroska"
  }
  return MP4_BRANDS[head.slice(4, 12)] ?? null
}
