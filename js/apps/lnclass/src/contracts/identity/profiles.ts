type OwnAccount = {
  displayName: string
  photoUrl: string | null
  /** « 07 01 02 03 04 » */
  groupedContact: string | null
  registeredOn: string
}

/** La ligne « Notifications » ; null sans clé d'envoi, dans la coque Android, ou avant un premier « Oui ». */
export type PushRowModel = { vapidKey: string; state: "on" | "off" }

export type StudentProfileModel = OwnAccount & {
  role: "student"
  /** La couleur de l'avatar sans photo. */
  publicId: string
  classroomName: string | null
  schoolName: string | null
  push: PushRowModel | null
}
/** Les rappels de l'enseignant ; « none » : jamais activés. null sans clé d'envoi ou dans la coque Android. */
export type TeacherPushModel = { vapidKey: string; state: "none" | "on" | "off" }

/** ambassadorOf : le nombre de collègues parrainés, seulement à partir du seuil. */
export type TeacherProfileModel = OwnAccount & {
  role: "teacher"
  materialNames: string[]
  ambassadorOf: number | null
  push: TeacherPushModel | null
}
export type SchoolAdminProfileModel = OwnAccount & { role: "school_admin"; schoolName: string | null }
export type TeamProfileModel = OwnAccount & { role: "team"; teamRole: string | null }
export type ProfileModel = StudentProfileModel | TeacherProfileModel | SchoolAdminProfileModel | TeamProfileModel
