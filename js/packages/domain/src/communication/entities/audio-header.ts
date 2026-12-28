export type AudioFormat = "mpeg" | "mp4"

/** Marques majeures de la boîte ftyp, selon le téléphone ou le logiciel qui a enregistré. */
const MP4_BRANDS = ["M4A ", "M4B ", "mp41", "mp42", "isom", "iso2", "3gp4", "3gp5", "3gp6", "3g2a", "MSNV", "dash", "f4a "]
const text = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to))

/**
 * Lit le format d'un audio dans ses premiers octets : un MP3 commence par une étiquette ID3, ou par une trame MPEG valide, au
 * début ou après des octets nuls ; un M4A (MP4 ou 3GP) par une boîte ftyp d'une marque connue. Tout le reste (AMR, OGG, WAV) : null.
 */
export const AudioHeader = {
  formatOf(bytes: Uint8Array | null): AudioFormat | null {
    if (bytes === null) return null
    if (text(bytes, 0, 3) === "ID3" || frameAfterPadding(bytes)) return "mpeg"
    return text(bytes, 4, 8) === "ftyp" && MP4_BRANDS.includes(text(bytes, 8, 12)) ? "mp4" : null
  },
}

/** Une trame entière (4 octets) au premier octet non nul ; un remplissage qui va jusqu'au bout n'en a pas. */
function frameAfterPadding(bytes: Uint8Array): boolean {
  const start = bytes.findIndex((byte) => byte !== 0)
  if (start < 0 || start + 4 > bytes.length) return false
  return isFrame(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(start))
}

/** AAAAAAAA AAABBCCD EEEEFFGH IIJJKLMM : synchro, version, couche, débit (0 « libre » et 15 réservé refusés), fréquence. */
function isFrame(word: number): boolean {
  const bitrate = (word >>> 12) & 0b1111
  return (
    word >>> 21 === 0x7ff &&
    ((word >>> 19) & 0b11) !== 0b01 &&
    ((word >>> 17) & 0b11) !== 0b00 &&
    bitrate !== 0 &&
    bitrate !== 15 &&
    ((word >>> 10) & 0b11) !== 0b11
  )
}
