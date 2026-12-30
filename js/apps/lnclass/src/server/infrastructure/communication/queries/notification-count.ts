import { sql } from "@lnclass/db"

/**
 * Des lignes de push_deliveries au nombre de notifications reçues : les exercices annoncés ensemble ont une ligne chacun, au même
 * instant, pour une seule notification.
 */
export const notificationCount = () =>
  sql<number>`COUNT(*) FILTER (WHERE motive <> 'assignment_new')
    + COUNT(DISTINCT (user_id, sent_at)) FILTER (WHERE motive = 'assignment_new')`
