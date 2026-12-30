import { z } from "zod"

/** Les séries envoyées, d'habitude une seule. Une série absente n'est trouvée nulle part : 404, comme en Rails, qui lit aussi une liste. */
export const LevelSeriesBody = z.object({
  series_slug: z
    .union([
      z.string().transform((slug) => [slug]),
      z.array(z.unknown()).transform((slugs) => slugs.filter((slug) => typeof slug === "string")),
    ])
    .default([])
    .catch([]),
})
