// biome-ignore-all lint/suspicious/noTemplateCurlyInString: la syntaxe des variables de Docker et du shell.
import { spawnSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { isAlias, isMap, isScalar, parse, parseDocument, visit } from "yaml"
import { ROOT, read, tracked } from "../src/repository.ts"

type Service = {
  image?: string
  profiles?: string[]
  deploy?: { replicas?: string }
  environment?: Record<string, string | null>
  env_file?: unknown
  volumes?: string[]
  depends_on?: string[] | Record<string, { condition: string }>
  networks?: Record<string, { aliases?: string[] }>
  entrypoint?: string[]
  command?: string[]
  tmpfs?: string[]
  mem_limit?: string
  memswap_limit?: string
  restart?: string
  pull_policy?: string
  oom_score_adj?: number
  read_only?: boolean
  cap_drop?: string[]
  cap_add?: string[]
}

type Compose = {
  name?: string
  services: Record<string, Service>
  volumes?: Record<string, { name?: string; external?: unknown } | null>
  networks?: Record<string, unknown>
}

// « merge » : sans lui, « <<: » resterait une clé et ses valeurs seraient invisibles.
const load = (file: string) => parse(read(`deploy/hostinger/${file}`), { merge: true }) as Compose
const production = load("compose.yaml")

function service(of: Compose, name: string): Service {
  const found = of.services[name]
  if (!found) throw new Error(`pas de service ${name}`)
  return found
}

const waitsFor = ({ depends_on = [] }: Service) => (Array.isArray(depends_on) ? depends_on : Object.keys(depends_on))
const namesWhere = (of: Compose, test: (one: Service) => boolean) =>
  Object.entries(of.services).flatMap(([name, one]) => (test(one) ? [name] : []))
/** Les variables que Docker remplace dans le fichier ; « $${ » reste au shell. */
const variables = (text: string) => [...new Set([...text.matchAll(/(?<!\$)\$\{(\w+)/g)].map(([, name]) => name))].sort()

const KEYS = ["NODE_SECRET_KEY_BASE", "NODE_PRIMARY_KEY", "NODE_DETERMINISTIC_KEY", "NODE_KEY_DERIVATION_SALT"]
const COMPLETED = { condition: "service_completed_successfully" }

describe("Node à côté de Rails en production", () => {
  const { services } = production
  const app = service(production, "app")
  const node = service(production, "node")
  const role = service(production, "node-role")
  const before = service(production, "avant-node")
  const dockerfile = read("js/apps/lnclass/Dockerfile")

  it("sans réglage : Rails sert, Node est absent et rien ne l'attend", () => {
    expect([node, role, before].map((one) => one.profiles)).toEqual([["node"], ["node"], ["node"]])
    expect(node.deploy?.replicas).toBe("${NODE_REPLICAS:-0}")
    expect(node.environment?.JOB_CONCURRENCY).toBe("${NODE_JOBS:-0}")
    expect(service(production, "caddy").environment?.SERVED_BY).toBe("${SERVED_BY:-rails}")
    const others = Object.entries(services).filter(([, one]) => !one.profiles?.includes("node"))
    expect(others.map(([name]) => name)).toEqual(["secrets", "db", "app", "caddy", "backup"])
    expect(others.flatMap(([, one]) => waitsFor(one)).filter((name) => name.includes("node"))).toEqual([])
  })

  it("une variable de Node absente ne bloque jamais Rails", () => {
    expect(JSON.stringify([node, role])).not.toMatch(/\$\{\w+:?\?/)
  })

  it("Node ne reçoit ni le .env entier, ni la clé maîtresse, ni le mot de passe du propriétaire de la base", () => {
    expect([node.env_file, role.env_file, role.environment]).toEqual([undefined, undefined, undefined])
    expect(JSON.stringify(node)).not.toMatch(/MASTER_KEY|db_password|secrets:\/secrets/)
    expect(node.volumes).toEqual(["node_secrets:/node-secrets:ro", "storage:/storage", "rails_assets:/rails-assets:ro", "hq:/hq:ro"])
    expect(dockerfile).toContain("postgresql://lnclass_js:")
    expect(dockerfile).not.toMatch(/^(ARG|ENV) .*(KEY|SECRET|TOKEN|PASSWORD)/m)
  })

  it("Node est borné, n'écrit pas dans son image, et sa santé est /up", () => {
    expect([node.mem_limit, node.read_only, node.cap_drop]).toEqual(["768m", true, ["ALL"]])
    expect(dockerfile).toMatch(/^HEALTHCHECK .*\n.*127\.0\.0\.1:8080\/up/m)
    expect(dockerfile.match(/^USER .*$/gm)).toEqual(["USER 1000:1000"])
  })

  it("la version de Node est la même partout", () => {
    const version = `ARG NODE_VERSION=${read("js/.node-version").trim()}`

    expect(dockerfile.match(/^ARG NODE_VERSION=.*$/gm)).toEqual([version])
    expect(read("js/trial/rehearsal/Dockerfile").match(/^ARG NODE_VERSION=.*$/gm)).toEqual([version])
  })

  it("une bascule ne redémarre pas Rails", () => {
    const blank = Object.entries(app.environment ?? {}).flatMap(([name, value]) => (value === "" ? [name] : []))

    expect(blank.sort()).toEqual(
      ["CADDYFILE", "COMPOSE_PROFILES", "HQ_EXTERNAL", "HQ_URL", "HQ_VOLUME", "NODE_JOBS", "NODE_REPLICAS", "NODE_REVISION"]
        .concat(["RAILS_REPLICAS", "SERVED_BY", ...KEYS])
        .sort(),
    )
  })

  it("le secret de HQ n'est lu que par Node, dans son volume, et n'est jamais une variable", () => {
    expect(production.volumes?.hq).toEqual({ name: "${HQ_VOLUME:-lnclass_hq}", external: "${HQ_EXTERNAL:-false}" })
    expect(node.environment?.HQ_FACTS_SECRET_FILE).toBe("/hq/HQ_FACTS_SECRET")
    expect(namesWhere(production, (one) => (one.volumes ?? []).some((volume) => volume.startsWith("hq:")))).toEqual(["node"])
    expect(namesWhere(production, (one) => "HQ_FACTS_SECRET" in (one.environment ?? {}))).toEqual([])
  })

  it("chaque variable que lit config.ts est transmise, ou a une raison de ne pas l'être", () => {
    // Un autre stockage ou environnement, les valeurs de l'image (Dockerfile), et ce qu'aucune production ne règle.
    // HQ_FACTS_SECRET : lu dans son fichier. F, FALSE et OFF sont des valeurs.
    const absent = [
      "ACTIVE_STORAGE_SERVICE",
      "DATABASE_URL",
      "HQ_FACTS_SECRET",
      "JOBS_ENABLED",
      "NODE_ENV",
      "PORT",
      "PR_ACCESS_PASSWORD",
    ].concat(["PR_BASE_ENVIRONMENT", "STORAGE_ROOT", "F", "FALSE", "OFF"])
    const config = read("js/apps/lnclass/src/server/config.ts")
    const names = new Set(
      [...config.matchAll(/(?:"|\benv\.)([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*)(?![\p{L}\d_])/gu)].map(([, name]) => name ?? ""),
    )
    const expected = [...names].filter((name) => !name.startsWith("BUCKET_") && !absent.includes(name))

    expect(expected.length).toBeGreaterThan(20)
    expect(expected.filter((name) => !(name in (node.environment ?? {})))).toEqual([])
  })

  it("Rails tourne sauf si RAILS_REPLICAS dit 0, et aucun service ne l'attend", () => {
    expect(app.deploy?.replicas).toBe("${RAILS_REPLICAS:-${APP_REPLICAS:-1}}")
    expect(namesWhere(production, (one) => waitsFor(one).includes("app"))).toEqual([])
  })

  it("avant Node, l'image de Rails vérifie les clés et copie ses fichiers, puis le rôle de la base, puis Node", () => {
    expect([before.image, before.entrypoint]).toEqual([app.image, app.entrypoint])
    expect(before.command).toEqual(["./bin/rails", "runner", "script/hostinger/avant_node.rb"])
    expect(before.restart).toBe("no")
    expect(role.depends_on).toEqual({ "avant-node": COMPLETED })
    expect(node.depends_on).toEqual({ "node-role": COMPLETED })
    expect(before.volumes).toContain("rails_assets:/rails-assets")
    expect(node.environment?.RAILS_ASSETS_PATH).toBe("/rails-assets")
    expect(Object.keys(production.volumes ?? {})).toContain("rails_assets")
  })

  it("avant-node reçoit tout ce que son script lit, et ne prépare pas la base de lui-même", () => {
    const script = read("script/hostinger/avant_node.rb")
    const names = [...new Set([...script.matchAll(/"((?:NODE|RAILS)_[A-Z_]+)"/g)].map(([, name]) => name ?? ""))]

    expect(names.sort()).toEqual([...KEYS, "NODE_REPLICAS", "RAILS_REPLICAS"].sort())
    // Sans valeur : celle du .env, que le script compare aux clés de Rails.
    expect(before.environment).toMatchObject(Object.fromEntries(KEYS.map((name) => [name, null])))
    expect(before.environment).toMatchObject({
      PREPARE_DATABASE: "",
      RAILS_REPLICAS: "${RAILS_REPLICAS:-}",
      NODE_REPLICAS: "${NODE_REPLICAS:-0}",
    })
  })
})

describe("Caddy", () => {
  const caddyfile = read("deploy/hostinger/Caddyfile")

  it("envoie la production vers le côté qui sert, et chaque site de test vers le sien", () => {
    expect([...caddyfile.matchAll(/import vers (\S+)/g)].map(([, target]) => target).sort()).toEqual([
      "develop-app:8080",
      "prod-{$SERVED_BY}:8080",
      "staging-app:8080",
    ])
    expect(service(production, "app").networks?.default?.aliases).toContain("prod-rails")
    expect(service(production, "node").networks?.default?.aliases).toEqual(["prod-node"])
  })

  // Sans l'attente, chaque redémarrage est une page d'erreur ; Caddy 2.10 perd les formulaires qui attendent.
  it("fait patienter les demandes pendant un redémarrage, avec une version qui ne perd pas les formulaires", () => {
    const [name, version = ""] = (service(production, "caddy").image ?? "").split(":")

    expect(/^\(vers\) \{.*?^\}/ms.exec(caddyfile)?.[0]).toMatch(/^ +lb_try_duration 15s$/m)
    expect(caddyfile).toMatch(/^ {2}grace_period 3s$/m)
    expect(name).toBe("caddy")
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(version.localeCompare("2.11.4", "en", { numeric: true })).toBeGreaterThanOrEqual(0)
  })
})

describe("le démarrage de Rails", () => {
  const entrypoint = read("bin/docker-entrypoint")
  const script = (of: Compose) => service(of, "app").entrypoint?.[2] ?? ""

  it("la production prépare et sème sa base avant de servir, rien en tâche de fond", () => {
    expect(service(production, "app").environment?.PREPARE_DATABASE).toBe("1")
    expect(script(production).endsWith('exec /rails/bin/docker-entrypoint "$$@"')).toBe(true)
    expect(script(production)).not.toMatch(/db:seed|db:prepare|curl|démarrage|\)\s*&\s/)
    expect(entrypoint).toContain('if [ "${PREPARE_DATABASE}" == "1" ]; then\n  ./bin/rails db:prepare db:seed\nfi')
  })

  describe("Develop et Staging, joué pour de vrai", () => {
    let dir: string
    const fake = (path: string, body: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), body)
      chmodSync(join(dir, path), 0o755)
    }

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "demarrage-"))
    })
    afterEach(() => rmSync(dir, { recursive: true, force: true }))

    it("préparent la base une fois, servent, puis sèment en tâche de fond quand /up répond", { timeout: 30_000 }, () => {
      const log = join(dir, "log")
      fake("secrets/db_password", "secret")
      fake("bin/rails", `#!/bin/sh\necho "rails $*" >> ${log}; [ "$1" = db:seed ] && touch ${dir}/seeded; exit 0\n`)
      fake(
        "bin/thrust",
        `#!/bin/sh\necho server >> ${log}; touch ${dir}/up; i=0
while [ ! -f ${dir}/seeded ] && [ $i -lt 50 ]; do /bin/sleep 0.1; i=$((i+1)); done\n`,
      )
      // Après 200 refus, la boucle qui attend /up est arrêtée : un test en échec ne laisse aucun processus.
      fake(
        "path/curl",
        `#!/bin/sh\n[ -f ${dir}/up ] && echo "curl ok" >> ${log} && exit 0
echo "curl refused" >> ${log} && [ "$(grep -c refused ${log})" -lt 200 ] || kill $PPID; exit 7\n`,
      )
      fake("path/sleep", "#!/bin/sh\n/bin/sleep 0.05\n")
      const played = script(load("test.yaml"))
        .replaceAll("$$", "$")
        .replaceAll("/secrets/", `${dir}/secrets/`)
        .replaceAll("/rails/bin/docker-entrypoint", join(ROOT, "bin/docker-entrypoint"))

      const { stdout, stderr, status } = spawnSync("sh", ["-c", played, "sh", "./bin/thrust", "./bin/rails", "server"], {
        cwd: dir,
        env: { ...process.env, PREPARE_DATABASE: "", PATH: `${dir}/path:${process.env.PATH}` },
        encoding: "utf8",
      })

      expect(status, stderr).toBe(0)
      const lines = readFileSync(log, "utf8").trimEnd().split("\n")
      expect(lines.filter((line) => line !== "curl refused")).toEqual(["rails db:prepare", "server", "curl ok", "rails db:seed"])
      const stamp = String.raw`\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ`
      expect(stdout).toMatch(
        new RegExp(String.raw`\[démarrage\] semis terminé ${stamp} \(conteneur démarré ${stamp}, /up répond ${stamp}\)`),
      )
    })
  })
})

// La répétition se joue sur une copie de la vraie base, puis tout est supprimé avec ses volumes et ses images.
describe("la répétition sur une copie de la base", () => {
  const text = read("deploy/hostinger/repetition.yaml")
  const rehearsal = load("repetition.yaml")
  const empty = load("repetition-vide.yaml")
  const all = Object.entries(rehearsal.services)
  const megabytes = (limit = "") => Number.parseInt(limit, 10) * ({ m: 1, g: 1024 }[limit.at(-1) ?? ""] ?? Number.NaN)

  it("la supprimer avec ses volumes n'efface rien de la production", () => {
    expect(Object.keys(rehearsal.services)).toEqual(["db", "restore", "app", "runner"])
    expect([production.name, rehearsal.name]).toEqual(["lnclass", "lnclass-repetition"])
    expect(rehearsal.volumes).toEqual({ backups: { external: true, name: "lnclass_backups" } })
    expect(rehearsal.networks).toEqual({ default: { internal: true } })
    expect(namesWhere(rehearsal, (one) => "container_name" in one || "networks" in one)).toEqual([])
  })

  it("n'emprunte au serveur que les sauvegardes, en lecture seule", () => {
    expect(all.flatMap(([name, one]) => (one.volumes ? [[name, one.volumes]] : []))).toEqual([["restore", ["backups:/backups:ro"]]])
    expect(text).not.toMatch(/docker\.sock|db_password|lnclass_(pgdata|storage|secrets|web)/)
    const open = [
      "ports",
      "expose",
      "privileged",
      "devices",
      "network_mode",
      "pid",
      "ipc",
      "env_file",
      "secrets",
      "configs",
      "build",
    ].concat(["extra_hosts", "volumes_from"])
    expect(all.flatMap(([, one]) => Object.keys(one)).filter((key) => open.includes(key))).toEqual([])
  })

  // L'image déclare ce volume : sans mémoire à cet endroit, la copie irait sur le disque du serveur.
  it("la copie reste en mémoire", () => {
    const databases = all.filter(([, one]) => one.image?.startsWith("postgres:"))

    expect(databases.map(([name]) => name)).toEqual(["db", "restore"])
    for (const [name, one] of databases) {
      expect(
        one.tmpfs?.filter((mount) => /^\/var\/lib\/postgresql:size=\d+m$/.test(mount)),
        name,
      ).toHaveLength(1)
    }
  })

  it("demande autant de mémoire libre qu'elle peut en prendre, et cède la première", () => {
    const limits = all.reduce((total, [, one]) => total + megabytes(one.mem_limit), 0)
    const threshold = Number(/-ge (\d+) \]/.exec(service(rehearsal, "restore").command?.join("") ?? "")?.[1])

    expect(threshold).toBeGreaterThanOrEqual(limits)
    for (const [name, one] of all) {
      expect(one.memswap_limit, name).toBe(one.mem_limit)
      expect([one.restart, one.oom_score_adj, one.cap_drop], name).toEqual(["no", 1000, ["ALL"]])
    }
  })

  it("chaque service s'arrête de lui-même, et la copie avec lui", () => {
    for (const [name, one] of all) {
      expect(one.entrypoint, name).toEqual(["timeout", "-k", "10", "3000", "bash", "-c"])
      expect(one.command, name).toHaveLength(1)
    }
    // PostgreSQL tourne sous un autre utilisateur que « timeout », qui ne pourrait pas l'arrêter autrement.
    expect(service(rehearsal, "db").cap_add).toContain("KILL")
  })

  it("ce qui prend sa place avant la suppression ne nomme ni image, ni volume, ni clé de la production", () => {
    const images = Object.values(empty.services).map((one) => one.image)
    const served = Object.values(production.services).map((one) => one.image)

    expect([empty.name, empty.networks]).toEqual([rehearsal.name, rehearsal.networks])
    expect(Object.keys(empty.services)).toEqual(Object.keys(rehearsal.services))
    expect(Object.keys(empty).sort()).toEqual(["name", "networks", "services", "x-service"])
    expect([...new Set(images)]).toEqual([service(rehearsal, "runner").image])
    expect(images.filter((image) => served.includes(image))).toEqual([])
    expect(namesWhere(empty, (one) => "environment" in one || "volumes" in one || "ports" in one)).toEqual([])
    expect(namesWhere(empty, (one) => one.restart !== "no")).toEqual([])
    expect(variables(read("deploy/hostinger/repetition-vide.yaml"))).toEqual(["NODE_REVISION"])
  })

  it("seul « runner » écrit dans le journal, qui est public", () => {
    const silent = namesWhere(rehearsal, (one) => one.command?.join("").includes(">/dev/null 2>&1") ?? false)

    expect(silent).toEqual(["db", "restore", "app"])
  })

  it("Rails est l'image déjà sur le serveur, sans tâches, et le mot de passe de la vraie base n'est jamais demandé", () => {
    const app = service(rehearsal, "app")

    expect([app.image, app.pull_policy]).toEqual(["lnclass-app:${APP_REVISION:?APP_REVISION manquant}", "never"])
    expect(app.environment).toMatchObject({ RAILS_JOBS: "off", DATABASE_URL: "postgres://lnclass@db:5432/repetition" })
    expect(variables(text)).toEqual(
      ["APP_REVISION", "NODE_REVISION", "RAILS_MASTER_KEY", "SCHOOL_SPACE_ENABLED", "TEACHER_ANNOUNCEMENTS_ENABLED", ...KEYS].sort(),
    )
  })
})

// Le lecteur YAML de Hostinger (Symfony) refuse ce que Docker accepte : le déploiement du 2026-12-30 a échoué en 422.
describe("Hostinger sait lire chaque fichier", () => {
  function refused(text: string): string[] {
    const document = parseDocument(text, { merge: true })
    const found = document.errors.map((error) => error.message)
    visit(document, {
      Pair(_, { key, value }) {
        if (!isScalar(key) || key.source !== "<<" || isAlias(value)) return
        const inline = isMap(value) && value.flow && !value.anchor && value.range && key.range
        // Sur une ligne, la clé comprise.
        if (!inline || text.slice(key.range?.[0], value.range?.[1]).includes("\n")) found.push("fusion hors de sa ligne ou ancrée")
      },
      Map(_, map) {
        if (map.flow) for (const { key, value } of map.items) if (value === null) found.push(`clé sans valeur : ${key}`)
      },
    })
    return found
  }

  const files = tracked("deploy/hostinger").filter((path) => path.endsWith(".yaml"))

  it("les fichiers contrôlés sont bien là", () => {
    expect(files).toEqual(
      expect.arrayContaining(["compose.yaml", "construction.yaml", "test.yaml"].map((name) => `deploy/hostinger/${name}`)),
    )
  })

  it.each(files)("%s : fusions sur leur ligne, sans ancre, et chaque clé avec sa valeur", (path) => {
    expect(refused(read(path))).toEqual([])
  })

  it.each([
    ["une fusion sur plusieurs lignes", "a:\n  <<: {b: 1,\n    c: 2}\n"],
    ["une fusion à la ligne suivante", "a:\n  <<:\n    b: 1\n"],
    ["une fusion ancrée", "a:\n  <<: &x {b: 1}\n"],
    ["une clé sans deux-points", "a: {b, c: 1}\n"],
    ["une clé collée à sa valeur", "a: {b:1, c: 1}\n"],
  ])("%s est refusée", (_, text) => {
    expect(refused(text)).toHaveLength(1)
  })
})

// Le déploiement et la répétition, joués par leurs propres tests sur un serveur simulé.
it.each(["deployer", "repetition"])("les tests de script/hostinger/%s.py passent", { timeout: 60_000 }, (name) => {
  const { status, stdout, stderr } = spawnSync("python3", ["-I", join(ROOT, `test/script/hostinger/${name}_test.py`)], {
    encoding: "utf8",
    timeout: 50_000,
  })

  expect(status, stdout + stderr).toBe(0)
  expect(stderr).toMatch(/^Ran [1-9]\d* tests/m)
})
