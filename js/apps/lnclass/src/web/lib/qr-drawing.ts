import QRCode from "qrcode"
import type { QrDrawing } from "#contracts/identity/second-factor-enrollments.ts"

/**
 * Le tracé d'un QR code, sans HTML à assainir. Correction d'erreurs H par défaut et texte entier en octets, comme RQRCode :
 * sans quoi l'adresse serait découpée et le QR n'aurait pas la même taille.
 */
export function qrDrawing(text: string, errorCorrectionLevel: "H" | "M" = "H"): QrDrawing {
  const { size, data } = QRCode.create([{ data: new TextEncoder().encode(text), mode: "byte" }], { errorCorrectionLevel }).modules
  const rows = Array.from({ length: size }, (_, y) => Array.from(data.subarray(y * size, (y + 1) * size), Number).join(""))
  const runs = rows.flatMap((row, y) => [...row.matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`))
  return { size, path: runs.join("") }
}
