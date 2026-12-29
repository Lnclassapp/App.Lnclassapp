import QRCode from "qrcode"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import { ClassJoinQr, qrUrl } from "#web/screens/classroom/join-qr-helper.ts"

const LINK = "http://test.host/c/abc123token"
const drawn = () => renderToStaticMarkup(<ClassJoinQr joinUrl={LINK} />)

it("dessine le lien de classe marqué s=qr, au niveau M, noir sur blanc", () => {
  const { size, data } = QRCode.create(`${LINK}?s=qr`, { errorCorrectionLevel: "M" }).modules
  const svg = drawn()
  expect(svg).toMatch(new RegExp(`^<svg viewBox="0 0 ${size} ${size}"`))
  expect(svg).toContain(`<rect width="${size}" height="${size}" fill="#fff">`)
  const cells = new Uint8Array(size * size)
  for (const [, x, y, width] of svg.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
    const start = Number(y) * size + Number(x)
    cells.fill(1, start, start + Number(width))
  }
  expect([...cells]).toEqual(Array.from(data, Number))
})

it("n'écrit dans le QR que le lien de classe", () => {
  const create = vi.spyOn(QRCode, "create")
  drawn()
  const bytes = new TextEncoder().encode("http://test.host/c/abc123token?s=qr")
  expect(create.mock.calls.map(([segments]) => segments)).toEqual([[{ data: bytes, mode: "byte" }]])
  expect(qrUrl(LINK)).toBe("http://test.host/c/abc123token?s=qr")
})
