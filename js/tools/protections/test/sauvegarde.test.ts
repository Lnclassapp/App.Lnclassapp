import { spawnSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { parse } from "yaml"
import { read } from "../src/repository.ts"

type Compose = {
  services: Record<string, { command?: string[]; volumes?: string[]; environment?: Record<string, string>; entrypoint?: string[] }>
  configs: { backup_script: { content: string } }
  volumes: Record<string, unknown>
}

const text = read("deploy/hostinger/compose.yaml")
const compose = parse(text, { merge: true }) as Compose

describe("le script de sauvegarde, joué pour de vrai", { timeout: 30_000 }, () => {
  let dir: string

  const path = (name: string) => join(dir, name)
  const write = (name: string, body: string) => {
    mkdirSync(dirname(path(name)), { recursive: true })
    writeFileSync(path(name), body)
  }
  const content = (name: string) => readFileSync(path(name), "utf8")
  const kept = () => readdirSync(path("backups")).sort()
  const command = (name: string, body: string) => {
    write(`path/${name}`, `#!/bin/sh\n${body}\n`)
    chmodSync(path(`path/${name}`), 0o755)
  }
  const daysAgo = (days: number) =>
    `lnclass-${new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10).replaceAll("-", "")}-031500`

  const healthyCommands = () => {
    for (const name of ["pg_dump", "pg_dump.ok"]) {
      command(name, `[ "$PGPASSWORD" = secret ] || exit 1; while [ "$1" != --file ]; do shift; done; echo base > "$2"`)
    }
    command("pg_restore", `[ "$1 $2" = "-f /dev/null" ] && grep -q base "$3"`)
    command("df", "echo Use%; echo ' 40%'")
    command("cp", `PATH=\${PATH#*:} exec cp "$@"`)
  }

  const backup = () => {
    const script = compose.configs.backup_script.content
      .replaceAll("$$", "$")
      .replace(/\/(secrets|storage|backups|tmp)(?=[/\s")])/g, (_, name: string) => path(name))
    const { stdout, stderr, status } = spawnSync("timeout", ["-k", "1", "20", "sh", "-c", script], {
      env: { ...process.env, TZ: "UTC", PATH: `${path("path")}:${process.env.PATH}` },
      encoding: "utf8",
    })
    // 9 : la fausse attente a mis fin à la boucle ; 124 serait un script qui tourne sans fin.
    expect(status, stderr).toBe(9)
    return { stdout, stderr, created: basename(/backup ok (\S+)/.exec(stdout)?.[1] ?? "") }
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sauvegarde-"))
    write("secrets/db_password", "secret")
    write("storage/ab/cd/abcd", "audio")
    mkdirSync(path("backups"))
    mkdirSync(path("tmp"))
    healthyCommands()
    command("sleep", "exit 9")
  })

  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("garde la base et tous les fichiers, puis se dit en bonne santé", () => {
    const { stdout, created } = backup()

    expect(stdout).toMatch(/backup ok \S+ \(1 files\)/)
    expect(kept()).toEqual([created])
    expect(readdirSync(path(`backups/${created}`)).sort()).toEqual(["base.dump", "files"])
    expect(content(`backups/${created}/base.dump`)).toBe("base\n")
    expect(content(`backups/${created}/files/ab/cd/abcd`)).toBe("audio")
    expect(existsSync(path("tmp/last_ok"))).toBe(true)
  })

  it("ne recopie pas un fichier inchangé, copie un nouveau ou un complété, garde un supprimé dans l'ancienne", () => {
    const old = `backups/${daysAgo(1)}`
    write("storage/ef/partial", "whole file")
    write("storage/new file", "image")
    write(`${old}/files/ab/cd/abcd`, "audio")
    write(`${old}/files/ef/partial`, "whole")
    write(`${old}/files/gone`, "x")

    const files = `backups/${backup().created}/files`

    expect(statSync(path(`${files}/ab/cd/abcd`)).ino).toBe(statSync(path(`${old}/files/ab/cd/abcd`)).ino)
    expect([content(`${files}/ef/partial`), content(`${files}/new file`)]).toEqual(["whole file", "image"])
    expect(content(`${old}/files/ef/partial`)).toBe("whole")
    expect(existsSync(path(`${files}/gone`))).toBe(false)
    expect(existsSync(path(`${old}/files/gone`))).toBe(true)
  })

  it("après un succès, efface les sauvegardes de plus de 7 jours et rien d'autre", () => {
    const others = [daysAgo(6), "lnclass-20200101-031500-garder", "autre"]
    for (const name of [...others, "lnclass-20200101-031500"]) write(`backups/${name}/base.dump`, "x")

    const { created } = backup()

    expect(created).toMatch(/^lnclass-\d{8}-\d{6}$/)
    expect(kept()).toEqual([...others, created].sort())
  })

  it("disque presque plein : efface d'abord les périmées, jamais la plus récente", () => {
    const [oldest, latest] = ["lnclass-20200101-031500", "lnclass-20200102-031500"]
    write(`backups/${oldest}/base.dump`, "x")
    write(`backups/${latest}/base.dump`, "x")
    command("df", "echo Use%; echo ' 90%'")

    expect(backup().stderr).toMatch(/BACKUP FAILED/)
    expect(kept()).toEqual([latest])

    write(`backups/${oldest}/base.dump`, "x")
    command("df", `echo Use%; if [ -d '${path(`backups/${oldest}`)}' ]; then echo ' 90%'; else echo ' 40%'; fi`)

    expect(backup().stdout).toMatch(/backup ok/)
    expect(kept()).not.toContain(oldest)
  })

  it.each([
    ["la copie de la base échoue", "pg_dump", "exit 1"],
    ["la copie de la base est illisible", "pg_restore", "exit 1"],
    ["la copie des fichiers échoue", "cp", "exit 1"],
    ["le disque est à 85 %", "df", "echo Use%; echo ' 85%'"],
  ])("%s : garde les anciennes, ne laisse rien à moitié et reste en mauvaise santé", (_, name, body) => {
    write("backups/lnclass-20200101-031500/base.dump", "x")
    command(name, body)

    expect(backup().stderr).toMatch(/BACKUP FAILED/)
    expect(kept()).toEqual(["lnclass-20200101-031500"])
    expect(existsSync(path("tmp/last_ok"))).toBe(false)
  })

  it("recommence dix minutes après un échec, attend la nuit après un succès", () => {
    command("pg_dump", "exit 1")
    // La base revient pendant l'attente.
    command("sleep", `echo "sleep $1"; cp '${path("path/pg_dump.ok")}' '${path("path/pg_dump")}'; [ "$1" = 600 ] || exit 9`)

    const { stdout, stderr } = backup()

    expect(stderr.match(/BACKUP FAILED/g)).toHaveLength(1)
    expect(stdout).toMatch(/^sleep 600\nbackup ok .+\nsleep \d+\n$/)
    expect(Number(/sleep (\d+)\n$/.exec(stdout)?.[1])).toBeLessThanOrEqual(86_400)
  })
})

describe("la sauvegarde dans le compose de production", () => {
  it("lit les fichiers sans pouvoir les écrire et ne dépend d'aucun stockage extérieur", () => {
    const service = compose.services.backup

    expect(service?.volumes).toEqual(["secrets:/secrets:ro", "storage:/storage:ro", "backups:/backups"])
    expect(service?.environment).toEqual({ TZ: "Europe/Paris" })
    expect(Object.keys(compose.volumes)).toEqual(expect.arrayContaining(["storage", "backups"]))
  })

  it("le fichier, sans ses lignes de commentaire, tient dans la limite de Hostinger", () => {
    expect(text.replace(/^[ \t]*#(?!!).*\n/gm, "").length).toBeLessThanOrEqual(8192)
  })

  it("le volume des fichiers est donné à l'utilisateur de l'application avant son départ", () => {
    const { secrets, app } = compose.services

    expect(secrets?.command?.at(-1)).toContain("chown 1000:1000 /storage")
    expect(secrets?.volumes).toContain("storage:/storage")
    expect(app?.volumes).toContain("storage:/rails/storage")
  })
})
