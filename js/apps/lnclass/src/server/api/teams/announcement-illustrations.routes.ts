import { databaseTransaction } from "@lnclass/db"
import { IllustrationInput } from "@lnclass/domain/communication/dtos/illustration-input"
import { ManageIllustrationsPolicy } from "@lnclass/domain/communication/policies/manage-illustrations-policy"
import { AddIllustration } from "@lnclass/domain/communication/use-cases/add-illustration"
import { RenameIllustration } from "@lnclass/domain/communication/use-cases/rename-illustration"
import { HTTPException } from "hono/http-exception"
import {
  type AnnouncementIllustrationsModel,
  type EditAnnouncementIllustrationModel,
  IllustrationBody,
} from "#contracts/teams/announcement-illustrations.ts"
import { t } from "#i18n/server.ts"
import { FILE_BODY_BYTES, limitBody, mediaType, readJson, readMultipart } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { DrawingReader } from "#server/infrastructure/communication/gateways/drawing-reader.ts"
import { IllustrationLibraryQuery } from "#server/infrastructure/communication/queries/illustration-library-query.ts"
import { IllustrationRepository } from "#server/infrastructure/communication/repositories/illustration-repository.ts"

const PATH = "/teams/announcement-illustrations"
const dependencies = () => ({
  illustrations: new IllustrationRepository(),
  transaction: databaseTransaction,
  policy: new ManageIllustrationsPolicy(),
})

export default (router: Router): void => {
  router.get(`/api${PATH}`, team(), async (c) => {
    const library = await new IllustrationLibraryQuery().call()
    return c.json({
      illustrations: library.map(({ illustration, addedAt }) => {
        const { publicId, name, viewBox, shapes, isRetired } = illustration
        if (publicId === null) throw new Error("dessin enregistré sans public_id")
        return { publicId, name, viewBox, shapes, addedAt: addedAt.toISOString(), retired: isRetired }
      }),
    } satisfies AnnouncementIllustrationsModel)
  })

  router.post(`/api${PATH}`, team(), limitBody(FILE_BODY_BYTES), async (c) => {
    const dto = await addInput(c)
    const result = await new AddIllustration({ ...dependencies(), drawings: new DrawingReader() }).call({ actor: c.var.actor, dto })
    const added = () => redirectTo(c, PATH, { notice: t("teams.announcement_illustrations.create.added") })
    return sendResult(c, result, added, { input: dto })
  })

  // Les 8 de base n'ont pas de public_id : leur adresse répond 404, comme une illustration inconnue (AV-10).
  router.get(`/api${PATH}/:public_id/edit`, team(), async (c) => {
    const publicId = c.req.param("public_id")
    const illustration = await new IllustrationRepository().findByPublicId({ publicId })
    if (illustration === null) return notFound(c)
    const { name, viewBox, shapes } = illustration
    return c.json({ publicId, name, viewBox, shapes } satisfies EditAnnouncementIllustrationModel)
  })

  router.on(["PATCH", "PUT"], `/api${PATH}/:public_id`, team(), async (c) => {
    const { name } = await readJson(c, IllustrationBody)
    if (name === undefined) throw new HTTPException(400)
    const dto = new IllustrationInput({ name })
    const result = await new RenameIllustration(dependencies()).call({ actor: c.var.actor, publicId: c.req.param("public_id"), dto })
    const renamed = () => redirectTo(c, PATH, { notice: t("teams.announcement_illustrations.update.renamed") })
    return sendResult(c, result, renamed, { input: dto })
  })
}

/** Seul un vrai fichier téléversé compte ; un texte à sa place vaut une absence. Ni nom ni fichier : requête mal formée. */
async function addInput(c: AppContext): Promise<IllustrationInput> {
  const form = mediaType(c) === "multipart/form-data" ? await readMultipart(c) : null
  const { name } = form ? IllustrationBody.parse(form.fields) : await readJson(c, IllustrationBody)
  const file = form?.file("file") ?? null
  if (name === undefined && file === null) throw new HTTPException(400)
  return new IllustrationInput({ name: name ?? null, file: file && { size: file.bytes.length, read: () => file.bytes } })
}
