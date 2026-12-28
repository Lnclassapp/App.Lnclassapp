import type { TrialReport } from "@lnclass/trial-contract"
import { z } from "zod"

const count = z.number().int().min(0).max(1_000_000)
const duration = z.number().min(0).max(3_600_000)
const time = z
  .string()
  .max(40)
  .pipe(z.iso.datetime({ offset: true }))
const id = z.string().regex(/^[\w-]{1,64}$/)
// Imprimable seulement : ces textes s'affichent dans un terminal (src/reports.ts).
const text = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[\x20-\x7e]*$/)
const ids = z.array(id).max(2000)

const Report = z.strictObject({
  device_id: id,
  taken_at: time,
  device: z.strictObject({
    user_agent: text(500),
    memory_gb: z.number().min(0).max(1024).nullable(),
    cores: z.number().int().min(0).max(1024).nullable(),
    screen: text(40),
    standalone: z.boolean(),
  }),
  launches: z.array(z.strictObject({ ms: duration, offline: z.boolean(), from_worker: z.boolean(), at: time })).max(500),
  frames: z
    .array(
      z
        .strictObject({ gesture: z.enum(["scroll", "drag"]), frames: count, under_33ms: count, worst_ms: duration })
        .refine((run) => run.under_33ms <= run.frames),
    )
    .max(200),
  copies: z.strictObject({ kept: count, on_server: count, lost: ids, duplicated: ids, waiting: count }),
})

export const readReport = (body: unknown): TrialReport | null => Report.safeParse(body).data ?? null
