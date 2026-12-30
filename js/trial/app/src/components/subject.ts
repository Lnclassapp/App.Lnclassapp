import edhc from "@images/subjects/edhc.svg"
import francais from "@images/subjects/francais.svg"
import generique from "@images/subjects/generique.svg"
import histoire from "@images/subjects/histoire-geographie.svg"
import maths from "@images/subjects/maths.svg"
import philosophie from "@images/subjects/philosophie.svg"
import physique from "@images/subjects/physique-chimie.svg"
import svt from "@images/subjects/svt.svg"

type Illustration = { image: string; tint: string }

// Mêmes dessins et mêmes teintes que SUBJECT_ILLUSTRATIONS (ComponentsHelper) ; l'API ne rend que le nom de la matière.
const ILLUSTRATIONS: [start: string, illustration: Illustration][] = [
  ["math", { image: maths, tint: "bg-tint-indigo" }],
  ["physique", { image: physique, tint: "bg-tint-lilac" }],
  ["svt", { image: svt, tint: "bg-tint-green" }],
  ["sciences de la vie", { image: svt, tint: "bg-tint-green" }],
  ["francais", { image: francais, tint: "bg-tint-yellow" }],
  ["histoire", { image: histoire, tint: "bg-tint-lavender" }],
  ["edhc", { image: edhc, tint: "bg-tint-pink" }],
  ["philo", { image: philosophie, tint: "bg-tint-pink" }],
]

export function illustrationOf(subject: string): Illustration {
  const name = subject
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
  return ILLUSTRATIONS.find(([start]) => name.startsWith(start))?.[1] ?? { image: generique, tint: "bg-mist" }
}
