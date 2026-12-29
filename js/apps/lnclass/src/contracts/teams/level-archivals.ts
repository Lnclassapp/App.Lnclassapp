import { z } from "zod"

/** Tout ce qui n'est pas le slug d'un niveau (absent, liste) répond 404, comme en Rails. */
export const LevelArchivalBody = z.object({ level: z.string().catch("") })
