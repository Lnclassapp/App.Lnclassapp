import type { Action } from "../lib/compare.ts"

const MARCHE = "ReLaisMarche11"
const FERME = "ReLaisFerme111"
const UNKNOWN = "inconnu1111111"
const team = { role: "team_admin", method: "POST" } as const

const activation = { method: "POST", path: "/abonnement/activation", role: "student" } as const

// Rails coche une école par son identifiant interne, Node par son public_id.
const PUBLIC_IDS: Readonly<Record<string, string>> = { 1: "EcoPaLmiers111", 2: "EcoFLamboya111" }
const relay = (name: string, location: string, phone: string, active = "1", schools: readonly string[] = [""]) => ({
  form: {
    "relay_point[name]": name,
    "relay_point[location]": location,
    "relay_point[phone]": phone,
    "relay_point[active]": active,
    "relay_point[school_ids][]": schools,
  },
  json: { name, location, phone, active, school_ids: schools.map((id) => PUBLIC_IDS[id] ?? id) },
})
const createRelay = { ...team, path: "/teams/points-relais" } as const
const updateRelay = { ...team, method: "PATCH", path: `/teams/points-relais/${MARCHE}` } as const

const batch = { ...team, path: `/teams/points-relais/${MARCHE}/lots` } as const
const lot = (quantity: string, price = "10000") => ({ "card_batch[quantity]": quantity, "card_batch[unit_price_xof]": price })

const cancellation = { ...team, path: "/teams/cartes/annuler" } as const
const cancel = (serial: string, reason: string) => ({ form: { serial, "cancellation[reason]": reason }, json: { serial, reason } })

const remittance = { ...team, path: "/teams/versements" } as const
const paid = (values: Readonly<Record<string, string>>) => {
  const all = {
    relay_point_public_id: MARCHE,
    amount_xof: "10 000",
    received_at: "2026-12-15",
    reference: "REC-002",
    reason: "",
    ...values,
  }
  return Object.fromEntries(Object.entries(all).map(([name, value]) => [`remittance[${name}]`, value]))
}

// Le 6e essai de code et le retour à l'exercice bloqué tiennent à la session : prouvés par les tests d'API.
export default [
  { ...activation, name: "carte neuve", form: { code: "CARTEXNEUVE2" } },
  { ...activation, name: "code en minuscules avec des espaces", form: { code: " carte xneu ve2 " } },
  { ...activation, name: "élève sans école", role: "student_no_class", form: { code: "CARTEXNEUVE3" } },
  { ...activation, name: "terminale", role: "student_tle", form: { code: "CARTEXNEUVE4" } },
  { ...activation, name: "nouvel élève", role: "student_new", form: { code: "CARTEXNEUVE2" } },
  { ...activation, name: "déjà utilisée", form: { code: "CARTEXPRSE22" } },
  { ...activation, name: "annulée", form: { code: "CARTEXANNU22" } },
  { ...activation, name: "inconnue", form: { code: "ABCDEFGH2345" } },
  { ...activation, name: "mal formée", form: { code: "<b>12</b>" } },
  { ...activation, name: "vide", form: { code: "" } },
  { ...activation, name: "tirets", form: { code: "CART-EXNE-UVE2" } },
  { ...activation, name: "lettres ambiguës", form: { code: "CARTEXNEUVEZ0O1I" } },
  { ...activation, name: "accents", form: { code: "ÇARTEXNEUVE2" } },
  { ...activation, name: "trop long", form: { code: "A".repeat(5000) } },
  { ...activation, name: "sans champ" },
  { ...activation, name: "élève parti", role: "student_archived", form: { code: "CARTEXNEUVE2" } },
  { ...activation, name: "code en liste", form: { "code[]": ["CARTEXNEUVE2"] }, json: { code: ["CARTEXNEUVE2"] } },
  { ...activation, name: "enseignant", role: "teacher", form: { code: "CARTEXNEUVE2" } },
  { ...activation, name: "direction", role: "school_head", form: { code: "CARTEXNEUVE2" } },
  { ...activation, name: "équipe", role: "team_admin", form: { code: "CARTEXNEUVE2" } },

  { ...createRelay, name: "créer, deux écoles", ...relay("  Boutique  Kouassi ", "Rue 12", "0700000001", "1", ["", "1", "2"]) },
  { ...createRelay, name: "créer, téléphone à points, inactif", ...relay("Kiosque", "Gare", "07.00.00.00.02", "0") },
  {
    ...createRelay,
    name: "créer, école inconnue écartée",
    ...relay("Kiosque", "Gare", "07 00 00 00 03", "1", ["", "1", "999999999", "x"]),
  },
  { ...createRelay, name: "champs vides", ...relay(" ", "", "") },
  { ...createRelay, name: "téléphone trop court", ...relay("Kiosque", "Gare", "12") },
  { ...createRelay, name: "trop longs", ...relay("a".repeat(81), "b".repeat(121), "07000000011") },
  { ...createRelay, name: "retours à la ligne et emoji", ...relay("Kiosque\nde la gare 😀", "Rue\t12", "+225 07 00 00 00 01") },
  { ...createRelay, name: "téléphone fixe", ...relay("Kiosque", "Gare", "2720000001") },
  { ...createRelay, name: "téléphone déjà pris", ...relay("Kiosque", "Gare", "0700000011") },
  { ...createRelay, name: "actif mal formé", ...relay("Kiosque", "Gare", "0700000001", "oui") },
  { ...createRelay, name: "école inconnue", ...relay("Kiosque", "Gare", "0700000001", "1", ["999999"]) },
  { ...createRelay, name: "école en double", ...relay("Kiosque", "Gare", "0700000001", "1", ["1", "1"]) },
  { ...createRelay, name: "80 emojis", ...relay("😀".repeat(80), "😀".repeat(121), "0700000001") },
  { ...createRelay, name: "enseignant", role: "teacher", ...relay("Kiosque", "Gare", "0700000001") },
  { ...createRelay, name: "équipe contenus", role: "team_content", ...relay("Kiosque", "Gare", "0700000001") },
  { ...updateRelay, name: "modifier, désactiver, changer d'écoles", ...relay("Kiosque 2", "Gare", "0700000009", "0", ["", "2"]) },
  { ...updateRelay, name: "modifier, champs vides", ...relay("", " ", "abc") },
  { ...updateRelay, name: "modifier un inconnu", path: `/teams/points-relais/${UNKNOWN}`, ...relay("Kiosque", "Gare", "0700000001") },
  { ...updateRelay, name: "modifier, équipe terrain", role: "team_field", ...relay("Kiosque", "Gare", "0700000001") },

  { ...batch, name: "3 cartes offertes", form: lot("3", "0") },
  { ...batch, name: "20 cartes à 10 000 F", form: lot("20") },
  { ...batch, name: "aucune carte", form: lot("0") },
  { ...batch, name: "201 cartes", form: lot("201") },
  { ...batch, name: "quantité vide", form: lot("") },
  { ...batch, name: "quantité à virgule", form: lot("2.5") },
  { ...batch, name: "quantité en lettres", form: lot("dix") },
  { ...batch, name: "200 cartes", form: lot("200") },
  { ...batch, name: "quantité négative", form: lot("-3") },
  { ...batch, name: "quantité avec espaces", form: lot(" 3 ") },
  { ...batch, name: "quantité en hexadécimal", form: lot("0x10") },
  { ...batch, name: "quantité à zéros", form: lot("010") },
  { ...batch, name: "quantité à tiret bas", form: lot("1_0") },
  { ...batch, name: "quantité énorme", form: lot("99999999999999999999") },
  { ...batch, name: "prix vide", form: lot("3", "") },
  { ...batch, name: "prix avec espace", form: lot("3", "10 000") },
  { ...batch, name: "sans prix", form: { "card_batch[quantity]": "3" } },
  { ...batch, name: "prix inconnu", form: lot("3", "5000") },
  { ...batch, name: "relais désactivé", path: `/teams/points-relais/${FERME}/lots`, form: lot("3") },
  { ...batch, name: "relais inconnu", path: `/teams/points-relais/${UNKNOWN}/lots`, form: lot("3") },
  { ...batch, name: "relais inconnu, quantité fausse", path: `/teams/points-relais/${UNKNOWN}/lots`, form: lot("0") },
  { ...batch, name: "direction", role: "school_head", form: lot("3") },

  { ...cancellation, name: "annuler une carte remise", ...cancel("1", "  perdue  au marché ") },
  { ...cancellation, name: "numéro avec N° et espaces", ...cancel("N° 0000 02", "perdue") },
  { ...cancellation, name: "motif vide", ...cancel("1", " ") },
  { ...cancellation, name: "motif trop long", ...cancel("1", "a".repeat(201)) },
  { ...cancellation, name: "carte déjà activée", ...cancel("4", "perdue") },
  { ...cancellation, name: "carte déjà annulée", ...cancel("5", "perdue") },
  { ...cancellation, name: "carte inconnue", ...cancel("99999", "perdue") },
  { ...cancellation, name: "carte inconnue, motif vide", ...cancel("99999", "") },
  { ...cancellation, name: "sans numéro", ...cancel("", "perdue") },
  { ...cancellation, name: "numéro énorme", ...cancel("99999999999999999999999", "perdue") },
  { ...cancellation, name: "numéro négatif", ...cancel("-1", "perdue") },
  { ...cancellation, name: "numéro en lettres", ...cancel("abc", "perdue") },
  { ...cancellation, name: "motif de 200 emojis", ...cancel("1", "😀".repeat(200)) },
  { ...cancellation, name: "élève", role: "student", ...cancel("1", "perdue") },

  { ...remittance, name: "versement", form: paid({}) },
  { ...remittance, name: "versement négatif avec motif", form: paid({ amount_xof: "−10 000", reason: "saisi par erreur" }) },
  { ...remittance, name: "sans date ni référence", form: paid({ received_at: "", reference: "" }) },
  { ...remittance, name: "relais désactivé", form: paid({ relay_point_public_id: FERME }) },
  { ...remittance, name: "négatif sans motif", form: paid({ amount_xof: "-10000" }) },
  { ...remittance, name: "montant nul", form: paid({ amount_xof: "0" }) },
  { ...remittance, name: "montant en lettres", form: paid({ amount_xof: "dix mille" }) },
  { ...remittance, name: "montant trop grand", form: paid({ amount_xof: "12345678901" }) },
  { ...remittance, name: "date illisible", form: paid({ received_at: "31/13/2026" }) },
  { ...remittance, name: "date future", form: paid({ received_at: "2027-01-15" }) },
  { ...remittance, name: "relais inconnu", form: paid({ relay_point_public_id: UNKNOWN }) },
  { ...remittance, name: "tout vide", form: paid({ relay_point_public_id: "", amount_xof: "", received_at: "", reference: "" }) },
  { ...remittance, name: "trop longs", form: paid({ reference: "a".repeat(61), reason: "b".repeat(201) }) },
  { ...remittance, name: "montant à virgule", form: paid({ amount_xof: "10,5" }) },
  { ...remittance, name: "montant avec F", form: paid({ amount_xof: "10 000 F" }) },
  { ...remittance, name: "montant à espaces insécables", form: paid({ amount_xof: "10\u202f000" }) },
  { ...remittance, name: "montant avec plus", form: paid({ amount_xof: "+10000" }) },
  { ...remittance, name: "montant à zéros", form: paid({ amount_xof: "0010000" }) },
  { ...remittance, name: "31 février", form: paid({ received_at: "2026-02-31" }) },
  { ...remittance, name: "date avec heure", form: paid({ received_at: "2026-12-15T10:00" }) },
  { ...remittance, name: "date du jour", form: paid({ received_at: "2026-12-16" }) },
  { ...remittance, name: "date très ancienne", form: paid({ received_at: "0001-01-01" }) },
  { ...remittance, name: "référence sur deux lignes", form: paid({ reference: " a\n b " }) },
  { ...remittance, name: "enseignant", role: "teacher", form: paid({}) },
] satisfies readonly Action[]
