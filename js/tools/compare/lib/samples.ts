import type { Copy } from "./databases.ts"

// Les valeurs données aux paramètres d'une adresse : la première est celle du compte ordinaire (Awa, M. Koffi, le proviseur) ;
// les suivantes sont celles d'un autre, d'un brouillon, d'une archive, puis une valeur inconnue.
const UNKNOWN = "inconnu1111111"
const id = (...names: string[]): string[] =>
  [...names, "inconnu"].map((name) =>
    name.replace(/[0OIl]/g, (letter) => (letter === "0" || letter === "O" ? "o" : letter === "I" ? "i" : "L")).padEnd(14, "1"),
  )

const SCHOOLS = id("EcoPalmiers", "EcoFlamboya", "EcoLagune", "EcoPort")
const CLASSROOMS = id("C3e1", "CTeD1", "C3eA", "C3e9Arch", "C4e1Passe")
const COURSES = ["thales", "la-cellule", "limites-de-fonctions", "la-respiration", "inconnue"]
const ESSENTIALS = [
  "thales-theoreme-de-thales",
  "la-cellule-la-membrane-plasmique",
  "la-cellule-une-notion-archivee",
  "la-cellule-une-notion-en-brouillon",
  "inconnue",
]
const LEVELS = ["3eme", "tle", "inconnu"]
const SERIES = ["d", "a", "inconnue"]
const STAFF = id("Censeur", "Directrice", "AncienCenseur", "Koffi")
const FOLLOW_UPS = id("RelanceTard", "RelanceFaite")
const CAMPAIGNS = id("CampThales", "CampPoids", "CampBrouillon", "CampFermee")
const SHORT_PATHS = ["thales", "poids", "brouillon", "fermee", "inconnue"]
const JOIN_REQUESTS = id("DemandeEco")

/** « segment qui précède/:paramètre » → valeurs ; à défaut, « :paramètre » seul. */
const VALUES: Readonly<Record<string, readonly string[]>> = {
  "/:short_path": SHORT_PATHS,
  "r/:short_path": SHORT_PATHS,
  "known_device_accounts/:public_id": id("AppareilAwa", "AppareilYann"),
  "accounts/:user_public_id": id("Awa", "Koffi", "Proviseur", "Kadi", "Issa", "Aya"),
  "users/:public_id": id("Awa", "Koffi", "Proviseur", "Issa"),
  "members/:user_public_id": id("Fanta", "Koffi"),
  "drenas/:drena_public_id": id("Drena1", "Drena2"),
  "drenas/:public_id": id("Drena1", "Drena2"),
  ":school_public_id": SCHOOLS,
  "schools/:public_id": SCHOOLS,
  "join-requests/:public_id": JOIN_REQUESTS,
  "classe/:public_id": CLASSROOMS,
  "invite/:public_id": id("SalleBac"),
  "privees/:public_id": id("SalleBac"),
  "invitations/:invitation_id": id("InvEleve", "InvRetiree"),
  "membres/:student_id": id("Awa", "Yann"),
  "devoirs/:sheet": ["devoir-devcours111111", "devoir-lotsujet111111", "devoir-devpasse111111", "devoir-devted11111111", "inconnue"],
  ":classroom_public_id": CLASSROOMS,
  "classrooms/:public_id": CLASSROOMS,
  "students/:student_public_id": id("Awa", "Yann", "Issa", "Aminata"),
  "notes/:student_public_id": id("Awa", "Aminata"),
  "participants/:student_public_id": id("Awa", "Aminata"),
  ":course_slug": COURSES,
  "courses/:slug": COURSES,
  ":sheet": ["notion-thales-theoreme-de-thales", "toute-la-lecon", "sujet-1", "sujet-9", "inconnue"],
  ":essential_slug": ESSENTIALS,
  "essentials/:slug": ESSENTIALS,
  "notions/:slug": ESSENTIALS,
  "assignments/:public_id": id("DevCours", "DevPasse", "DevLot1", "DevArch", "DevTeD"),
  ":post_public_id": id("PostCache", "PostQuestion"),
  ":level_slug": LEVELS,
  "levels/:slug": LEVELS,
  "niveaux/:slug": LEVELS,
  ":series_slug": SERIES,
  "series/:slug": SERIES,
  "matieres/:slug": ["mathematiques", "philosophie", "inconnue"],
  "materials/:slug": ["mathematiques", "philosophie", "inconnue"],
  "exercises/:public_id": id("ThaX8z", "ThaX1z", "PoidsX5z", "CeX1z", "BrouX1z", "ArchX1z"),
  ":exercise_public_id": id("ThaX8z", "ThaX1z", "PoidsX5z", "CeX1z", "BrouX1z", "ArchX1z"),
  "sessions/:public_id": id("Copie7z", "Copie1z", "Copie18z", "Copie23z", "Copie25z"),
  "exercise_sessions/:public_id": id("Copie7z", "Copie1z", "Copie23z"),
  "images/:public_id": id("ImgFiche", "ImgCouverture"),
  "blog/:slug": ["bien-reviser-avant-le-devoir", "comprendre-ses-erreurs", "article-en-brouillon", "article-archive", "inconnu"],
  "blog/:public_id": id("ArtReviser", "ArtBrouillon", "ArtArchive"),
  "announcements/:public_id": id(
    "MsgEleves",
    "MsgTous",
    "MsgProfs",
    "MsgDirection",
    "MsgClasses",
    "MsgRetire",
    "MsgArchive",
    "MsgBrouillon",
    "MsgProgramme",
  ),
  ":kind": ["image", "audio"],
  ":format": ["json"],
  "holidays/:public_id": id("CongesNoel", "CongesTouss"),
  "level-classrooms/:public_id": CLASSROOMS,
  "classroom-archivals/:public_id": CLASSROOMS,
  "classroom-settings/:public_id": CLASSROOMS,
  ":staff_member_public_id": STAFF,
  "staff/:public_id": STAFF,
  "imports/:public_id": id("ImpLecon1", "ImpEcoles", "ImpRefuse", "ImpEchec", "ImpClasses"),
  "revision-campaigns/:public_id": CAMPAIGNS,
  ":revision_campaign_public_id": CAMPAIGNS,
  "announcement-illustrations/:public_id": id("DessinLivre", "DessinRetire"),
  "contacts/:public_id": id("ContactAdjoua", "ContactAncien"),
  ":follow_up_public_id": FOLLOW_UPS,
  "generations/:public_id": id("GenBrief", "GenMessage", "GenRapport"),
  "pedagogy-reports/:public_id": id("GenRapport", "GenBrief"),
  ":relay_point_public_id": id("RelaisMarche", "RelaisFerme"),
  "points-relais/:public_id": id("RelaisMarche", "RelaisFerme"),
  "lots/:public_id": id("LotCartes"),
  "teachers/:public_id": id("Koffi", "Mariam", "Serge", "Estelle"),
}

/** La salle, sa nature, ses séances et ses questions vont ensemble. */
const ROOMS: readonly { room: string; seances: readonly string[]; recre: readonly string[] }[] = [
  {
    room: "classe/CTeD1111111111",
    seances: id("SeanceCours", "SeanceVenir", "SeanceNotee", "SeanceFinie", "SeancePrivee"),
    recre: id("PostQuestion", "PostAnnonce", "PostCache", "PostSalle"),
  },
  { room: "privees/SaLLeBac111111", seances: id("SeancePrivee"), recre: id("PostSalle", "PostInvite") },
  { room: "invite/SaLLeBac111111", seances: id("SeancePrivee"), recre: id("PostSalle") },
  { room: "classe/C3e11111111111", seances: id("SeanceCours"), recre: id("PostQuestion") },
  { room: `classe/${UNKNOWN}`, seances: id("SeanceCours"), recre: id("PostQuestion") },
]

/** Adresses qui n'ont de sens qu'avec leur extension. */
const EXACT: Readonly<Record<string, string>> = { "/manifest": "/manifest.json", "/service-worker": "/service-worker.js" }

/** Une semaine finie que le cockpit propose, puis une date qui n'est pas un lundi. */
const WEEKS = ["week=2026-11-30", "week=2026-12-02"]
/** Les filtres des fiches publiques : la page des chiffres et celle des numéros lisent les mêmes. */
const SHEET_FILTERS = [
  ...["7d", "30d", "90d", "year", "inconnu"].map((period) => `period=${period}`),
  ...["facebook", "whatsapp", "direct", "unknown", "inconnu"].map((source) => `source=${source}`),
  "publication=rentree",
  "campaign=CampThaLes1111",
  "period=year&campaign=CampPoids11111",
  "notion=thales-theoreme-de-thales",
  "notion=inconnue",
]

/** Les états qu'une adresse ne montre qu'avec des paramètres : ajoutés aux échantillons de la route. */
const QUERIES: Readonly<Record<string, readonly string[]>> = {
  "/teacher-signup": ["confirmed=1", "school_q=palmiers"],
  "/students/classroom/change/confirm": ["link_token=:link", "link_token=inconnu"],
  // Élève, enseignant invité, révoqué, inconnu, mal écrit.
  "/salle-de-revision/rejoindre": [
    "code=e1e1000000000001",
    "code=acacacacacacacac00000000000000000000000000000002",
    "code=e1e1000000000002",
    "code=0123456789abcdef",
    "code=inconnu",
  ],
  "/classrooms/:classroom_public_id/assignments/new": ["assignable_key=ThaX8z11111111", "assignable_key=inconnu"],
  "/teams/schools/code-regenerations/new": ["target=school_codes", "target=classroom_links", "target=school_codes&status=active"],
  "/teams/imports": ["kind=course_tree", "kind=schools"],
  "/teams/imports/new": ["kind=course_tree", "kind=schools", "kind=classrooms", "kind=inconnu"],
  "/courses": ["material=mathematiques", "material=svt", "search=thal", "page=2"],
  "/niveaux/:slug": ["page=2"],
  "/teams/schools": ["search=palmiers", "status=active", "status=draft", "archives=1", "stage=pilot", "page=2"],
  "/teams/dashboard": WEEKS,
  "/teams/dashboard/retention": [
    ...WEEKS,
    "population=students",
    "population=teachers",
    "split=level",
    "split=source",
    "split=school",
    "split=inconnu",
  ],
  "/teams/dashboard/funnel": [...WEEKS, "population=students", "population=teachers"],
  "/teams/dashboard/features": [...WEEKS, "population=students", "population=teachers"],
  "/teams/dashboard/contents": [...WEEKS, "more=1"],
  "/teams/dashboard/school_health": [...WEEKS, "filter=all", "filter=down", "filter=down&more=1"],
  "/teams/dashboard/users": [
    ...["students", "teachers", "school_admins", "inconnu"].map((role) => `role=${role}`),
    ...["new_7d", "active", "inactive_14d", "never_active", "heavy", "inconnu"].map((segment) => `segment=${segment}`),
    "app=installed",
    "app=not_installed",
    "school=EcoPaLmiers111",
    "classroom=C3e11111111111",
    "role=students&segment=active&school=EcoPaLmiers111",
    "page=2",
  ],
  "/teams/dashboard/activity": [
    ...["today", "yesterday", "7d", "30d", "90d", "inconnu"].map((period) => `period=${period}`),
    "period=custom&from=2026-11-20&to=2026-12-10",
    "period=custom&from=2026-12-10&to=2026-11-20",
    "period=custom&from=hier",
    ...["student", "teacher", "school_admin"].map((role) => `period=30d&role=${role}`),
    "period=30d&school=EcoPaLmiers111",
    "period=90d&population=students&cohort_from=2026-10-05&cohort_to=2026-10-11",
    "period=30d&all_days=1",
  ],
  "/teams/accounts": ["contact=0100000001", "contact=0199999999"],
  "/teams/follow-ups": ["tab=orphans", "tab=signals", "scope=all"],
  "/teams/dashboard/fiches": SHEET_FILTERS,
  "/teams/dashboard/fiches/contacts": [...SHEET_FILTERS, "page=2", "page=9", "campaign=CampPoids11111&page=2"],
  "/teams/schools/:school_public_id/interactions": ["page=2", "page=9"],
  "/matieres/:slug": ["niveau=3eme", "niveau=tle&serie=d", "niveau=inconnu", "serie=d", "page=2", "page=abc"],
  "/": ["utm_source=facebook&utm_campaign=rentree", "src=tiktok", "utm_source=a&utm_source=facebook", "utm_source[]=facebook"],
  "/r/:short_path": ["utm_source=facebook&utm_campaign=rentree", "src=tiktok", "utm_source=a&utm_source=facebook", "utm_source[]=facebook"],
  "/r/:short_path/groupe": ["from=sheet", "from=result", "from=print", "from=ailleurs"],
  "/student/fiches": ["page=2", "page=-1", "page=abc", "page[]=2"],
  "/schools/search": ["q=palmiers", "q=xyz", "q=xyz&q=palmiers"],
  "/classrooms/:public_id": ["q=awa", "state=late", "badge=gold", "q=xyz&q=awa"],
  "/sessions/:public_id/result": ["return_to=sheet&sheet=sujet-1", "return_to=autre&sheet=sujet-1", "return_to[]=sheet&sheet=sujet-1"],
  "/school-admin/classrooms": ["q=3"],
  "/school-admin/students/search": ["q=awa", "q=xyz"],
  "/school-admin/levels/:slug": ["archives=1"],
  "/announcements": ["page=2"],
}

/** Les liens dérivés par la graine se lisent dans la base. */
const LINKS: Readonly<Record<string, string>> = {
  "i/:token": "SELECT referral_token AS value FROM teacher_profiles WHERE referral_token IS NOT NULL ORDER BY user_id LIMIT 1",
  "join/:token": "SELECT invite_token AS value FROM teacher_schools WHERE invite_token IS NOT NULL ORDER BY id LIMIT 2",
  "c/:code": "SELECT link_token AS value FROM classrooms WHERE public_id ~ '^C(3e11|3e9A|4e1P|3ePL)' ORDER BY id",
  "classroom-codes/:code": "SELECT join_code AS value FROM classrooms WHERE public_id ~ '^C(3e11|3e9A|3ePL)' ORDER BY id",
  "questions/:public_id": "SELECT public_id AS value FROM question_images ORDER BY id LIMIT 1",
  "motives/:motive": "SELECT motive AS value FROM push_motive_settings ORDER BY motive LIMIT 1",
}
const INVITATIONS = [
  "invitation-equipe-0000000000000001",
  "invitation-direction-00000000001",
  "invitation-revoquee-000000000001",
  "invitation-expiree-0000000000001",
  "inconnue",
]

export type Samples = (method: string, path: string) => string[]

export async function samplesFrom(copy: Pick<Copy, "query">): Promise<Samples> {
  const values: Record<string, readonly string[]> = { ...VALUES, "invitations/:token": INVITATIONS }
  for (const [key, sql] of Object.entries(LINKS))
    values[key] = [...(await copy.query<{ value: string }>(sql)).map((row) => row.value), "inconnu"]
  const link =
    (await copy.query<{ value: string }>("SELECT link_token AS value FROM classrooms WHERE public_id ~ '^C3e2' LIMIT 1"))[0]?.value ?? ""
  return (method, path) => {
    const addresses = expand(EXACT[path] ?? path, values)
    // Une écriture à la même adresse n'a pas ces états : seul Rails y lirait les paramètres de l'adresse.
    if (method !== "GET") return addresses
    return [
      ...addresses,
      ...(QUERIES[path] ?? []).flatMap((query) => addresses.slice(0, 2).map((address) => `${address}?${query.replace(":link", link)}`)),
    ]
  }
}

/** « /a/:x/b/:y » → la combinaison ordinaire, puis un paramètre changé à la fois. « (/:z) » facultatif : sans, puis avec. */
export function expand(path: string, values: Readonly<Record<string, readonly string[]>>): string[] {
  const optional = /\(([^)]*)\)/.exec(path)
  if (optional) return [...expand(path.replace(optional[0], ""), values), ...expand(path.replace(optional[0], optional[1] ?? ""), values)]
  if (path.includes("/:kind/:room_public_id"))
    return ROOMS.flatMap(({ room, seances, recre }) =>
      expand(path.replace(":kind/:room_public_id", room), { ...values, "seances/:public_id": seances, "recre/:public_id": recre }),
    )
  const parts = path.split("/")
  const choices = parts.map((part, index) => {
    const name = /:\w+/.exec(part)?.[0]
    if (!name) return [part]
    const known = values[`${parts[index - 1] ?? ""}/${name}`] ?? values[name]
    if (!known) throw new Error(`samples.ts : aucune valeur pour ${name} dans ${path}`)
    return known.map((value) => part.replace(name, value))
  })
  const ordinary = choices.map((options) => options[0] ?? "")
  const varied = choices.flatMap((options, index) => options.slice(1).map((value) => ordinary.with(index, value)))
  return [...new Set([ordinary, ...varied].map((combination) => combination.join("/")))]
}
