/**
 * String#strip de Ruby : les espaces ASCII et l'octet nul. (?<!…) : sans lui, chaque blanc d'une longue suite relance la
 * recherche, et 100 000 espaces au milieu d'un texte bloquent le serveur plusieurs secondes.
 */
export const strip = (text: string): string => text.replace(/^[\0\t-\r ]+|(?<![\0\t-\r ])[\0\t-\r ]+$/g, "")
/** String#squish et blank? de Rails : les espaces d'Unicode ([[:space:]]). */
export const squish = (text: string): string => strip(text.replace(/\p{White_Space}+/gu, " "))
export const isBlank = (text: string | null): boolean => text === null || /^\p{White_Space}*$/u.test(text)
/** Object#presence d'un texte : vide ou fait d'espaces, il vaut null. */
export const presence = (text: string | null): string | null => (isBlank(text) ? null : text)
/** Ordre de String#<=> : octet par octet. */
export const compareText = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b))
/** String#length de Ruby : des caractères, pas des unités UTF-16. */
export const charLength = (text: string | null): number => (text === null ? 0 : [...text].length)

/** Les approximations d'I18n, rangées par remplacement ; « Ae » et « Oe » viennent de la règle française de rails-i18n. */
const APPROXIMATIONS = new Map(
  Object.entries({
    A: "ÀÁÂÃÄÅĀĂĄ",
    Ae: "Æ",
    C: "ÇĆĈĊČ",
    D: "ÐĎĐ",
    E: "ÈÉÊËĒĔĖĘĚ",
    G: "ĜĞĠĢ",
    H: "ĤĦ",
    I: "ÌÍÎÏĨĪĬĮİ",
    IJ: "Ĳ",
    J: "Ĵ",
    K: "Ķ",
    L: "ĹĻĽĿŁ",
    N: "ÑŃŅŇ",
    NG: "Ŋ",
    O: "ÒÓÔÕÖØŌŎŐǪǬ",
    Oe: "Œ",
    R: "ŔŖŘ",
    S: "ŚŜŞŠ",
    SS: "ẞ",
    T: "ŢŤŦ",
    Th: "Þ",
    U: "ÙÚÛÜŨŪŬŮŰŲ",
    W: "Ŵ",
    Y: "ÝŶŸ",
    Z: "ŹŻŽ",
    a: "àáâãäåāăą",
    ae: "æ",
    c: "çćĉċč",
    d: "ðďđ",
    e: "èéêëēĕėęě",
    g: "ĝğġģ",
    h: "ĥħ",
    i: "ìíîïĩīĭįı",
    ij: "ĳ",
    j: "ĵ",
    k: "ķĸ",
    l: "ĺļľŀł",
    n: "ñńņň",
    "'n": "ŉ",
    ng: "ŋ",
    o: "òóôõöøōŏőǫǭ",
    oe: "œ",
    r: "ŕŗř",
    s: "śŝşš",
    ss: "ß",
    t: "ţťŧ",
    th: "þ",
    u: "ùúûüũūŭůűų",
    w: "ŵ",
    x: "×",
    y: "ýÿŷ",
    z: "źżž",
  }).flatMap(([ascii, letters]) => [...letters].map((letter) => [letter, ascii] as const)),
)

/** ActiveSupport::Inflector.transliterate : forme composée (NFC), puis la table ; « ? » pour tout autre caractère non ASCII. */
export const transliterate = (text: string): string =>
  text.normalize("NFC").replace(/[^\0-\x7f]/gu, (letter) => APPROXIMATIONS.get(letter) ?? "?")

/** String#parameterize : « Physique Chimie » → « physique-chimie ». */
export const parameterize = (text: string): string =>
  transliterate(text)
    .replace(/[^a-z0-9\-_]+/gi, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()

/** Clé de doublon d'un nom importé : squish, minuscules, sans accents. */
export const NaturalKey = {
  normalize: (text: string | null): string => transliterate(squish(text ?? "")).toLowerCase(),
  /** Clé d'un nom de cours : ni la casse, ni les accents, ni les espaces ne distinguent deux cours (décision du porteur). */
  compact: (text: string | null): string => NaturalKey.normalize(text).replaceAll(" ", ""),
}
