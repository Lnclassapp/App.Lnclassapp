import { lazyRouteComponent } from "@tanstack/react-router"
import type { StudentHomeModel } from "#contracts/classroom/student-homes.ts"
import { withCarousel } from "../../communication/messages/views.ts"

/** Seulement pour l'élève sans classe ; le `loader` l'attend, comme `courses/views.ts`. */
export const ChooseClass = lazyRouteComponent(() => import("./choose-class.tsx"), "ChooseClass")

export async function withHomeParts(home: StudentHomeModel): Promise<StudentHomeModel> {
  await Promise.all([withCarousel(home), !home.home && ChooseClass.preload?.()])
  return home
}
