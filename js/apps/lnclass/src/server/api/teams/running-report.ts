import { t } from "#i18n/server.ts"
import type { AppContext } from "#server/http/env.ts"
import { ImportReportsQuery } from "#server/infrastructure/catalog/queries/import-reports-query.ts"

export const reportPath = (publicId: string): string => `/teams/imports/${publicId}`

/**
 * Un traitement de ce genre tourne déjà : son rapport, avec une notification. Une seule à la fois par genre (index partiel) :
 * aucun ne peut naître après lui, c'est le plus récent.
 */
export async function toRunningReport(c: AppContext, kind: string, { title, message }: { title: string; message: string }) {
  const [running] = await new ImportReportsQuery().call({ kind, limit: 1 })
  if (!running) throw new Error(`aucun rapport « ${kind} » en cours`)
  return c.json({ redirect: reportPath(running.publicId), flash: { kind: "info", title: t(title), message: t(message) } })
}
