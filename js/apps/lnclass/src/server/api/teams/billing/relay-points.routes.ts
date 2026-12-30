import { RelayPointInput } from "@lnclass/domain/billing/dtos/relay-point-input"
import type { RelayPoint } from "@lnclass/domain/billing/entities/relay-point"
import { SaveRelayPoint } from "@lnclass/domain/billing/use-cases/save-relay-point"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import {
  type EditRelayPointModel,
  type NewRelayPointModel,
  RelayPointBody,
  type RelayPointModel,
  type RelayPointsModel,
} from "#contracts/teams/billing/relay-points.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { CashboxQuery } from "#server/infrastructure/billing/queries/cashbox-query.ts"
import { RelayPointRepository } from "#server/infrastructure/billing/repositories/relay-point-repository.ts"
import { RemittanceRepository } from "#server/infrastructure/billing/repositories/remittance-repository.ts"
import { billingDependencies } from "./dependencies.ts"

const SHOW = "/api/teams/points-relais/:public_id"

/** Un point relais lu en base : ces colonnes y sont toujours remplies. */
type Saved = RelayPoint & { id: number; publicId: string; name: string; location: string; phone: string }

async function findRelayPoint(c: AppContext, repository: RelayPointRepository): Promise<Saved | null> {
  const relayPoint = await repository.find({ publicId: c.req.param("public_id") ?? "" })
  return relayPoint as Saved | null
}

/** Les écoles cochées arrivent par leur public_id ; celles qui n'existent pas sont écartées, comme en Rails. */
async function readInput(c: AppContext, repository: RelayPointRepository): Promise<RelayPointInput> {
  const { school_ids, ...fields } = await readJson(c, RelayPointBody)
  return new RelayPointInput({ ...fields, schoolIds: await repository.schoolIds({ publicIds: school_ids ?? [] }) })
}

const saved = (c: AppContext, change: "create.created" | "update.updated") => (relayPoint: RelayPoint) =>
  redirectTo(c, `/teams/points-relais/${relayPoint.publicId}`, {
    notice: t(`teams.billing.relay_points.${change}`, { name: relayPoint.name }),
  })

export default (router: Router): void => {
  const relayPoints = new RelayPointRepository()
  const save = () => new SaveRelayPoint({ relayPoints, ...billingDependencies() })

  router.get("/api/teams/points-relais", team(), async (c) =>
    c.json<RelayPointsModel>({
      relayPoints: ((await relayPoints.list()) as Saved[]).map(({ publicId, name, location, phone, active, schoolIds }) => ({
        publicId,
        name,
        location,
        phone,
        active,
        schoolsCount: schoolIds.length,
      })),
    }),
  )

  router.get("/api/teams/points-relais/new", team(), async (c) => {
    const { name, location, phone } = new RelayPointInput()
    return c.json<NewRelayPointModel>({
      values: { name, location, phone, active: "1", school_ids: [] },
      schoolChoices: (await relayPoints.schoolChoices()).map(({ label, publicId }) => [label, publicId]),
    })
  })

  router.post("/api/teams/points-relais", team(), async (c) => {
    const dto = await readInput(c, relayPoints)
    const result = await save().call({ actor: c.var.actor, dto })
    return sendResult(c, result, saved(c, "create.created"), { input: dto })
  })

  router.get(SHOW, team(), async (c) => {
    const relayPoint = await findRelayPoint(c, relayPoints)
    if (relayPoint === null) return notFound(c)
    const { id: relayPointId, publicId, name, location, phone, active, schoolIds } = relayPoint
    // La ligne de la caisse de l'équipe : les mêmes chiffres sur les deux écrans.
    const line = (await new CashboxQuery().call({ at: new Date() })).relays.find(({ id }) => id === relayPointId)
    if (line === undefined) return notFound(c)
    const { id: _, publicId: __, name: ___, ...cashbox } = line
    const remittances = await new RemittanceRepository().forRelayPoint({ relayPointId })
    const batches = await relayPoints.batchesOf({ relayPointId })
    return c.json<RelayPointModel>({
      publicId,
      name,
      location,
      phone,
      active,
      schoolNames: [...(await relayPoints.schoolNames({ schoolIds })).values()],
      cashbox,
      remittances: remittances.map((remittance) => ({
        publicId: remittance.publicId ?? "",
        receivedOn: remittance.receivedAt ? toCalendarDate(remittance.receivedAt) : "",
        amountXof: remittance.amountXof,
        reference: remittance.reference,
        reason: remittance.reason,
      })),
      batches: batches.map((batch) => ({
        publicId: batch.publicId ?? "",
        createdOn: batch.createdAt ? toCalendarDate(batch.createdAt) : "",
        quantity: batch.quantity,
        unitPriceXof: batch.unitPriceXof,
      })),
    })
  })

  router.get(`${SHOW}/edit`, team(), async (c) => {
    const relayPoint = await findRelayPoint(c, relayPoints)
    if (relayPoint === null) return notFound(c)
    const { publicId, name, location, phone, active, schoolIds } = relayPoint
    const choices = await relayPoints.schoolChoices()
    return c.json<EditRelayPointModel>({
      publicId,
      values: {
        name,
        location,
        phone,
        active: active ? "1" : "0",
        school_ids: choices.filter((choice) => schoolIds.includes(choice.id)).map((choice) => choice.publicId),
      },
      schoolChoices: choices.map((choice) => [choice.label, choice.publicId]),
    })
  })

  router.on(["PATCH", "PUT"], SHOW, team(), async (c) => {
    const relayPoint = await findRelayPoint(c, relayPoints)
    if (relayPoint === null) return notFound(c)
    const dto = await readInput(c, relayPoints)
    const result = await save().call({ actor: c.var.actor, dto, publicId: relayPoint.publicId })
    return sendResult(c, result, saved(c, "update.updated"), { input: dto })
  })
}
