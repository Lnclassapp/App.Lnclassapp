import { z } from "zod"
import { someField } from "../some-field.ts"
import type { CashboxRelayModel } from "./cashboxes.ts"

export type RelayPointRowModel = {
  publicId: string
  name: string
  location: string
  phone: string
  active: boolean
  schoolsCount: number
}
export type RelayPointsModel = { relayPoints: RelayPointRowModel[] }

export type RelayPointModel = {
  publicId: string
  name: string
  location: string
  phone: string
  active: boolean
  schoolNames: string[]
  cashbox: Omit<CashboxRelayModel, "publicId" | "name">
  remittances: { publicId: string; receivedOn: string; amountXof: number; reference: string | null; reason: string | null }[]
  batches: { publicId: string; createdOn: string; quantity: number; unitPriceXof: number }[]
}

export type RelayPointValues = {
  name: string | null
  location: string | null
  phone: string | null
  active: "1" | "0"
  school_ids: string[]
}
/** Les écoles à cocher, [« Nom (DRENA) », public_id]. */
export type SchoolChoice = [label: string, publicId: string]
export type NewRelayPointModel = { values: RelayPointValues; schoolChoices: SchoolChoice[] }
export type EditRelayPointModel = NewRelayPointModel & { publicId: string }

const text = z.string().optional()
export const RelayPointBody = someField(
  z.object({ name: text, location: text, phone: text, active: text, school_ids: z.array(z.string()).optional() }),
)
