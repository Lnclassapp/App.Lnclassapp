import { expect, test } from "vitest"
import { ArticleRead } from "../../../src/communication/entities/article-read.ts"

const BROWSER = "Mozilla/5.0 (Linux; Android 10; TECNO KE5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"
const isCountable = (userAgent: string | null = BROWSER, headers: Record<string, string | null> = {}) =>
  ArticleRead.isCountable({ userAgent, headers: { get: (name) => headers[name] } })

test("la page ouverte par un navigateur est une lecture", () => {
  expect(isCountable()).toBe(true)
  expect(isCountable(BROWSER, { "Sec-Purpose": null, Purpose: "" })).toBe(true)
  expect(ArticleRead.isCountable({ userAgent: BROWSER, headers: new Headers() })).toBe(true)
})

test.each([
  "Googlebot/2.1",
  "bingbot",
  "Mozilla/5.0 (compatible; YandexSpider)",
  "Yahoo! Slurp",
  "facebookexternalhit/1.1",
  "WhatsApp/2.23.20.0",
  "Mozilla/5.0 (Preview)",
  "curl/8.5.0",
  "Wget/1.21",
  "python-requests/2.31",
  "Mozilla/5.0 HeadlessChrome/120.0",
  "AhrefsBot crawler",
  "",
  " ",
  null,
  // « bot » suivi d'un séparateur
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "Mozilla/5.0 (compatible; AhrefsBot/7.0)",
  "DuckDuckBot-Https/1.1; (+https://duckduckgo.com/duckduckbot)",
  "AdsBot-Google (+http://www.google.com/adsbot.html)",
  "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)",
  "Twitterbot/1.0",
  "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1 Safari/605.1.15 (Applebot/0.1)",
  "Mozilla/5.0 (compatible; Some bot here)",
  // « crawl » suffit
  "Mozilla/5.0 (compatible; SiteCrawler/1.0)",
])("un robot qui se déclare, ou un agent vide, n'est pas une lecture : %s", (userAgent) => {
  expect(isCountable(userAgent)).toBe(false)
})

test.each([
  "Mozilla/5.0 (Linux; Android 10; CUBOT X30 Build/QP1A.190711.020) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.230 Mobile Safari/537.36",
  "Mozilla/5.0 (Linux; Android 12; CUBOT KINGKONG 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
])("un téléphone dont le modèle contient « bot » est une lecture : %s", (userAgent) => {
  expect(isCountable(userAgent)).toBe(true)
})

test("les quatre en-têtes d'un préchargement", () => {
  expect(ArticleRead.PURPOSE_HEADERS).toEqual(["Sec-Purpose", "X-Sec-Purpose", "Purpose", "X-Purpose"])
})

test.each([
  ["Sec-Purpose", "prefetch"],
  ["Sec-Purpose", "prefetch;prerender"],
  ["X-Sec-Purpose", "prefetch"],
  ["Purpose", "Prefetch"],
  ["X-Purpose", "preview"],
  ["X-Purpose", "Preview"],
])("un préchargement ou un aperçu n'est pas une lecture : %s: %s", (name, value) => {
  expect(isCountable(BROWSER, { [name]: value })).toBe(false)
  expect(ArticleRead.isCountable({ userAgent: BROWSER, headers: new Headers({ [name]: value }) })).toBe(false)
})
