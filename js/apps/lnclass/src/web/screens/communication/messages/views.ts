import { lazyRouteComponent } from "@tanstack/react-router"
import type { AnnouncementCarousel } from "#contracts/communication/inboxes.ts"

/** La bande des annonces des accueils : sans annonce, le téléphone ne la télécharge pas ; le `loader` l'attend, comme `courses/views.ts`. */
export const Carousel = lazyRouteComponent(() => import("./carousel.tsx"), "Carousel")

export async function withCarousel<Home extends { announcements: AnnouncementCarousel }>(home: Home): Promise<Home> {
  if (home.announcements.anyReadable) await Carousel.preload?.()
  return home
}
