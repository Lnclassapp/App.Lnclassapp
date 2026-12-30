import { describe, expect, it } from "vitest"
import { parse } from "yaml"
import { read, tracked, yaml } from "../src/repository.ts"

type Service = { image?: string; pull_policy?: string }

const dockerfiles = tracked("js").filter((path) => /(^|\/)Dockerfile$/.test(path))
const composes = [...tracked("deploy/hostinger").filter((path) => path.endsWith(".yaml")), "js/apps/lnclass/deploy/compose.yaml"]
const packages = tracked("js").filter((path) => /(^|\/)package\.json$/.test(path))

const services = composes.flatMap((path) =>
  Object.entries((parse(read(path), { merge: true }) as { services: Record<string, Service> }).services).map(([name, service]) => ({
    where: `${path} : ${name}`,
    image: service.image ?? "",
    never: service.pull_policy === "never",
  })),
)
// Construites sur le VPS par deploy/hostinger/construction.yaml, jamais tirées.
const local = (image: string) => image.startsWith("lnclass-")
const pulled = services.filter(({ image }) => !local(image))

const nameOf = (image: string) => image.replace(/:[^:/]*$/, "")
const tagOf = (image: string) => /:([^:/]*)$/.exec(image)?.[1] ?? ""

/** Les images tirées par un Dockerfile, chaque ARG remplacé par sa valeur ; les étapes nommées sont écartées. */
function bases(path: string): string[] {
  const args = new Map<string, string>()
  const stages = new Set<string>()
  const found: string[] = []
  for (const line of read(path).split("\n")) {
    const arg = /^ARG\s+(\w+)=(\S+)/i.exec(line)
    if (arg?.[1] && arg[2]) args.set(arg[1], arg[2])
    const from = /^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i.exec(line)
    if (from?.[1]) {
      const image = from[1].replace(/\$\{?(\w+)\}?/g, (_, name: string) => args.get(name) ?? "")
      if (!stages.has(image)) found.push(image)
      if (from[2]) stages.add(from[2])
    }
    const copied = /^(?:COPY|ADD)\s.*--from=(\S+)/i.exec(line)?.[1]
    if (copied && !stages.has(copied)) found.push(copied)
  }
  return found
}

describe("les images", () => {
  // Docker Hub refuse les téléchargements anonymes au-delà d'un quota (429) : la construction échoue avant la première ligne.
  it("les Dockerfile partent du miroir d'AWS, à une version complète, ou d'une image du VPS", () => {
    expect(dockerfiles).toEqual(expect.arrayContaining(["js/apps/lnclass/Dockerfile", "js/trial/rehearsal/Dockerfile"]))
    for (const path of dockerfiles) {
      const images = bases(path)

      expect(images, path).not.toEqual([])
      for (const image of images.filter((one) => !local(one)))
        expect(image, path).toMatch(/^public\.ecr\.aws\/[\w./-]+:\d+\.\d+\.\d+(-[\w.-]+)?$/)
    }
  })

  it("l'image servie en production ne part que du miroir d'AWS", () => {
    expect(bases("js/apps/lnclass/Dockerfile").filter(local)).toEqual([])
  })

  it("les compose ne tirent rien de Docker Hub hors des images déjà admises", () => {
    // À vider : chaque image passée au miroir d'AWS sort de cette liste.
    const admitted = ["alpine", "caddy", "docker", "node", "postgres"]
    const others = pulled.map(({ image }) => nameOf(image)).filter((name) => !name.startsWith("public.ecr.aws/"))

    expect([...new Set(others)].sort()).toEqual(admitted)
  })

  it("chaque image tirée porte une version, complète hors des images déjà admises", () => {
    // À vider : leur étiquette suit les correctifs, l'image peut changer sans commit.
    const floating = ["alpine", "docker", "node", "postgres"]

    for (const { where, image } of pulled) expect(tagOf(image), where).toMatch(/^\d+(\.\d+)*(-[\w.-]+)?$/)
    const incomplete = pulled.map(({ image }) => image).filter((image) => !/^\d+\.\d+\.\d+/.test(tagOf(image)))
    expect([...new Set(incomplete.map(nameOf))].sort()).toEqual(floating)
  })

  it("les images du VPS portent la révision déployée et ne sont jamais tirées", () => {
    const own = services.filter(({ image }) => local(image))

    expect(new Set(own.map(({ image }) => nameOf(image.replace(/\$\{.*\}$/, ""))))).toEqual(
      new Set(["lnclass-app", "lnclass-node", "lnclass-node-repetition"]),
    )
    for (const { where, image, never } of own) {
      expect(image, where).toMatch(/^lnclass-[a-z-]+:\$\{(APP|NODE)_REVISION:(\?[^}]+|-absente)\}$/)
      expect(never, where).toBe(true)
    }
  })
})

describe("les paquets JavaScript", () => {
  const manifest = yaml<{ packageManager: string }>("js/package.json")

  it("ont une version exacte dans chaque package.json", () => {
    const wanted = packages.flatMap((path) => {
      const content = JSON.parse(read(path)) as Record<string, Record<string, string> | undefined>
      return ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].flatMap((group) =>
        Object.entries(content[group] ?? {}).map(([name, version]) => ({ where: `${path} : ${name}`, version })),
      )
    })

    expect(packages).toEqual(expect.arrayContaining(["js/package.json", "js/apps/lnclass/package.json"]))
    expect(wanted.length).toBeGreaterThan(20)
    expect(wanted.filter(({ version }) => version !== "workspace:*" && !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version))).toEqual([])
  })

  it("attendent 3 jours avant une nouvelle version, et s'ajoutent sans ^ ni ~", () => {
    const settings = yaml<{ minimumReleaseAge: number; savePrefix: string }>("js/pnpm-workspace.yaml")

    expect(settings.minimumReleaseAge).toBeGreaterThanOrEqual(4320)
    expect(settings.savePrefix).toBe("")
  })

  it("s'installent depuis le verrou, avec le pnpm du dépôt", () => {
    expect(tracked("js/pnpm-lock.yaml")).toEqual(["js/pnpm-lock.yaml"])
    expect(manifest.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+/)
    for (const path of dockerfiles) {
      const lines = read(path).split("\n")
      const installs = lines.filter((line) => /\bpnpm install\b/.test(line))

      expect(installs, path).not.toEqual([])
      for (const line of installs) expect(line, path).toMatch(/ --frozen-lockfile .*--ignore-scripts /)
      const globals = lines.flatMap((line) => /npm install --global (.*)$/.exec(line)?.[1] ?? [])
      expect(globals, path).toEqual([manifest.packageManager.split("+")[0]])
    }
  })
})
