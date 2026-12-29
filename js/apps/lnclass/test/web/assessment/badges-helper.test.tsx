import { type BadgeLevel, Grading } from "@lnclass/domain/assessment/entities/grading"
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import {
  BadgePill,
  badgeLabel,
  badgesTip,
  badgeTone,
  GradeAndMedal,
  GradeWithMedal,
  gradeLabel,
  gradeOrRedo,
  MedalTag,
  nextMedal,
} from "#web/screens/assessment/badges-helper.ts"
import { comprehensionBadgeClass, trendIcon, trendLabel } from "#web/screens/assessment/comprehension-helper.ts"

vi.stubGlobal("__ASSETS_VERSION__", "test")
const LEVELS = [...Grading.BADGE_ORDER]
const html = (node: ReactNode) => renderToStaticMarkup(node)
const words = (node: ReactNode) =>
  html(node)
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()

it("les quatre paliers de Grading ont leur libellé, leur teinte et le suivant", () => {
  expect([47, 48, 68, 78, 99, 100].map((score) => badgeLabel(Grading.badgeFor(score)))).toEqual([
    "Bronze",
    "Bronze",
    "Argent",
    "Or",
    "Or",
    "Diamant",
  ])
  expect([...LEVELS, null].map(badgeTone)).toEqual(["warning", "neutral", "gold", "info", "neutral"])
  expect([...LEVELS, null].map(nextMedal)).toEqual(["silver", "gold", "diamond", null, null])
  expect(LEVELS.map(badgeLabel).join(" ")).not.toMatch(/Platine|Badge|Trophée/i)
  expect(() => badgeLabel("platinum" as BadgeLevel)).toThrow()
})

it("la médaille : trophée, palier et « Médaille Or » pour les lecteurs d'écran ; sans médaille, « À refaire »", () => {
  expect(words(<MedalTag level="gold" />)).toBe("OrMédaille Or")
  expect(html(<MedalTag level="gold" size="size-4" />)).toMatch(/<svg class="size-4 shrink-0 text-gold"/)
  expect(html(<MedalTag level={null} />)).toBe('<span class="text-mute">À refaire</span>')
})

it("la note au-dessus de la médaille ; sans médaille, jamais de « 0/20 »", () => {
  expect(words(<GradeAndMedal score={70} level="silver" />)).toBe("14/20ArgentMédaille Argent")
  expect(words(<GradeAndMedal score={0} level={null} />)).toBe("À refaire")
  expect(words(<GradeWithMedal grade={14} level="silver" />)).toBe("14/20ArgentMédaille Argent")
  expect([14, 0, null].map(gradeOrRedo)).toEqual(["14/20", "0/20", "À refaire"])
  expect([70, 100, 0, 67, 68].map(gradeLabel)).toEqual(["14/20", "20/20", "0/20", "13/20", "14/20"])
})

it("la pastille d'un palier, neutre, disparaît à zéro", () => {
  expect(LEVELS.map((level) => words(<BadgePill level={level} count={1} />))).toEqual(["Bronze 1", "Argent 1", "Or 1", "Diamant 1"])
  expect(html(<BadgePill level="gold" count={3} />)).toMatch(/^<span class="ui-badge [^"]*border-line bg-mist text-ink"><svg[^>]*text-gold/)
  expect(html(<BadgePill level="silver" count={0} />)).toBe("")
})

it("l'aide des médailles est en mots", () => {
  expect(badgesTip()).toMatch(/^Bronze : au moins la moitié des questions répondues\./)
  expect(badgesTip()).not.toMatch(/%|\/20/)
})

it("chaque signe a son icône et son libellé ; un seul essai, un libellé seul ; un palier à zéro s'atténue", () => {
  const trends = ["progress", "decline", "stable", "stagnant", null] as const
  expect(trends.map(trendIcon)).toEqual(["arrow-trending-up", "arrow-trending-down", "arrow-long-right", "arrow-long-right", null])
  expect(trends.map(trendLabel)).toEqual(["En progrès", "En baisse", "Stable", "Stagne", "1 session"])
  expect(LEVELS.map((level) => comprehensionBadgeClass(level, 1))).toEqual(["text-warning", "text-mute", "text-gold", "text-info"])
  expect(comprehensionBadgeClass("bronze", 0)).toBe("text-line")
})
