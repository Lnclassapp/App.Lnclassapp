import { describe, expect, it } from "vitest"
import { parse } from "yaml"
import { read } from "../src/repository.ts"

type Service = { cpus?: number; cpu_shares?: number }

const text = read("deploy/hostinger/test.yaml")
const { services } = parse(text, { merge: true }) as { services: Record<string, Service> }

describe("Develop et Staging laissent le processeur à la production", () => {
  it.each([
    ["db", 0.5],
    ["app", 1],
  ])("%s est plafonné à %d cœur", (name, ceiling) => {
    const cpus = Number(services[name]?.cpus)

    expect(cpus).toBeGreaterThan(0)
    expect(cpus).toBeLessThanOrEqual(ceiling)
  })

  it("passent après la production quand le processeur est occupé", () => {
    expect([services.db?.cpu_shares, services.app?.cpu_shares]).toEqual([256, 256])
  })

  it("le fichier tient dans la limite de Hostinger", () => {
    expect(Buffer.byteLength(text)).toBeLessThan(8192)
  })
})
