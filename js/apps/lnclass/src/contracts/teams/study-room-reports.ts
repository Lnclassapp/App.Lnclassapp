import { z } from "zod"

export type StudyRoomReportsModel = { posts: { publicId: string; author: string | null; room: string; body: string }[] }

export const StudyRoomReportBody = z.object({ operation: z.string().default("").catch("") })
