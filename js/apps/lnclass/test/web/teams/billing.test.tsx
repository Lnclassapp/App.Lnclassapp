import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"
import type { CancellableCardModel } from "#contracts/teams/billing/card-cancellations.ts"
import type { CashboxModel, CashboxWeekModel } from "#contracts/teams/billing/cashboxes.ts"
import type { RelayPointModel, RelayPointRowModel } from "#contracts/teams/billing/relay-points.ts"
import { NewCardBatch } from "#web/screens/teams/billing/card-batches/new.tsx"
import { CardBatchSheet } from "#web/screens/teams/billing/card-batches/show.tsx"
import { CardCancellation } from "#web/screens/teams/billing/card-cancellations/show.tsx"
import { Cashbox } from "#web/screens/teams/billing/cashboxes/show.tsx"
import { EditRelayPoint } from "#web/screens/teams/billing/relay-points/edit.tsx"
import { RelayPoints } from "#web/screens/teams/billing/relay-points/index.tsx"
import { NewRelayPoint } from "#web/screens/teams/billing/relay-points/new.tsx"
import { RelayPoint } from "#web/screens/teams/billing/relay-points/show.tsx"
import { NewRemittance } from "#web/screens/teams/billing/remittances/new.tsx"
import { billingWeekRange } from "#web/screens/teams/billing-helper.ts"
import { page, user } from "../public-support.tsx"

const show = (screen: ReactNode) => page(screen, { user: user("team") })
const NAME = "Boutique Awa"
const ID = "rp-1"

describe("billing_week_range", () => {
  it("le premier jour du mois s'écrit 1er", () => {
    expect(billingWeekRange({ startsOn: "2026-10-01", endsOn: "2026-10-07" })).toBe("du 1er au 7 octobre")
    expect(billingWeekRange({ startsOn: "2026-11-06", endsOn: "2026-11-12" })).toBe("du 6 au 12 novembre")
  })

  it("une semaine à cheval sur deux mois nomme les deux", () => {
    expect(billingWeekRange({ startsOn: "2026-10-30", endsOn: "2026-11-01" })).toBe("du 30 octobre au 1er novembre")
  })
})

describe("la caisse", () => {
  const week = (startsOn: string, endsOn: string, activations: number): CashboxWeekModel => ({
    startsOn,
    endsOn,
    lines: activations ? [{ name: NAME, activations, commissionXof: activations * 1000 }] : [],
    totalActivations: activations,
    totalXof: activations * 1000,
  })
  const figures = { issuedCount: 20, activatedCount: 4, cancelledCount: 1, inCirculation: 15, remittedXof: 30000 }
  const cashbox: CashboxModel = {
    relays: [
      { publicId: ID, name: NAME, ...figures, dueXof: 10000 },
      { publicId: "rp-2", name: "Kiosque Yao", ...figures, dueXof: 0 },
    ],
    lastWeek: week("2026-11-06", "2026-11-12", 2),
    pastWeeks: [week("2026-10-30", "2026-11-05", 0)],
    currentWeekActivations: 0,
    schools: [{ name: "Lycée Moderne", subscriptions: 4, commissionXof: 4000 }],
  }

  it("la semaine à payer, les points relais, les écoles et la recherche d'une carte", async () => {
    const shown = await show(<Cashbox {...cashbox} />)
    expect(shown.texts("h1")).toEqual(["Caisse"])
    expect(shown.texts("#cashbox_week")[0]).toMatch(/À payer ce vendredi.*du 6 au 12 novembre/)
    expect(shown.texts("#cashbox_week > * table tbody tr")).toEqual(["Boutique Awa22 000 F", "Total22 000 F"])
    expect(shown.texts("#cashbox_week details")[0]).toMatch(/du 30 octobre au 5 novembre.*Aucune activation cette semaine-là/)
    expect(shown.texts("#cashbox_week")[0]).toContain("Semaine en cours : aucune activation pour l'instant.")
    expect(shown.links("#cashbox_relays tbody a")).toEqual([
      [NAME, `/teams/points-relais/${ID}`],
      ["Kiosque Yao", "/teams/points-relais/rp-2"],
    ])
    expect(shown.texts("#cashbox_relays td.text-error")).toEqual(["10 000 F"])
    expect(shown.texts("#cashbox_relays td.text-success")).toEqual(["0 F"])
    expect(shown.texts("#cashbox_schools tbody tr")).toEqual(["Lycée Moderne44 000 F"])
    expect(shown.attributes("form:has(#cancel_serial)", "action")).toEqual(["/teams/cartes/annuler"])
  })

  it("au téléphone, seuls le nom, le versé et le reste dû restent affichés", async () => {
    const shown = await show(<Cashbox {...cashbox} />)
    expect(shown.texts("#cashbox_relays th.hidden")).toEqual(["Remises", "Activées", "Annulées", "En circulation"])
    expect(shown.texts("#cashbox_relays th:not(.hidden)")).toEqual(["Point relais", "Versé", "Reste dû"])
  })

  it("sans point relais, l'état vide mène à sa création", async () => {
    const shown = await show(<Cashbox {...cashbox} relays={[]} />)
    expect(shown.texts("main")[0]).toContain("Aucun point relais")
    expect(shown.links("a[href='/teams/points-relais/new']")).toEqual([["Créer un point relais", "/teams/points-relais/new"]])
    expect(shown.count("#cashbox_week")).toBe(0)
  })
})

describe("les points relais", () => {
  const row: RelayPointRowModel = {
    publicId: ID,
    name: NAME,
    location: "Près du marché",
    phone: "07 00 00 00 01",
    active: true,
    schoolsCount: 2,
  }
  const file: RelayPointModel = {
    ...row,
    schoolNames: ["Lycée Moderne", "Lycée Moderne"],
    cashbox: { issuedCount: 20, activatedCount: 4, cancelledCount: 1, inCirculation: 15, remittedXof: 30000, dueXof: 10000 },
    remittances: [{ publicId: "v-1", receivedOn: "2026-11-13", amountXof: -5000, reference: "W-12", reason: "Erreur" }],
    batches: [
      { publicId: "l-1", createdOn: "2026-11-01", quantity: 20, unitPriceXof: 10000 },
      { publicId: "l-2", createdOn: "2026-11-02", quantity: 5, unitPriceXof: 0 },
    ],
  }

  it("la liste, avec l'état et les actions de chacun", async () => {
    const shown = await show(<RelayPoints relayPoints={[row, { ...row, publicId: "rp-2", name: "Kiosque Yao", active: false }]} />)
    expect(shown.count("#relay_points tr")).toBe(2)
    expect(shown.texts(`#relay_point_${ID}`)[0]).toMatch(/Boutique Awa.*07 00 00 00 01.*2.*Actif/)
    expect(shown.texts("#relay_point_rp-2")[0]).toContain("Désactivé")
    expect((await show(<RelayPoints relayPoints={[]} />)).texts("main")[0]).toContain("Un point relais vend les cartes d'activation")
  })

  it("la fiche : écoles, caisse, versements et lots", async () => {
    const shown = await show(<RelayPoint {...file} />)
    expect(shown.texts("h1")).toEqual([NAME])
    expect(shown.texts("#relay_point_due.text-error")).toEqual(["10 000 F"])
    expect(shown.texts("#remittance_v-1 td")[0]).toMatch(/13 novembre 2026.*W-12 · Erreur/)
    expect(shown.texts("#remittance_v-1 td")[1]).toMatch(/5 000 F/)
    expect(shown.texts("#remittance_v-1 span[class~='md:hidden']")).toEqual(["W-12 · Erreur"])
    expect(shown.texts("#card_batch_l-1")[0]).toContain("10 000 F")
    expect(shown.texts("#card_batch_l-2")[0]).toContain("Offert")
    expect(shown.links("#card_batch_l-1 a")).toEqual([["Imprimer", "/teams/lots/l-1/planche"]])
    expect(shown.count(`a[href='/teams/versements/new?relay_point_public_id=${ID}']`)).toBe(1)
  })

  it("la fiche vide dit ce qui manque", async () => {
    const shown = await show(<RelayPoint {...file} schoolNames={[]} remittances={[]} batches={[]} active={false} />)
    for (const text of ["Aucune école rattachée", "Aucun versement", "Aucun lot de cartes", "Désactivé"])
      expect(shown.texts("main")[0]).toContain(text)
  })

  it("les fenêtres de création et de modification", async () => {
    const choices: [string, string][] = [["Lycée Moderne (Abidjan 1)", "s-1"]]
    const blank = await show(
      <NewRelayPoint values={{ name: null, location: null, phone: null, active: "1", school_ids: [] }} schoolChoices={choices} />,
    )
    expect(blank.attributes("#relay-point-form", "action")).toEqual(["/teams/points-relais"])
    expect(blank.count("#relay-point-form input[type=checkbox][value=s-1]:not([checked])")).toBe(1)
    const filled = await show(
      <EditRelayPoint
        publicId={ID}
        values={{ name: NAME, location: "Marché", phone: "07 00 00 00 01", active: "0", school_ids: ["s-1"] }}
        schoolChoices={choices}
      />,
    )
    expect(filled.attributes("#relay-point-form", "action")).toEqual([`/teams/points-relais/${ID}`])
    expect(filled.attributes("#relay_point_name", "value")).toEqual([NAME])
    expect(filled.count("#relay-point-form input[type=checkbox][value=s-1][checked]")).toBe(1)
    expect(filled.texts("button[form=relay-point-form]")).toEqual(["Enregistrer"])
  })
})

describe("les cartes", () => {
  it("la fenêtre d'un nouveau lot", async () => {
    const shown = await show(
      <NewCardBatch relayPoint={{ publicId: ID, name: NAME }} values={{ quantity: "20", unit_price_xof: "10000" }} />,
    )
    expect(shown.texts("dialog h2")).toEqual([`Nouveau lot de cartes — ${NAME}`])
    expect(shown.attributes("#card-batch-form", "action")).toEqual([`/teams/points-relais/${ID}/lots`])
    expect(shown.attributes("#card-batch-form input[type=radio][checked]", "value")).toEqual(["10000"])
  })

  it("la planche : 21 cartes par page, « Offerte » pour un lot offert, sans la navigation", async () => {
    const cards = Array.from({ length: 22 }, (_, index) => ({
      serialLabel: String(index + 1).padStart(6, "0"),
      displayCode: "ABCD-EFGH-JKLM",
      priceXof: index === 0 ? 0 : 10000,
      validUntil: "2027-07-31",
    }))
    const shown = await show(<CardBatchSheet cards={cards} />)
    expect(shown.count("article[data-card]")).toBe(22)
    expect(shown.count("section")).toBe(2)
    expect(shown.texts("article")[0]).toMatch(/Offerte.*31 juillet 2027.*ABCD-EFGH-JKLM.*N° 000001/)
    expect(shown.texts("article")[1]).toContain("10 000 F")
    expect(shown.texts("body")[0]).toContain("22 cartes sur cette planche.")
    expect(shown.count("nav")).toBe(0)
  })

  const card = (given: Partial<CancellableCardModel> = {}): CancellableCardModel => ({
    serial: 21,
    serialLabel: "000021",
    relayPointName: NAME,
    state: "issued",
    cancelReason: null,
    ...given,
  })

  it("annuler : la recherche, puis la carte remise et son motif", async () => {
    const blank = await show(<CardCancellation card={null} error={null} />)
    expect(blank.count("#lookup_serial")).toBe(1)
    const unknown = await show(<CardCancellation card={null} error="Aucune carte ne porte ce numéro." />)
    expect(unknown.texts("[role=alert]")).toContain("Aucune carte ne porte ce numéro.")
    const issued = await show(<CardCancellation card={card()} error={null} />)
    expect(issued.texts("h1")).toEqual(["Carte N° 000021"])
    expect(issued.attributes("input[name=serial]", "value")).toEqual(["21"])
    expect(issued.count("#cancellation_reason[required][maxlength='200']")).toBe(1)
    expect(issued.count("#lookup_serial")).toBe(0)
  })

  it("une carte activée ou déjà annulée ne propose aucun formulaire", async () => {
    const activated = await show(<CardCancellation card={card({ state: "activated" })} error={null} />)
    expect(activated.texts("main")[0]).toContain("Une carte activée ne s'annule pas.")
    const cancelled = await show(<CardCancellation card={card({ state: "cancelled", cancelReason: "perdue" })} error={null} />)
    expect(cancelled.texts("main dl")[0]).toMatch(/Annulée.*Motif.*perdue/)
    for (const shown of [activated, cancelled]) expect(shown.count("#cancellation_reason")).toBe(0)
  })
})

it("la fenêtre d'un versement : le point relais choisi et l'heure de maintenant", async () => {
  const shown = await show(
    <NewRemittance relayPoints={[[NAME, ID]]} values={{ relay_point_public_id: ID, received_at: "2026-11-13T12:00" }} />,
  )
  expect(shown.texts("title")).toEqual(["Saisir un versement · Équipe · Lnclass"])
  expect(shown.texts("dialog h2")).toEqual(["Saisir un versement"])
  expect(shown.attributes("#remittance-form", "action")).toEqual(["/teams/versements"])
  expect(shown.texts("#remittance_relay_point_public_id option[selected]")).toEqual([NAME])
  expect(shown.attributes("#remittance_received_at", "value")).toEqual(["2026-11-13T12:00"])
  expect(shown.count("#remittance_reference[maxlength='60'], #remittance_reason[maxlength='200']")).toBe(2)
})
