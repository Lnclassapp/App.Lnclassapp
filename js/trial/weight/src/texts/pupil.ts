import common from "../../.generated/texts/common.ts"
import { addTexts } from "./catalog.ts"

export { list, t } from "./catalog.ts"

addTexts(common)

/** Les textes propres à une page, chargés avec elle. */
export const PAGES: [path: RegExp, load: () => Promise<void>][] = [
  [/^\/$/, async () => addTexts((await import("../../.generated/texts/home.ts")).default)],
  [/^\/exercices\//, async () => addTexts((await import("../../.generated/texts/exercise.ts")).default)],
]
