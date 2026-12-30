import { describe, expect, it } from "vitest"
import type { AccessModel, SubscriptionModel } from "#contracts/billing/subscriptions.ts"
import { HomeNotice, type HomeNoticeProps } from "#web/screens/billing/subscriptions/home-notice.tsx"
import { Subscription } from "#web/screens/billing/subscriptions/show.tsx"
import { page, user } from "../public-support.tsx"

const access = (status: AccessModel["status"], given: Partial<AccessModel> = {}): AccessModel => ({
  status,
  daysLeft: null,
  subscribedUntil: null,
  ...given,
})
const awa = { name: "Boutique Awa", location: "Près du marché", phone: "07 00 00 00 01" }
const show = (model: SubscriptionModel) => page(<Subscription {...model} />, { user: user("student") })

describe("Mon abonnement", () => {
  it("période gratuite : les jours restants, le point relais de l'école et la saisie du code", async () => {
    const shown = await show({ access: access("free", { daysLeft: 5 }), relayPoints: [awa] })
    expect(shown.texts("h1")).toEqual(["Mon abonnement"])
    expect(shown.links("main nav a")).toEqual([["Accueil", "/students"]])
    expect(shown.texts("main h2")).toEqual(["Il te reste 5 jours gratuits", "Où acheter ta carte", "J'ai ma carte"])
    expect(shown.texts("main")[0]).toContain("l'abonnement coûte 10 000 F jusqu'au 31 juillet 2027")
    expect(shown.texts("main li")[0]).toMatch(/Boutique Awa.*Près du marché/)
    expect(shown.links("main li a")).toEqual([["07 00 00 00 01", "tel:07 00 00 00 01"]])
    expect(shown.attributes("#activation-form", "action")).toEqual(["/abonnement/activation"])
    expect(shown.count("input#code[name=code][required][aria-describedby=activation-code-hint]")).toBe(1)
    expect(shown.texts("#activation-form button")).toEqual(["Activer mon abonnement"])
  })

  it("bloqué : la période gratuite est terminée, le formulaire reste", async () => {
    const shown = await show({ access: access("blocked"), relayPoints: [awa] })
    expect(shown.texts("main h2")[0]).toBe("Ta période gratuite est terminée")
    expect(shown.count("#activation-form")).toBe(1)
  })

  it("sans point relais : l'état vide donne le WhatsApp de l'équipe, d'un seul tenant", async () => {
    const shown = await show({ access: access("free", { daysLeft: 1 }), relayPoints: [] })
    expect(shown.texts("main h2")[0]).toBe("Il te reste 1 jour gratuit")
    expect(shown.html).toContain("05\u00a084\u00a025\u00a080\u00a085")
    expect(shown.links("a[href^='https://wa.me']")).toEqual([["Écrire sur WhatsApp", "https://wa.me/2250584258085"]])
  })

  it("abonné : la date de fin, ni point relais ni formulaire", async () => {
    const shown = await show({ access: access("subscribed", { subscribedUntil: "2027-07-31" }), relayPoints: [] })
    expect(shown.texts("main h2")).toEqual(["Ton abonnement est actif"])
    expect(shown.texts("main")[0]).toContain("Jusqu'au 31 juillet 2027.")
    expect(shown.count("form#activation-form")).toBe(0)
  })

  it("pendant la bêta : aucun compte à rebours", async () => {
    const shown = await show({ access: access("beta"), relayPoints: [awa] })
    expect(shown.texts("main h2")[0]).toBe("Accès complet gratuit pendant la bêta")
    expect(shown.texts("main")[0]).not.toMatch(/Il te reste/)
  })
})

describe("le bandeau de l'accueil", () => {
  const notice = (given: HomeNoticeProps["access"]) => page(<HomeNotice access={given} />)

  it.each([
    [{ status: "free", daysLeft: 5 }, "Il te reste 5 jours gratuits", "Mon abonnement", "text-info"],
    [{ status: "free", daysLeft: 3 }, "Il te reste 3 jours gratuits. Abonne-toi pour 10 000 F", "M'abonner", "text-warning"],
    [{ status: "free", daysLeft: 1 }, "Il te reste 1 jour gratuit. Abonne-toi pour 10 000 F", "M'abonner", "text-warning"],
    [{ status: "blocked", daysLeft: null }, "Ta période gratuite est terminée", "M'abonner", "text-warning"],
  ] as const)("%o", async (given, text, link, tone) => {
    const shown = await notice(given)
    expect(shown.texts("section[aria-label=Abonnement] span").filter(Boolean)).toEqual([text])
    expect(shown.links("section a")).toEqual([[link, "/abonnement"]])
    expect(shown.count(`section p.${tone}`)).toBe(1)
  })

  it("rien pendant la bêta, pour un abonné, ni pour qui n'est pas élève", async () => {
    for (const given of [{ status: "beta", daysLeft: null }, { status: "subscribed", daysLeft: null }, null] as const)
      expect((await notice(given)).count("section")).toBe(0)
  })
})
