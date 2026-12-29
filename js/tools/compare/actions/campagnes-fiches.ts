import type { Action } from "../lib/compare.ts"

const THALES = "CampThaLes1111"
const DRAFT = "CampBrouiLLon1"
const CLOSED = "CampFermee1111"
const UNKNOWN = "inconnu1111111"
const INVITE = "https://chat.whatsapp.com/ZyXwVuTsRqPoNmLk9876"
const team = { role: "team_content", method: "PATCH" } as const
const at = (campaign: string, action = "") => `/teams/revision-campaigns/${campaign}${action}`

const create = { ...team, method: "POST", path: "/teams/revision-campaigns" } as const
const campaign = (notion: string, shortPath = "", whatsappUrl = INVITE) => ({
  "revision_campaign[notion]": notion,
  "revision_campaign[short_path]": shortPath,
  "revision_campaign[whatsapp_url]": whatsappUrl,
})
const NOTION = "masse-et-poids-d-un-corps-la-masse-d-un-corps"
const path = (value: string) => ({ "revision_campaign[short_path]": value })
const invite = (value: string) => ({ "revision_campaign[whatsapp_url]": value })

const guest = { method: "POST", role: "visitor" } as const

// La correction réussie, puis le numéro et l'impression, tiennent à la session du visiteur : prouvés par les tests d'API.
export default [
  { ...create, name: "créer, adresse automatique", form: campaign(NOTION) },
  { ...create, name: "créer, adresse choisie", form: campaign(NOTION, " /Masse-Poids ") },
  { ...create, name: "créer, équipe", role: "team_admin", form: campaign("la-cellule-le-noyau", "r7", `  ${INVITE}?mode=ac_t `) },
  { ...create, name: "créer, adresse prise", form: campaign(NOTION, "thales") },
  { ...create, name: "créer, adresse réservée", form: campaign(NOTION, "login") },
  { ...create, name: "créer, adresse mal formée", form: campaign(NOTION, "a--b é") },
  { ...create, name: "créer, adresse trop longue", form: campaign(NOTION, "a".repeat(41)) },
  { ...create, name: "créer, notion en brouillon", form: campaign("la-cellule-une-notion-en-brouillon") },
  { ...create, name: "créer, notion inconnue", form: campaign("inconnue") },
  { ...create, name: "créer, leçon archivée", form: campaign("la-respiration-les-echanges-gazeux") },
  { ...create, name: "créer, invitation fausse", form: campaign(NOTION, "", "https://evil.example/chat.whatsapp.com/x") },
  { ...create, name: "créer, tout vide", form: campaign("", "", "") },
  { ...create, name: "créer, enseignant", role: "teacher", form: campaign(NOTION) },
  { ...create, name: "créer, déconnecté", role: "visitor", form: campaign(NOTION) },

  { ...team, name: "renommer un brouillon", path: at(DRAFT), form: path(" Reciproque ") },
  { ...team, name: "même adresse", path: at(DRAFT), form: path("BROUILLON") },
  { ...team, name: "adresse prise", path: at(DRAFT), form: path("Thales") },
  { ...team, name: "adresse réservée", path: at(DRAFT), form: path("teams") },
  { ...team, name: "adresse vide", path: at(DRAFT), form: path(" ") },
  { ...team, name: "adresse mal formée", path: at(DRAFT), form: path("-a") },
  { ...team, name: "renommer une campagne publiée", path: at(THALES), form: path("autre") },
  { ...team, name: "renommer une campagne fermée", path: at(CLOSED), form: path("autre") },
  { ...team, name: "renommer une inconnue", path: at(UNKNOWN), form: path("r100") },
  { ...team, name: "renommer, enseignant", role: "teacher", path: at(DRAFT), form: path("autre") },

  { ...team, name: "publier un brouillon", path: at(DRAFT, "/publish") },
  { ...team, name: "rouvrir", path: at(CLOSED, "/publish") },
  { ...team, name: "publier une campagne ouverte", path: at(THALES, "/publish") },
  { ...team, name: "publier une inconnue", path: at(UNKNOWN, "/publish") },
  { ...team, name: "fermer", path: at(THALES, "/close") },
  { ...team, name: "fermer un brouillon", path: at(DRAFT, "/close") },
  { ...team, name: "fermer une campagne fermée", path: at(CLOSED, "/close") },
  { ...team, name: "fermer, direction", role: "school_head", path: at(THALES, "/close") },

  { ...create, name: "créer, adresse en majuscules", form: campaign(NOTION, " Masse-5E ") },
  { ...create, name: "créer, adresse accentuée", form: campaign(NOTION, "pythagoré") },
  { ...create, name: "créer, adresse sur deux lignes", form: campaign(NOTION, "masse\nautre") },
  { ...create, name: "créer, adresse d'une page du site", form: campaign(NOTION, "aide") },
  { ...create, name: "créer, invitation avec paramètres", form: campaign(NOTION, "masse", `${INVITE}?mode=ems_copy_t`) },
  {
    ...create,
    name: "créer, invitation d'un autre site",
    form: campaign(NOTION, "masse", "https://chat.whatsapp.com.exemple.test/AbCdEfGhIjKlMnOpQr1234"),
  },
  {
    ...create,
    name: "créer, invitation avec script",
    form: campaign(NOTION, "masse", "javascript:alert(1)//https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQr1234"),
  },
  { ...create, name: "créer, invitation sur deux lignes", form: campaign(NOTION, "masse", `${INVITE}\nhttps://exemple.test`) },
  { ...create, name: "créer, invitation entourée d'espaces", form: campaign(NOTION, "masse", `  ${INVITE}  `) },
  { ...create, name: "créer, sans adresse ni invitation", form: { "revision_campaign[notion]": NOTION } },
  { ...create, name: "créer, notion très longue", form: campaign("a".repeat(5000)) },

  { ...team, name: "changer d'invitation", path: at(THALES, "/whatsapp"), form: invite(INVITE) },
  { ...team, name: "même invitation", path: at(THALES, "/whatsapp"), form: invite("https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQr1234") },
  { ...team, name: "invitation d'une campagne fermée", role: "team_field", path: at(CLOSED, "/whatsapp"), form: invite(INVITE) },
  { ...team, name: "invitation fausse", path: at(THALES, "/whatsapp"), form: invite("http://chat.whatsapp.com/abc") },
  { ...team, name: "invitation vide", path: at(THALES, "/whatsapp"), form: invite(" ") },
  { ...team, name: "invitation d'une inconnue", path: at(UNKNOWN, "/whatsapp"), form: invite(INVITE) },
  { ...team, name: "invitation, élève", role: "student", path: at(THALES, "/whatsapp"), form: invite(INVITE) },

  { ...guest, name: "commencer sans jeton", path: "/r/thales/commencer" },
  { ...guest, name: "commencer, jeton faux", path: "/r/thales/commencer", form: { revision_attempt: "faux" } },
  { ...guest, name: "commencer, campagne fermée", path: "/r/fermee/commencer" },
  {
    ...guest,
    name: "corriger une notion sans entraînement",
    path: "/r/thales/corriger",
    form: { digest: "x", "answers[0][blanks][0]": "4,8" },
  },
  { ...guest, name: "commencer, jeton très long", path: "/r/thales/commencer", form: { revision_attempt: "a".repeat(5000) } },
  {
    ...guest,
    name: "commencer, jeton en liste",
    path: "/r/thales/commencer",
    form: { "revision_attempt[]": ["faux"] },
    json: { revision_attempt: ["faux"] },
  },
  {
    ...guest,
    name: "numéro, jeton faux",
    path: "/r/thales/contact",
    form: { revision_contact: "faux", phone: "0701020304", consent: "1" },
  },
  { ...guest, name: "numéro, campagne fermée", path: "/r/fermee/contact", form: { phone: "0701020304" } },
  { ...guest, name: "corriger, brouillon", path: "/r/brouillon/corriger", form: { digest: "x" } },
  { ...guest, name: "numéro sans correction", path: "/r/thales/contact", form: { phone: "0701020304" } },
  { ...guest, name: "numéro sans correction, élève", role: "student", path: "/r/thales/contact", form: { phone: "07" } },
  { ...guest, name: "numéro, campagne inconnue", path: "/r/inconnue/contact", form: { phone: "0701020304" } },
] satisfies readonly Action[]
