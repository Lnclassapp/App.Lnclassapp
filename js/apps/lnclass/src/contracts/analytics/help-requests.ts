import type { RecordBehavior } from "@lnclass/domain/analytics/use-cases/record-behavior"
import { z } from "zod"
import { LooseText } from "./loose-text.ts"

/** L'écran d'où l'on demande de l'aide : un nom d'une liste fermée, jamais une adresse. */
export type HelpScreen = (typeof RecordBehavior.HELP_SCREENS)[number]
export type HelpRequestInput = { screen: HelpScreen }

export const HelpRequestBody = z.object({ screen: LooseText })
