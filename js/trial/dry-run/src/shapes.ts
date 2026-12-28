import type { ClientBase } from "pg"

export type SessionCounts = { total: number; live: number; expected_shape: number }
export type PinCounts = { total: number; expected_shape: number /** bcrypt valable, coût autre que 12 */; other_cost: number }

/** « live » suit Entities::Identity::SessionLifetime : 30 jours sans activité, 12 heures pour l'équipe et la direction. */
export const countSessions = (client: ClientBase): Promise<SessionCounts> =>
  one<SessionCounts>(
    client,
    `select count(*)::int as total,
            count(*) filter (where live)::int as live,
            count(*) filter (where live and token_digest ~ '^[0-9a-f]{64}$')::int as expected_shape
     from (select s.token_digest,
                  s.last_seen_at > now() - interval '30 days'
                    and (u.role not in ('team', 'school_admin') or s.created_at > now() - interval '12 hours') as live
           from sessions s join users u on u.id = s.user_id) known`,
  )

export const countPins = (client: ClientBase): Promise<PinCounts> =>
  one<PinCounts>(
    client,
    `select count(*)::int as total,
            count(*) filter (where pin_digest ~ '^\\$2[aby]\\$12\\$[./A-Za-z0-9]{53}$')::int as expected_shape,
            count(*) filter (where pin_digest ~ '^\\$2[aby]\\$(0[4-9]|1[013-9])\\$[./A-Za-z0-9]{53}$')::int as other_cost
     from users`,
  )

export const one = async <Row extends object>(client: ClientBase, sql: string): Promise<Row> => {
  const { rows } = await client.query<Row>(sql)
  if (!rows[0]) throw new Error("aucune ligne")
  return rows[0]
}
