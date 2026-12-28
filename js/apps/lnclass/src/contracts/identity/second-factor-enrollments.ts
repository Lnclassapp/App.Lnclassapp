import { z } from "zod"

/** Le tracé noir d'un QR code, sur un carré de `size` modules. */
export type QrDrawing = { size: number; path: string }
/** Secret : le serveur ne le garde dans aucun cache, l'écran non plus. */
export type SecondFactorEnrollmentModel = { secret: string; qr: QrDrawing }
/** Rendu une seule fois, par l'activation. date : le jour écrit en tête du fichier, « AAAA-MM-JJ ». */
export type BackupCodesModel = { backupCodes: string[]; date: string }

export const SecondFactorEnrollmentBody = z.object({ code: z.string() })
