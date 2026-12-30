import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { readConfig } from "#server/config.ts"

const SECRETS = {
  DATABASE_URL: "postgresql://probe@127.0.0.1/none",
  SECRET_KEY_BASE: "probe",
  ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY: "probe",
  ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY: "probe",
  ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT: "probe",
}
const BUCKET = {
  BUCKET_ENDPOINT: "https://t3.storageapi.dev",
  BUCKET_NAME: "lnclass-probe",
  BUCKET_ACCESS_KEY_ID: "probe",
  BUCKET_SECRET_ACCESS_KEY: "probe",
}
const production = (env: Record<string, string | undefined> = {}) => readConfig({ NODE_ENV: "production", ...SECRETS, ...BUCKET, ...env })
const test = (env: Record<string, string> = {}) => readConfig({ NODE_ENV: "test", ...env })

describe("production", () => {
  it("un secret manquant arrête le démarrage, tous nommés ensemble, sans valeur", () => {
    expect(() => readConfig({ NODE_ENV: "production" })).toThrow(
      `Variables d'environnement manquantes : ${[...Object.keys(SECRETS), "BUCKET_ENDPOINT", "BUCKET_NAME", "BUCKET_ACCESS_KEY_ID", "BUCKET_SECRET_ACCESS_KEY"].join(", ")}`,
    )
    expect(() => production({ BUCKET_NAME: " " })).toThrow("BUCKET_NAME")
  })

  it("les hôtes viennent d'APP_HOSTS ; sans elle, localhost seul", () => {
    expect(production({ APP_HOSTS: "lnclass.app, www.lnclass.app" }).hosts).toEqual(["lnclass.app", "www.lnclass.app"])
    expect(production().hosts).toEqual(["localhost"])
  })

  it("les tâches restent à Rails tant que JOBS_ENABLED n'est pas « true »", () => {
    expect(production().jobs.enabled).toBe(false)
    expect(production({ JOBS_ENABLED: "1" }).jobs.enabled).toBe(false)
    expect(production({ JOBS_ENABLED: "true" }).jobs.enabled).toBe(true)
  })

  it("PUSH_DELIVERY_ENABLED se lit comme un booléen de Rails", () => {
    const enabled = (value?: string) => production({ PUSH_DELIVERY_ENABLED: value }).push.deliveryEnabled
    expect(["true", "1", "on", "yes"].map(enabled)).toEqual([true, true, true, true])
    expect([undefined, "", "0", "f", "false", "FALSE", "off"].map(enabled)).toEqual(Array(7).fill(false))
  })

  it("RAILS_ASSETS_PATH : absent par défaut", () => {
    expect(production().railsAssets).toBeNull()
    expect(production({ RAILS_ASSETS_PATH: "/rails/public/assets" }).railsAssets).toBe("/rails/public/assets")
  })

  it("HQ_URL et HQ_FACTS_SECRET vont ensemble, en https ; absents, aucun fait ne part", () => {
    const secret = "s".repeat(32)
    expect(production().hq).toBeNull()
    expect(production({ HQ_URL: "https://hq.test", HQ_FACTS_SECRET: secret }).hq).toEqual({ url: "https://hq.test", secret })
    expect(() => production({ HQ_URL: "https://hq.test" })).toThrow("vont ensemble")
    expect(() => production({ HQ_URL: "http://hq.test", HQ_FACTS_SECRET: secret })).toThrow("https")
    expect(() => production({ HQ_URL: "https://hq.test", HQ_FACTS_SECRET: "court" })).toThrow("32 caractères")
    const pullRequest = { PR_BASE_ENVIRONMENT: "develop", RAILWAY_ENVIRONMENT_NAME: "pr-1" }
    expect(production({ HQ_URL: "https://hq.test", HQ_FACTS_SECRET: secret, ...pullRequest }).hq).toBeNull()
  })

  it("HQ_FACTS_SECRET_FILE : le secret se lit dans le fichier de HQ ; illisible, l'envoi reste éteint et l'application démarre", () => {
    const path = join(mkdtempSync(join(tmpdir(), "hq-")), "HQ_FACTS_SECRET")
    const sending = (changes: NodeJS.ProcessEnv = {}) => {
      const { hq, hqRefusal } = production({ HQ_URL: "https://hq.test", HQ_FACTS_SECRET_FILE: path, ...changes })
      return { hq, hqRefusal }
    }
    expect(sending()).toEqual({ hq: null, hqRefusal: "fichier du secret illisible" })
    writeFileSync(path, "court\n")
    expect(sending()).toEqual({ hq: null, hqRefusal: "secret trop court" })
    writeFileSync(path, `${"f".repeat(32)}\n`)
    expect(sending()).toEqual({ hq: { url: "https://hq.test", secret: "f".repeat(32) }, hqRefusal: null })
    expect(sending({ HQ_URL: "" }), "sans adresse, rien ne part").toEqual({ hq: null, hqRefusal: null })
    expect(sending({ PR_BASE_ENVIRONMENT: "develop", RAILWAY_ENVIRONMENT_NAME: "pr-1" })).toEqual({ hq: null, hqRefusal: null })
    expect(() => sending({ HQ_URL: "http://hq.test" })).toThrow("https")
  })

  it("une valeur hors liste est refusée", () => {
    expect(() => production({ LOG_LEVEL: "verbose" })).toThrow("LOG_LEVEL")
    expect(() => production({ PORT: "abc" })).toThrow("PORT")
    expect(() => readConfig({ NODE_ENV: "staging" })).toThrow("NODE_ENV")
  })
})

describe("stockage", () => {
  const storage = (value: string | undefined, name = "Staging") =>
    production({ ACTIVE_STORAGE_SERVICE: value, RAILWAY_ENVIRONMENT_NAME: name, STORAGE_ROOT: "/data" }).storage

  it("sans réglage, le bucket de l'environnement", () => {
    for (const value of [undefined, "  "])
      expect(storage(value)).toMatchObject({
        service: "railway",
        bucket: { bucket: "lnclass-probe", endpoint: "https://t3.storageapi.dev" },
      })
    expect(storage(undefined, "production").service).toBe("railway")
  })
  it("un environnement d'essai peut garder ses fichiers sur son volume", () => {
    expect(storage("local", "Staging")).toMatchObject({ service: "local", root: "/data", bucket: null })
    expect(storage(" local ", "Develop").service).toBe("local")
  })
  it.each(["production", "Production", " production "])("« %s » refuse local : son conteneur ne garde aucun fichier", (name) => {
    expect(() => storage("local", name)).toThrow("refusé en production")
  })
  it("en production, local est accepté si un volume est déclaré par « 1 », comme dans Rails", () => {
    const local = (volume: string) =>
      production({
        ACTIVE_STORAGE_SERVICE: "local",
        ACTIVE_STORAGE_VOLUME: volume,
        RAILWAY_ENVIRONMENT_NAME: "production",
        STORAGE_ROOT: "/data",
      }).storage
    expect(local("1")).toMatchObject({ service: "local", root: "/data", bucket: null })
    for (const volume of ["", "0", "true", " 1"]) expect(() => local(volume), volume).toThrow("refusé en production")
  })
  it.each(["test", "amazon", "Local"])("tout autre service est refusé (%s)", (value) => expect(() => storage(value)).toThrow(value))
  it("les tests gardent leurs fichiers dans un dossier temporaire", () =>
    expect(test().storage).toMatchObject({ service: "test", bucket: null }))
})

describe("environnement de PR", () => {
  const isPr = (base: string | undefined, name: string | undefined) =>
    production({ PR_BASE_ENVIRONMENT: base, RAILWAY_ENVIRONMENT_NAME: name }).prGate !== null
  it.each([
    ["Develop", "lnclass-pr-276", true],
    ["Develop", " lnclass-pr-276 ", true],
    ["Develop", "Develop", false],
    [" Develop ", "Develop", false],
    [undefined, "lnclass-pr-276", false],
    ["", "lnclass-pr-276", false],
    ["  ", "lnclass-pr-276", false],
    ["Develop", undefined, false],
    ["Develop", " ", false],
  ] as const)("base %j, nom %j : %s", (base, name, expected) => expect(isPr(base, name)).toBe(expected))
  it("aucun par défaut ; le mot de passe vient de PR_ACCESS_PASSWORD", () => {
    expect(test().prGate).toBeNull()
    expect(production({ PR_BASE_ENVIRONMENT: "Develop", RAILWAY_ENVIRONMENT_NAME: "pr", PR_ACCESS_PASSWORD: "x" }).prGate).toEqual({
      password: "x",
    })
  })
})

describe("drapeaux des pilotes", () => {
  const FLAGS = { schoolSpaceEnabled: "SCHOOL_SPACE_ENABLED", teacherAnnouncementsEnabled: "TEACHER_ANNOUNCEMENTS_ENABLED" }
  const OFF = { schoolSpaceEnabled: false, teacherAnnouncementsEnabled: false }
  it("éteints par défaut ; chaque variable n'allume que le sien", () => {
    expect(test().pilotFlags).toEqual(OFF)
    for (const [flag, name] of Object.entries(FLAGS)) {
      for (const value of ["true", "1", "on", "TRUE"])
        expect(test({ [name]: value }).pilotFlags, `${name}=${value}`).toEqual({ ...OFF, [flag]: true })
      for (const value of ["false", "0", "", "off", "maybe"]) expect(test({ [name]: value }).pilotFlags, `${name}=${value}`).toEqual(OFF)
    }
  })
})

describe("aide (UDR-0128)", () => {
  // wa.me n'accepte que l'indicatif suivi du numéro, sans « + » ni zéro de tête.
  const NUMBER = /^(?:[1-9]\d{11,12})?$/
  it("un numéro : chiffres seuls, indicatif compris", () => {
    for (const { support } of [production(), test(), readConfig({ NODE_ENV: "development" })]) {
      expect(support.phone).toMatch(NUMBER)
      expect(support.whatsapp).toMatch(NUMBER)
    }
    for (const wrong of ["0225058425808", "0584258085"]) expect(wrong).not.toMatch(NUMBER)
    expect(test().support.whatsapp).not.toBe("")
  })
  it("les valeurs données par le porteur, sans délai de réponse inventé", () => {
    for (const { support } of [production(), readConfig({ NODE_ENV: "development" })])
      expect(support).toEqual({ whatsapp: "2250584258085", phone: "2250584258085", hours: "8h à 20h", whatsappReply: "" })
  })
})
