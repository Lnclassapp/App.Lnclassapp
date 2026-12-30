import { join } from "node:path"
import { type KeyGenerator, keyGenerator } from "@lnclass/rails-compat"

export type Environment = "production" | "development" | "test"
export type BucketConfig = {
  endpoint: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  region: string
  forcePathStyle: boolean
}
type AndroidApp = { packageName: string; storeUrl: string | null }

export type Config = {
  environment: Environment
  /** Rails.env.local? : développement et test. Hors de là, cookies Secure et HSTS. */
  local: boolean
  port: number
  logLevel: "debug" | "info" | "warn" | "error"
  database: { url: string; pool: number }
  secretKeyBase: string
  /** Les clés d'Active Record Encryption : celles que Rails lit dans ses credentials. */
  encryption: { primaryKey: string; deterministicKey: string; keyDerivationSalt: string }
  /** Hôtes servis ; tout autre reçoit 403. Vide : aucun contrôle (développement, test). */
  hosts: readonly string[]
  canonicalHost: string
  /** Seuls hôtes que les moteurs de recherche indexent (ADR-0074). */
  indexedHosts: readonly string[]
  storage: { service: "test" | "local" | "railway"; root: string; bucket: BucketConfig | null }
  /** Le dossier public/assets de Rails, relu après ceux de Node pendant la bascule ; null : aucun. */
  railsAssets: string | null
  jobs: { enabled: boolean; concurrency: number }
  push: { publicKey: string | null; privateKey: string | null; subject: string | null; deliveryEnabled: boolean }
  languageModels: { apiKey: string | null; modelText: string; modelAudio: string }
  /** L'application interne de l'équipe ; null : aucun fait ne part. */
  hq: { url: string; secret: string } | null
  pilotFlags: { schoolSpaceEnabled: boolean; teacherAnnouncementsEnabled: boolean }
  support: { whatsapp: string; phone: string; hours: string; whatsappReply: string }
  android: { apps: { student: AndroidApp; teacher: AndroidApp }; certFingerprints: readonly string[] }
  pwa: { themeColor: string; backgroundColor: string }
  /** RAILWAY_ENVIRONMENT_NAME, « production » en ligne : lu par la garde du second facteur et par le stockage. */
  deployment: string
  /** Un environnement de PR est fermé par un mot de passe ; null partout ailleurs (ADR-0108). */
  prGate: { password: string } | null
}

type Env = Readonly<Record<string, string | undefined>>
const text = (env: Env, name: string): string | null => env[name]?.trim() || null
const list = (env: Env, name: string): string[] =>
  (env[name] ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
const flag = (env: Env, name: string): boolean => ["true", "1", "on", "yes"].includes((env[name] ?? "").trim().toLowerCase())
/** ActiveModel::Type::Boolean : tout ce qui n'est ni vide ni l'une de ces écritures vaut vrai. */
const FALSE_VALUES = new Set(["0", "f", "F", "false", "FALSE", "off", "OFF"])
const truthy = (value: string | undefined): boolean => value !== undefined && value !== "" && !FALSE_VALUES.has(value)

const integer = (env: Env, name: string, fallback: number): number => {
  const raw = text(env, name)
  if (raw === null) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} : nombre attendu`)
  return value
}

/** Valeurs fixes et publiques, seulement pour le développement et les tests : jamais lues ailleurs. */
const LOCAL_SECRETS: Record<"development" | "test", Record<string, string>> = {
  development: {
    DATABASE_URL: "postgresql://trial:trial@127.0.0.1:5432/lnclass_js_development",
    SECRET_KEY_BASE: "development-secret-key-base-lnclass-000000000000",
    ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY: "development-primary-key-lnclass-00",
    ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY: "development-deterministic-key-lnc",
    ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT: "development-key-derivation-salt-0",
  },
  test: {
    DATABASE_URL: "postgresql://trial:trial@127.0.0.1:5432/lnclass_js_test",
    SECRET_KEY_BASE: "test-secret-key-base-lnclass-00000000000000000000",
    ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY: "test-primary-key-lnclass-000000000",
    ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY: "test-deterministic-key-lnclass-000",
    ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT: "test-key-derivation-salt-lnclass-0",
  },
}

// config/support.yml : des numéros publics, affichés dans la carte d'aide.
const SUPPORT = { whatsapp: "2250584258085", phone: "2250584258085", hours: "8h à 20h", whatsappReply: "" }
const TEST_SUPPORT = {
  whatsapp: "2250700000000",
  phone: "2250700000001",
  hours: "Lun.–ven., 08:00–18:00",
  whatsappReply: "Réponse en moins d'une heure",
}

/** Lit et contrôle toutes les variables d'environnement. Les secrets absents hors local arrêtent le démarrage, nommés tous à la fois. */
export function readConfig(env: Env): Config {
  const environment = environmentOf(env)
  const local = environment !== "production"
  const missing: string[] = []
  const secret = (name: string): string => {
    const value = text(env, name) ?? (local ? LOCAL_SECRETS[environment === "test" ? "test" : "development"][name] : undefined)
    if (value === undefined) missing.push(name)
    return value ?? ""
  }
  const canonicalHost = text(env, "CANONICAL_HOST") ?? "lnclass.com"
  const config: Config = {
    environment,
    local,
    port: integer(env, "PORT", 3000),
    logLevel: logLevelOf(env),
    database: { url: secret("DATABASE_URL"), pool: integer(env, "DATABASE_POOL", 10) },
    secretKeyBase: secret("SECRET_KEY_BASE"),
    encryption: {
      primaryKey: secret("ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY"),
      deterministicKey: secret("ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY"),
      keyDerivationSalt: secret("ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT"),
    },
    railsAssets: text(env, "RAILS_ASSETS_PATH"),
    hosts: local ? list(env, "APP_HOSTS") : list(env, "APP_HOSTS").length > 0 ? list(env, "APP_HOSTS") : ["localhost"],
    canonicalHost,
    indexedHosts: ["lnclass.com", "www.lnclass.com"],
    storage: storageOf(env, environment, secret),
    jobs: { enabled: env.JOBS_ENABLED === "true", concurrency: integer(env, "JOB_CONCURRENCY", 1) },
    push: {
      publicKey: text(env, "VAPID_PUBLIC_KEY"),
      privateKey: text(env, "VAPID_PRIVATE_KEY"),
      subject: text(env, "VAPID_SUBJECT"),
      deliveryEnabled: truthy(env.PUSH_DELIVERY_ENABLED),
    },
    languageModels: {
      apiKey: text(env, "OPENROUTER_API_KEY"),
      modelText: text(env, "OPENROUTER_MODEL_TEXT") ?? "deepseek/deepseek-chat",
      modelAudio: text(env, "OPENROUTER_MODEL_AUDIO") ?? "google/gemini-2.5-flash",
    },
    hq: hqOf(env, local),
    pilotFlags: {
      schoolSpaceEnabled: flag(env, "SCHOOL_SPACE_ENABLED"),
      teacherAnnouncementsEnabled: flag(env, "TEACHER_ANNOUNCEMENTS_ENABLED"),
    },
    support: environment === "test" ? TEST_SUPPORT : SUPPORT,
    android: {
      apps: {
        student: {
          packageName: text(env, "ANDROID_PACKAGE_NAME") ?? "com.lnclass.student",
          storeUrl: text(env, "ANDROID_STUDENT_STORE_URL"),
        },
        teacher: {
          packageName: text(env, "ANDROID_TEACHER_PACKAGE_NAME") ?? "com.lnclass.teacher",
          storeUrl: text(env, "ANDROID_TEACHER_STORE_URL"),
        },
      },
      certFingerprints: list(env, "ANDROID_CERT_FINGERPRINTS"),
    },
    pwa: { themeColor: "#0861e1", backgroundColor: "#ffffff" },
    deployment: text(env, "RAILWAY_ENVIRONMENT_NAME") ?? "",
    prGate: isPrEnvironment(env) ? { password: env.PR_ACCESS_PASSWORD ?? "" } : null,
  }
  if (missing.length > 0) throw new Error(`Variables d'environnement manquantes : ${missing.join(", ")}`)
  return config
}

function environmentOf(env: Env): Environment {
  const name = env.NODE_ENV ?? "development"
  if (name === "production" || name === "development" || name === "test") return name
  throw new Error(`NODE_ENV=${name} : production, development ou test attendu`)
}

function logLevelOf(env: Env): Config["logLevel"] {
  const level = text(env, "LOG_LEVEL") ?? text(env, "RAILS_LOG_LEVEL") ?? "info"
  if (level === "debug" || level === "info" || level === "warn" || level === "error") return level
  throw new Error(`LOG_LEVEL=${level} : debug, info, warn ou error attendu`)
}

/** PR_BASE_ENVIRONMENT posé, et différent du nom de l'environnement : seulement un environnement de PR. */
function isPrEnvironment(env: Env): boolean {
  const base = text(env, "PR_BASE_ENVIRONMENT")
  const name = text(env, "RAILWAY_ENVIRONMENT_NAME")
  return base !== null && name !== null && name !== base
}

/** Les deux réglages ou aucun. Des noms et des numéros passent : https, sauf en local. Un environnement de PR n'envoie rien. */
function hqOf(env: Env, local: boolean): Config["hq"] {
  const [url, secret] = [text(env, "HQ_URL"), text(env, "HQ_FACTS_SECRET")]
  if ((url === null && secret === null) || isPrEnvironment(env)) return null
  if (url === null || secret === null) throw new Error("HQ_URL et HQ_FACTS_SECRET vont ensemble")
  if (!URL.canParse(url) || (new URL(url).protocol !== "https:" && !local)) throw new Error("HQ_URL : adresse https attendue")
  if (secret.length < 32) throw new Error("HQ_FACTS_SECRET : 32 caractères au moins")
  return { url, secret }
}

/** config/storage_service.rb : le bucket (« railway ») en production, un dossier (« local ») ailleurs. */
function storageOf(env: Env, environment: Environment, secret: (name: string) => string): Config["storage"] {
  const repository = join(import.meta.dirname, "../../../../..")
  if (environment === "test")
    return { service: "test", root: text(env, "STORAGE_ROOT") ?? join(repository, "tmp/storage-js"), bucket: null }
  if (environment === "development")
    return { service: "local", root: text(env, "STORAGE_ROOT") ?? join(repository, "storage"), bucket: null }
  const name = text(env, "ACTIVE_STORAGE_SERVICE") ?? "railway"
  if (name !== "railway" && name !== "local") throw new Error(`ACTIVE_STORAGE_SERVICE=${name} : railway ou local attendu`)
  // Le conteneur de production ne garde aucun fichier (F-25), sauf volume déclaré : la règle de config/storage_service.rb.
  const production = text(env, "RAILWAY_ENVIRONMENT_NAME")?.toLowerCase() === "production"
  if (name === "local" && production && env.ACTIVE_STORAGE_VOLUME !== "1")
    throw new Error("ACTIVE_STORAGE_SERVICE=local refusé en production sans ACTIVE_STORAGE_VOLUME=1 (F-25)")
  if (name === "local") return { service: "local", root: secret("STORAGE_ROOT"), bucket: null }
  return {
    service: "railway",
    root: "",
    bucket: {
      endpoint: secret("BUCKET_ENDPOINT"),
      bucket: secret("BUCKET_NAME"),
      accessKeyId: secret("BUCKET_ACCESS_KEY_ID"),
      secretAccessKey: secret("BUCKET_SECRET_ACCESS_KEY"),
      region: text(env, "BUCKET_REGION") ?? "auto",
      forcePathStyle: env.BUCKET_FORCE_PATH_STYLE === "true",
    },
  }
}

let current: Config | null = null
let generator: KeyGenerator | null = null

/** La configuration du processus, lue une fois. */
export function config(): Config {
  current ??= readConfig(process.env)
  return current
}

/** Pour main.ts et pour un test qui change un réglage ; null : relire process.env. */
export function configure(next: Config | null): void {
  current = next
  generator = null
}

/** Rails.application.key_generator : toutes les clés dérivées de SECRET_KEY_BASE. */
export function keys(): KeyGenerator {
  generator ??= keyGenerator(config().secretKeyBase)
  return generator
}

/** KnownDeviceCookie#secret_digest_key : le digest_key: des use cases d'identité (jetons de session, d'appareil, d'invitation). */
export const secretDigestKey = (): Buffer => keys().generateKey("lnclass-secrets")
