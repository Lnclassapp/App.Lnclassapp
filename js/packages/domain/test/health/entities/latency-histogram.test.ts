import { describe, expect, it } from "vitest"
import { LatencyHistogram } from "../../../src/health/entities/latency-histogram.ts"

const histogram = (...durations: number[]) => {
  const filled = new LatencyHistogram()
  for (const ms of durations) filled.add(ms)
  return filled
}
const times = (count: number, ms: number) => new Array<number>(count).fill(ms)

describe("LatencyHistogram", () => {
  it("les dix seuils de l'ADR, plus une classe ouverte", () => {
    expect(LatencyHistogram.BOUNDS_MS).toEqual([100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 10_000])
    expect(new LatencyHistogram().counts).toHaveLength(11)
  })

  it("une durée tombe dans la classe du premier seuil qui la couvre", () => {
    const filled = histogram(0, 100, 101, 200, 1500, 1501, 10_000, 10_001, 60_000)
    expect([filled.counts, filled.total]).toEqual([[2, 2, 0, 0, 0, 0, 1, 1, 0, 1, 2], 9])
  })

  it("une durée négative tombe dans la première classe", () => {
    expect(histogram(-5).counts[0]).toBe(1)
  })

  it("les comptes rendus sont une copie", () => {
    const filled = histogram(50)
    filled.counts[0] = 99
    expect(filled.counts[0]).toBe(1)
  })

  it("un histogramme vide n'a ni percentile ni part", () => {
    const empty = new LatencyHistogram()
    expect([empty.total, empty.percentile(0.95), empty.shareUnder(1500)]).toEqual([0, null, null])
  })

  it.each<[string, LatencyHistogram, number, number]>([
    ["le p50 est à mi-classe", histogram(...times(10, 400)), 0.5, 400],
    ["le p90 est interpolé dans sa classe", histogram(...times(10, 400)), 0.9, 480],
    ["p50 de 90 rapides et 10 lentes", histogram(...times(90, 50), ...times(10, 1800)), 0.5, 500 / 9],
    ["p95 de 90 rapides et 10 lentes : dans la classe lente", histogram(...times(90, 50), ...times(10, 1800)), 0.95, 1750],
    ["0 est le bas de la première classe utilisée", histogram(150, 150, 450), 0, 100],
    ["1 est le haut de la dernière", histogram(150, 150, 450), 1, 500],
    ["au-delà de 10 s, on rend 10 000", histogram(12_000, 15_000), 0.95, 10_000],
    ["au-delà de 10 s, même à 0", histogram(12_000, 15_000), 0, 10_000],
  ])("%s", (_title, filled, fraction, expected) => {
    expect(filled.percentile(fraction)).toBeCloseTo(expected, 6)
  })

  it.each([1.01, -0.1, Number.NaN])("un percentile hors de 0..1 est refusé : %d", (fraction) => {
    expect(() => histogram(10).percentile(fraction)).toThrow("fraction")
  })

  it("la part sous 1,5 s est exacte, seuil compris", () => {
    expect(histogram(...times(6, 1500), ...times(3, 1501), 100).shareUnder(1500)).toBe(0.7)
    expect(histogram(1501).shareUnder(1500)).toBe(0)
    expect(histogram(1500, 1).shareUnder(1500)).toBe(1)
  })

  it("la part n'est exacte qu'à un seuil : toute autre valeur est refusée", () => {
    expect(() => histogram(10).shareUnder(1400)).toThrow("bound")
    expect(histogram(10).shareUnder(100)).toBe(1)
  })

  it("deux histogrammes s'additionnent classe par classe, sans changer", () => {
    const [a, b] = [histogram(50, 400), histogram(50, 12_000)]
    expect(a.merge(b).counts).toEqual([2, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1])
    expect([a.total, b.total]).toEqual([2, 2])
  })

  it("se relit depuis les onze comptes d'une ligne, et refuse toute autre taille", () => {
    expect(LatencyHistogram.fromCounts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]).total).toBe(66)
    expect(() => LatencyHistogram.fromCounts([1, 2])).toThrow("11")
  })
})
