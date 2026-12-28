import { z } from "zod"

export const LevelArchivalBody = z.object({ level: z.string().default("") })
