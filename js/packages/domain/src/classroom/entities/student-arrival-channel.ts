const ALL = ["standard", "link", "code"] as const

export type StudentArrivalChannel = (typeof ALL)[number]

/** Voies d'arrivée d'un élève dans une classe (classroom_students.joined_via) ; « code » est celui du code de classe (ADR-0109 §4.6). */
export const StudentArrivalChannel = { ALL, WRITABLE: ALL } as const
