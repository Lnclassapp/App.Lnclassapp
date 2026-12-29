import QRCode from "qrcode"
import { createElement, useMemo } from "react"

/** `SignupSource::QR_TAG` : dit que l'élève est venu par le QR, et non par le lien copié. */
const QR_TAG = "qr"
export const qrUrl = (joinUrl: string): string => `${joinUrl}?s=${QR_TAG}`

/** `class_join_qr_svg` : le QR du lien de classe, noir sur blanc dans tous les thèmes ; rien d'autre que le lien n'y est écrit. */
export function ClassJoinQr({ joinUrl }: { joinUrl: string }) {
  const { size, path } = useMemo(() => drawing(qrUrl(joinUrl)), [joinUrl])
  return createElement(
    "svg",
    { viewBox: `0 0 ${size} ${size}`, shapeRendering: "crispEdges", "aria-hidden": true, focusable: false },
    createElement("rect", { width: size, height: size, fill: "#fff" }),
    createElement("path", { d: path, fill: "#000" }),
  )
}

function drawing(text: string): { size: number; path: string } {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules
  const rows = Array.from({ length: size }, (_, y) => Array.from(data.subarray(y * size, (y + 1) * size), Number).join(""))
  const runs = rows.flatMap((row, y) => [...row.matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`))
  return { size, path: runs.join("") }
}
