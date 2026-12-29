import { z } from "zod"

/** « Archiver le niveau ». Tout ce qui n'est pas le slug d'un niveau (absent, liste) répond 404, comme en Rails. */
export const LevelArchivalBody = z.object({ level: z.unknown().optional() })
