import { connect, DEFAULT_DATABASE_URL } from "./infrastructure/database.ts"
import { reportRepository } from "./infrastructure/reports.ts"
import { reportTables } from "./report-table.ts"

const db = connect(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL, (error) => {
  throw error
})
try {
  console.log(reportTables(await reportRepository(db).all()))
} finally {
  await db.destroy()
}
