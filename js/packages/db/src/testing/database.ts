import { createHash, randomBytes } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"
import { onTestFinished, TestRunner } from "vitest"
import { closeDatabase, configureDatabase, rollbackAfter } from "../database.ts"

const SERVER = process.env.TEST_DATABASE_SERVER ?? "postgresql://trial:trial@127.0.0.1:5432"
const LOCK = 4_242_001

async function admin<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: `${SERVER}/postgres` })
  await client.connect()
  try {
    return await work(client)
  } finally {
    await client.end()
  }
}

/** Un modèle par version du schéma : le schéma n'est chargé qu'une fois, chaque fichier de test en prend une copie. */
async function template(client: pg.Client): Promise<string> {
  const schema = readFileSync(join(import.meta.dirname, "../generated/schema.sql"), "utf8")
  const name = `lnclass_js_template_${createHash("sha256").update(schema).digest("hex").slice(0, 10)}`
  const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name])
  if (rowCount) return name
  const building = `${name}_${randomBytes(4).toString("hex")}`
  await client.query(`CREATE DATABASE ${building} TEMPLATE template0`)
  const loader = new pg.Client({ connectionString: `${SERVER}/${building}` })
  await loader.connect()
  await loader.query(schema)
  await loader.end()
  await client.query(`ALTER DATABASE ${building} RENAME TO ${name}`)
  return name
}

/** Un nettoyage automatique de PostgreSQL peut occuper la base un instant : lui seul ne se laisse pas interrompre, on réessaie. */
async function dropDatabase(name: string, attempts = 20): Promise<void> {
  try {
    await admin((client) => client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`))
  } catch (error) {
    if (attempts <= 1 || !/permission denied to terminate process|being accessed/.test(String(error))) throw error
    await new Promise((resolve) => setTimeout(resolve, 250))
    await dropDatabase(name, attempts - 1)
  }
}

/** Base neuve et vide pour un fichier de test. À appeler dans beforeAll ; la fonction rendue s'appelle dans afterAll. */
export async function useTestDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `lnclass_js_test_${randomBytes(6).toString("hex")}`
  await admin(async (client) => {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK])
    await client.query(`CREATE DATABASE ${name} TEMPLATE ${await template(client)}`)
  })
  const url = `${SERVER}/${name}`
  configureDatabase(url, { max: 5 })
  return {
    url,
    drop: async () => {
      await closeDatabase()
      await dropDatabase(name)
    },
  }
}

/**
 * Enveloppe d'un test : tout ce qu'il écrit est annulé à la fin. Pour un test de concurrence, ne pas l'utiliser.
 * Rend une fonction : `it(titre, inRollback(…))`. Fabriquée dans un test sans être appelée, elle ferait passer un test vide : il échoue.
 */
export function inRollback(test: () => Promise<void>): () => Promise<void> {
  let called = false
  if (TestRunner.getCurrentTest())
    onTestFinished(() => {
      if (!called) throw new Error("inRollback(…) jamais appelé : écrire it(titre, inRollback(…)), sans « () => » devant")
    })
  return () => {
    called = true
    return rollbackAfter(test)
  }
}
