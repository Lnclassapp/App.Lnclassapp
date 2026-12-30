import { activeRecordEncryption } from "@lnclass/rails-compat"
import pg from "pg"
import { readDevices, readStudyRooms, readWeeklyStudents } from "./readings.ts"
import { DryRunError, errorCode, type Report, type Step } from "./report.ts"
import { checkCards, checkTotp } from "./secrets.ts"
import { readSettings } from "./settings.ts"
import { countPins, countSessions } from "./shapes.ts"

/** Garde-fou : la copie jetable porte ce nom, jamais la base de production. */
const COPY_NAME = /^essai_a_blanc/

export const run = async (env: NodeJS.ProcessEnv): Promise<Report> => {
  let step: Step = "settings"
  let client: pg.Client | undefined
  try {
    const { databaseUrl, secrets } = readSettings(env)
    const ciphers = activeRecordEncryption(secrets)
    step = "connection"
    client = new pg.Client({
      connectionString: databaseUrl,
      options: "-c default_transaction_read_only=on -c statement_timeout=60000 -c timezone=UTC",
    })
    await client.connect()
    const { rows } = await client.query<{ name: string }>("select current_database() as name")
    if (!COPY_NAME.test(rows[0]?.name ?? "")) throw new DryRunError("NOT_A_COPY")
    await client.query("begin transaction isolation level repeatable read read only")

    step = "cards"
    const cards = await checkCards(client, ciphers.deterministic)
    step = "totp"
    const totp = await checkTotp(client, ciphers.randomized)
    step = "sessions"
    const sessions = await countSessions(client)
    step = "pins"
    const pins = await countPins(client)
    step = "readings"
    const readings = {
      weekly_students: await readWeeklyStudents(client),
      study_rooms: await readStudyRooms(client),
      student_devices: await readDevices(client),
    }

    const complete =
      cards.expected_shape === cards.total &&
      cards.same_ciphertext === cards.total &&
      totp.expected_shape === totp.total &&
      sessions.expected_shape === sessions.live &&
      pins.expected_shape + pins.other_cost === pins.total
    const empty = cards.total + totp.total === 0 || pins.total === 0
    return { status: !complete ? "unreadable" : empty ? "nothing_to_check" : "ok", cards, totp, sessions, pins, readings }
  } catch (error) {
    return { status: "error", step, code: errorCode(error) }
  } finally {
    await client?.end().catch(() => undefined) // le rapport est déjà fait, la fermeture n'y change rien
  }
}
