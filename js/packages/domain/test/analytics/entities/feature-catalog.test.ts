import { expect, test } from "vitest"
import { Event } from "../../../src/analytics/entities/event.ts"
import { Feature } from "../../../src/analytics/entities/feature.ts"
import { FeatureCatalog } from "../../../src/analytics/entities/feature-catalog.ts"

test("chaque fonctionnalité a au moins un événement du journal, aucun événement n'en sert deux", () => {
  expect(Object.keys(FeatureCatalog.EVENTS)).toEqual(Feature.ALL)
  for (const events of Object.values(FeatureCatalog.EVENTS)) expect(events).not.toEqual([])
  const all = Object.values(FeatureCatalog.EVENTS).flat()
  expect(new Set(all).size).toBe(all.length)
  expect(all.filter((name) => !Event.NAMES.includes(name))).toEqual([])
})

test.each([
  ["assignment_created", "assignments"],
  ["followup_viewed", "assignments"],
  ["exercise_completed", "practice"],
  ["revision_sheet_opened", "revision_sheets"],
  ["study_room_joined", "study_rooms"],
  ["offline_copy_synced", "offline_copies"],
  ["push_opened", "notifications"],
  ["announcement_viewed", "announcements"],
  ["login_succeeded", null],
  [null, null],
  ["constructor", null],
])("l'événement %j est un usage de %j", (name, feature) => {
  expect(FeatureCatalog.featureFor(name)).toBe(feature)
})

test("un signalement, une désinscription et un envoi du système ne sont pas un usage", () => {
  expect(["study_room_reported", "push_opted_out", "push_sent"].map(FeatureCatalog.featureFor)).toEqual([null, null, null])
})

test("les événements d'une fonctionnalité, une inconnue est une faute", () => {
  expect(FeatureCatalog.eventsFor("offline_copies")).toEqual(["offline_copy_downloaded", "offline_copy_synced"])
  expect(() => FeatureCatalog.eventsFor("billing" as Feature)).toThrow(/billing/)
})
