import { expect, it } from "vitest"
import { railsClass } from "#server/jobs/job-class.ts"
import { loadJobs } from "#server/jobs/runner.ts"

/** L'horaire de config/recurring.yml. L'heure d'Abidjan est l'UTC. */
const RECURRING = {
  "Analytics::PurgePresencesJob": "40 1 * * *",
  "Analytics::RollupDailyCountsJob": "10 1 * * *",
  "Assessment::PurgeOrphanQuestionImagesJob": "50 3 * * *",
  "Classroom::PurgeStudyRoomResultsJob": "15 4 * * *",
  "Communication::DeliverPushNotificationsJob": "*/15 * * * *",
  "Communication::PublishScheduledMessagesJob": "*/5 * * * *",
  "Communication::PurgeOrphanArticleImagesJob": "30 3 * * *",
  "Communication::PurgePushDataJob": "0 5 * * *",
  "Crm::FailStaleGenerationsJob": "*/15 * * * *",
  "Health::PurgeSamplesJob": "45 5 * * *",
  "Identity::EraseAuditIpsJob": "30 4 * * *",
  "Identity::PurgeKnownDevicesJob": "30 5 * * *",
  "School::PurgeArchivedStaffJob": "0 4 * * *",
  "Shared::PurgeUnattachedBlobsJob": "0 3 * * *",
}

it("les tâches récurrentes gardent le nom de classe et l'horaire de Rails : l'écran Santé les cherche par ce nom", async () => {
  const jobs = await loadJobs()
  // Propre à Node (PORTAGE.md) : absente de config/recurring.yml.
  expect(Object.fromEntries(jobs.flatMap(({ name, cron }) => (cron ? [[railsClass(name), cron]] : [])))).toEqual({
    ...RECURRING,
    "Analytics::SendFactsToHqJob": "2-52/10 * * * *",
  })
})
