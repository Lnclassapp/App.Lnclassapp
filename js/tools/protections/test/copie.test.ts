import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, utimesSync, writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, test } from "vitest"
import { parse } from "yaml"
import { job, read, step, workflow } from "../src/repository.ts"

type Service = {
  image: string
  command: [string]
  volumes: string[]
  environment: Record<string, string>
  healthcheck?: { test: string[] }
  [key: string]: unknown
}

const text = read("deploy/hostinger/copie.yaml")
const compose = parse(text, { merge: true }) as {
  services: { chiffrement: Service; courrier: Service }
  volumes: Record<string, unknown>
}
const { chiffrement, courrier } = compose.services

const KEY = "cle-de-test_0123456789.ABCDEFGHIJ"
const ADDRESS = "porteur@example.com"
const PASSWORD = "abcdefghijklmnop"
const HOUR = 3_600
const DAY = 24 * HOUR

describe("la copie, jouée pour de vrai", { timeout: 60_000 }, () => {
  let dir: string

  const path = (name: string) => join(dir, name)
  const write = (name: string, body: string | Buffer) => {
    mkdirSync(dirname(path(name)), { recursive: true })
    writeFileSync(path(name), body)
  }
  const command = (name: string, body: string) => {
    write(`path/${name}`, `#!/bin/sh\n${body}\n`)
    chmodSync(path(`path/${name}`), 0o755)
  }
  const age = (name: string, seconds: number) => {
    const at = Date.now() / 1000 - seconds
    utimesSync(path(name), at, at)
  }
  const list = (name: string) => (existsSync(path(name)) ? readdirSync(path(name)).sort() : [])
  const parts = () => list("copies/pret").filter((name) => name.startsWith("lnclass-"))

  const play = (service: Service, env: Record<string, string>) => {
    const script = service.command[0]
      .replaceAll("$$", "$")
      .replace(/\/(backups|tmp)(?=[/\s")])/g, (_, name: string) => path(name))
    const { stdout, stderr, status, signal } = spawnSync("timeout", ["-k", "1", "50", "sh", "-c", script], {
      cwd: path("copies"),
      env: { PATH: `${path("path")}:${process.env.PATH}`, TZ: "UTC", ...env },
      encoding: "utf8",
    })
    // La fausse attente met fin à la boucle ; un script qui tourne sans fin finirait en 124.
    expect({ status, signal }, stderr).toEqual({ status: null, signal: "SIGTERM" })
    const log = stdout + stderr
    for (const secret of [KEY, ADDRESS, PASSWORD]) expect(log).not.toContain(secret)
    return log
  }
  const encrypt = (key = KEY) => play(chiffrement, { BACKUP_KEY: key })
  const send = (env: Record<string, string> = {}) =>
    play(courrier, { MAIL_USER: ADDRESS, MAIL_PASSWORD: "abcd efgh ijkl mnop", ...env })
  const healthy = () => spawnSync("sh", ["-c", chiffrement.healthcheck?.test[1] ?? "exit 3"], { cwd: path("copies") }).status === 0
  const mails = () => list("mails")

  const nightly = (name: string, body: string | Buffer) => write(`backups/${name}/base.dump`, body)
  const ready = (count: number, seconds = 0) => {
    for (let rank = 1; rank <= count; rank++) {
      write(`copies/pret/lnclass-20261230-1767066300.dump.gpg.partie-0${rank}-sur-0${count}`, `partie ${rank}`)
    }
    write("copies/pret/.debut", "")
    age("copies/pret/.debut", seconds)
  }
  // Le faux envoi garde ce que curl aurait reçu : ses réglages, ses arguments et la pièce jointe.
  const mailbox = (failsFrom = 99) =>
    command("curl", `n=$(ls "${path("mails")}" | wc -l); [ $((n + 1)) -lt ${failsFrom} ] || exit 67
to="${path("mails")}/$((n + 1))"; mkdir "$to"; cat > "$to/reglages"; printf '%s\\n' "$@" > "$to/arguments"
for one; do case "$one" in =@*) one=\${one#=@}; cp "\${one%%;*}" "$to/";; esac; done`)

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "copie-"))
    for (const name of ["copies", "backups", "tmp", "mails"]) mkdirSync(path(name))
    command("sleep", "kill $PPID")
    command("pg_restore", `[ "$1" = --list ] && [ "$(head -c 5 "$2")" = PGDMP ]`)
    mailbox()
    nightly("lnclass-20261230-031500", "PGDMP base")
  })

  afterEach(() => {
    spawnSync("gpgconf", ["--homedir", path("tmp/gpg"), "--kill", "all"])
    rmSync(dir, { recursive: true, force: true })
  })

  it("rend la base à l'identique, une fois les pièces jointes remises bout à bout et déchiffrées", () => {
    const base = Buffer.concat([Buffer.from("PGDMP"), randomBytes(40 * 1024 * 1024)])
    nightly("lnclass-20261229-031500", "PGDMP veille")
    nightly("lnclass-20261230-031500", base)

    expect(encrypt()).toMatch(/copie du 20261230-\d{10} prête, parties : 03/)
    const [number] = parts()[0]?.match(/20261230-\d{10}/) ?? []
    expect(parts()).toEqual(["01", "02", "03"].map((rank) => `lnclass-${number}.dump.gpg.partie-${rank}-sur-03`))
    expect(list("copies/prepare")).toEqual([])
    expect(healthy()).toBe(false)

    expect(send()).toContain("copie envoyée en entier")
    expect(mails()).toHaveLength(3)
    expect(list("copies")).toEqual(["envoye", "verrou"])
    expect(healthy()).toBe(true)

    const { stdout, status } = spawnSync(
      "sh",
      ["-c", `cat "$0"/mails/*/lnclass-*.partie-* | gpg --homedir "$0/tmp/gpg" --batch --pinentry-mode loopback --passphrase "$1" -d 2>/dev/null`, dir, KEY],
      { maxBuffer: 64 * 1024 * 1024 },
    )
    expect(status).toBe(0)
    expect(stdout.equals(base)).toBe(true)
  })

  it("chiffre vraiment : ni la base ni la clé ne se lisent dans ce qui part, et une autre clé n'ouvre rien", () => {
    encrypt()
    const sent = readFileSync(path(`copies/pret/${parts()[0]}`))
    expect(sent.includes("PGDMP")).toBe(false)
    expect(sent.includes(KEY)).toBe(false)
    const other = spawnSync("gpg", [
      "--homedir", path("tmp/gpg"), "--batch", "--no-symkey-cache", "--pinentry-mode", "loopback", "--passphrase", `${KEY}x`,
      "-d", path(`copies/pret/${parts()[0]}`),
    ])
    expect(other.status).not.toBe(0)
  })

  it("s'envoie à elle-même, l'adresse et le mot de passe hors des arguments", () => {
    ready(1)
    send()
    const settings = readFileSync(path("mails/1/reglages"), "utf8")
    const args = readFileSync(path("mails/1/arguments"), "utf8")
    expect(settings.split("\n")).toEqual([
      `user = "${ADDRESS}:${PASSWORD}"`, `mail-from = "<${ADDRESS}>"`, `mail-rcpt = "<${ADDRESS}>"`,
      `header = "From: <${ADDRESS}>"`, `header = "To: <${ADDRESS}>"`, "",
    ])
    expect(args).not.toContain(ADDRESS)
    expect(args).not.toContain(PASSWORD)
    expect(args).toMatch(/^--ssl-reqd$/m)
    expect(args).toMatch(/^smtps:\/\/smtp\.gmail\.com:465$/m)
    expect(args).not.toMatch(/^(-k|--insecure)$/m)
    expect(args).toMatch(/^Subject: .*20261230-1767066300_\(01-sur-01\)\?=$/m)
  })

  it("reprend un envoi interrompu avec les seules parties qui restent", () => {
    ready(3)
    mailbox(2)
    expect(send()).toContain("envoi en échec (curl 67), nouvel essai dans une heure")
    expect(parts()).toHaveLength(2)
    expect(existsSync(path("copies/envoye"))).toBe(false)

    mailbox()
    expect(send()).toContain("copie envoyée en entier")
    expect(mails()).toHaveLength(3)
    expect(new Set(mails().flatMap((mail) => list(`mails/${mail}`).filter((name) => name.startsWith("lnclass-")))).size).toBe(3)
  })

  it("ne prépare rien tant que la dernière copie a moins de 7 jours", () => {
    write("copies/envoye", "")
    age("copies/envoye", 7 * DAY - HOUR)
    expect(encrypt()).toBe("")
    expect(list("copies/pret")).toEqual([])
    age("copies/envoye", 7 * DAY + HOUR)
    expect(encrypt()).toContain("prête")
  })

  it("laisse un jour à un envoi commencé, puis le remplace par une copie plus récente", () => {
    ready(3, DAY - HOUR)
    expect(encrypt()).toBe("")
    expect(parts()).toHaveLength(3)
    age("copies/pret/.debut", DAY + HOUR)
    expect(encrypt()).toContain("parties : 01")
    // Un autre numéro que l'envoi interrompu, dont des parties sont peut-être déjà dans la boîte.
    expect(parts()).toHaveLength(1)
    expect(parts()[0]).toMatch(/^lnclass-20261230-(?!1767066300)\d{10}\.dump\.gpg\.partie-01-sur-01$/)
  })

  it("est en panne après 8 jours sans copie complète", () => {
    write("copies/envoye", "")
    age("copies/envoye", 8 * DAY - HOUR)
    expect(healthy()).toBe(true)
    age("copies/envoye", 8 * DAY + HOUR)
    expect(healthy()).toBe(false)
  })

  it("ne met jamais la clé dans les arguments de gpg", () => {
    const real = spawnSync("sh", ["-c", "command -v gpg"], { encoding: "utf8" }).stdout.trim()
    command("gpg", `printf '%s\\n' "$@" >> "${path("arguments")}"; exec ${real} "$@"`)
    expect(encrypt()).toContain("prête")
    const args = readFileSync(path("arguments"), "utf8")
    expect(args).toMatch(/^--passphrase-fd$/m)
    expect(args).not.toContain(KEY)
  })

  describe("la commande de restauration du guide", () => {
    const guide = /postgres:18 sh -c '(cat \*\.partie-\*.*)'$/m.exec(read("docs/guide/retour-arriere.md"))?.[1] ?? "exit 3"
    const decrypt = () => {
      const script = guide
        .replaceAll("/tmp/", `${path("tmp")}/`)
        .replace("&& gpg ", `&& gpg --homedir ${path("tmp/gpg")} --batch --passphrase ${KEY} `)
      return spawnSync("sh", ["-c", script], {
        cwd: path("copies/pret"),
        env: { ...process.env, PATH: `${path("path")}:${process.env.PATH}` },
        encoding: "utf8",
      }).stdout
    }
    // Ce que n'importe qui peut fabriquer sans la clé : un fichier que gpg ouvre, mais jamais chiffré.
    const forged = () =>
      spawnSync("gpg", ["--homedir", path("tmp/gpg"), "--batch", "--store", "-o", "-"], { input: "PGDMP piège" }).stdout

    beforeEach(() => {
      encrypt()
    })

    it("rend la base d'une vraie copie", () => {
      expect(decrypt()).toBe("Copie lisible.\n")
      expect(readFileSync(path("copies/pret/base.dump"), "utf8")).toBe("PGDMP base")
    })

    it.each([
      ["seul", (_: Buffer) => forged()],
      ["placé avant une vraie copie", (genuine: Buffer) => Buffer.concat([forged(), genuine])],
      ["placé après une vraie copie", (genuine: Buffer) => Buffer.concat([genuine, forged()])],
    ])("refuse un fichier jamais chiffré, %s", (_, content) => {
      const name = `copies/pret/${parts()[0]}`
      write(name, content(readFileSync(path(name))))
      expect(decrypt()).toContain("REFUSÉ")
      expect(existsSync(path("copies/pret/base.dump"))).toBe(false)
    })
  })

  it.each([
    ["une sauvegarde de plus de 2 jours", () => age("backups/lnclass-20261230-031500/base.dump", 2 * DAY + HOUR), "plus de 2 jours"],
    ["une sauvegarde illisible", () => nightly("lnclass-20261230-031500", "abîmée"), "illisible"],
    ["aucune sauvegarde", () => rmSync(path("backups/lnclass-20261230-031500"), { recursive: true }), "aucune sauvegarde de nuit"],
    ["une base trop lourde", () => truncateSync(path("backups/lnclass-20261230-031500/base.dump"), 170_000_001), "trop lourde"],
    ["un chiffrement en échec", () => command("gpg", "exit 2"), "chiffrement en échec"],
    ["un disque plein au découpage", () => command("split", "exit 1"), "chiffrement en échec"],
    ["un chiffré qui ne rend pas la base", () => command("cmp", "exit 1"), "chiffrement en échec"],
  ])("refuse %s, et le dit", (_, given, said) => {
    given()
    expect(encrypt()).toContain(said)
    expect(list("copies")).toEqual(["verrou"])
  })

  it.each(["", "trop-courte", `${KEY} avec espace`, `${KEY}"`])("ne chiffre rien avec la clé « %s »", (key) => {
    expect(encrypt(key)).toMatch(/clé (absente|refusée)/)
    expect(list("copies")).toEqual(["verrou"])
  })

  it.each([
    { MAIL_USER: "" },
    { MAIL_USER: "sans-arobase" },
    { MAIL_USER: "a@b.ci>\nmail-rcpt = <x@y.z" },
    { MAIL_USER: 'a"@b.ci' },
    { MAIL_USER: "a@b.ci@c.ci" },
    { MAIL_PASSWORD: "" },
    { MAIL_PASSWORD: "court" },
    { MAIL_PASSWORD: 'abcdefghijklmno"' },
  ])("n'envoie rien avec %o", (env) => {
    ready(1)
    expect(send(env)).toMatch(/(adresse|mot de passe d'application) (absent|refusé)/)
    expect(mails()).toEqual([])
    expect(parts()).toHaveLength(1)
  })
})

describe("le projet Hostinger", () => {
  test("il tient dans la limite de Hostinger, commentaires compris", () => {
    expect(text.length).toBeLessThan(8_192)
  })

  // Celui qui lit la base n'a pas de réseau ; celui qui a le réseau ne voit ni la base ni la clé.
  test("la clé et la base sont là où il n'y a pas de réseau", () => {
    expect(chiffrement.network_mode).toBe("none")
    expect(Object.keys(chiffrement.environment).sort()).toEqual(["BACKUP_KEY", "TZ"])
    expect(chiffrement.volumes).toEqual(["backups:/backups:ro", "copies:/var/run/postgresql"])
    expect(Object.keys(courrier.environment).sort()).toEqual(["MAIL_PASSWORD", "MAIL_USER"])
    expect(courrier.volumes).toEqual(["copies:/copies"])
  })

  test("aucun secret n'est écrit dans le fichier, et rien n'écoute", () => {
    for (const service of [chiffrement, courrier]) {
      for (const [name, value] of Object.entries(service.environment)) if (name !== "TZ") expect(value).toBe(`\${${name}:-}`)
      expect(service).not.toHaveProperty("ports")
      expect(service).toMatchObject({ user: "999:999", read_only: true, cap_drop: ["ALL"], restart: "unless-stopped" })
    }
    expect(Object.keys(compose.services)).toEqual(["chiffrement", "courrier"])
  })

  test("il lit le volume des sauvegardes de l'application, sans jamais le posséder", () => {
    expect(compose.volumes.backups).toEqual({ external: true, name: "lnclass_backups" })
    expect(read("deploy/hostinger/compose.yaml")).toContain("backups:/backups")
  })
})

describe("la surveillance quotidienne", () => {
  const watching = workflow("copie.yml")
  const checking = job("copie.yml", "copie")
  const alert = job("copie.yml", "alerte")

  test("elle part chaque jour, depuis main de ce dépôt, une fois allumée par le porteur", () => {
    const on = watching.on as { schedule: { cron: string }[] }
    expect(Object.keys(on)).toEqual(["schedule", "workflow_dispatch"])
    expect(on.schedule).toEqual([{ cron: "23 5 * * *" }])
    expect(checking.if).toBe(
      "github.repository == 'Lnclassapp/App.Lnclassapp' && github.ref == 'refs/heads/main' && vars.COPIE_ACTIVE == 'true'",
    )
  })

  test("elle lit seulement, avec le seul jeton de Hostinger", () => {
    expect(watching.permissions).toEqual({})
    expect(checking.permissions).toEqual({ contents: "read" })
    expect(checking.environment).toBe("production")
    expect(checking.env).toEqual({ HOSTINGER_API_TOKEN: "${{ secrets.HOSTINGER_API_TOKEN }}" })
    expect(step(checking, "Dernière copie").run).toBe("python3 -I script/hostinger/copie.py")
    expect(checking.steps?.[0]?.with).toEqual({ "persist-credentials": false })
  })

  test("un échec ouvre l'alerte, sans les secrets de la production", () => {
    expect(Object.keys(watching.jobs)).toEqual(["copie", "alerte"])
    expect(alert).toMatchObject({ needs: "copie", permissions: { issues: "write" } })
    // Annulée ou trop longue, la vérification n'a rien prouvé non plus.
    expect(alert.if).toBe("${{ always() && needs.copie.result != 'success' && needs.copie.result != 'skipped' }}")
    expect(alert.environment).toBeUndefined()
    expect(JSON.stringify(alert)).not.toContain("secrets.")
    expect(step(alert, "Prévenir").run).toContain("labels=copie-en-retard")
  })

  test("actions épinglées, aucune valeur collée dans une commande, aucun échec avalé", () => {
    for (const one of [...(checking.steps ?? []), ...(alert.steps ?? [])]) {
      if (one.uses) expect(one.uses).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/)
      expect(one.run ?? "").not.toContain("${{")
      expect(one).not.toHaveProperty("continue-on-error")
    }
  })
})
