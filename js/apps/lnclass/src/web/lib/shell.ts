export const ROLES = ["student", "teacher", "team", "school_admin"] as const
export type Role = (typeof ROLES)[number]

/** Les éléments du détail, séparés, pour le message prêt de WhatsApp (UDR-0128). */
export type ShellAbout = {
  gender: "male" | "female" | null
  classroom: string | null
  material: string | null
  school: string | null
  sigle: string | null
  materialNames: string[] | null
}

/** Ce que le cadre affiche de la personne connectée (`Queries::Identity::ShellUserQuery`). */
export type ShellUser = {
  name: string
  role: Role
  detail: string | null
  avatarUrl: string | null
  publicId: string | null
  about: ShellAbout | null
}

export type TeacherSchool = { publicId: string; name: string; sigle: string | null; current: boolean }

export type SupportConfig = { whatsapp: string | null; phone: string | null; hours: string | null; whatsappReply: string | null }

export type PublicPage = "mission" | "privacy" | "terms" | "sales_terms"

/** Réponse de `GET /api/shell` : ce que les layouts de Rails lisent à chaque page, demandé une seule fois par l'écran. */
export type ShellModel = {
  user: ShellUser | null
  teacherSchools: TeacherSchool[]
  /** `study_room_enabled?`, `crm_navigation?`, `billing_beta_open?`, `first_exercise_prompt?` */
  studyRoom: boolean
  crm: boolean
  billingBeta: boolean
  firstExercisePrompt: boolean
  /** La clé d'appareil du compte, opaque ; null sans connexion. */
  offlineKey: string | null
  support: SupportConfig
  /** Au moins un article publié ; pages publiques en ligne, dans l'ordre de Rails. */
  blog: boolean
  publicPages: PublicPage[]
  /** La coque Android d'où vient la requête. */
  app: "android_student" | "android_teacher" | null
  outdatedBrowser: boolean
  /** Une déconnexion vient d'avoir lieu : la page demande, une fois affichée, que le navigateur vide son cache. */
  clearCache: boolean
}

export const EMPTY_SHELL: ShellModel = {
  user: null,
  teacherSchools: [],
  studyRoom: false,
  crm: false,
  billingBeta: true,
  firstExercisePrompt: false,
  offlineKey: null,
  support: { whatsapp: null, phone: null, hours: null, whatsappReply: null },
  blog: false,
  publicPages: [],
  app: null,
  outdatedBrowser: false,
  clearCache: false,
}

/** Prénom de salutation : le premier mot du nom. */
export const firstName = (user: Pick<ShellUser, "name">): string => user.name.trim().split(/\s+/)[0] ?? ""
