import { choice, exercise, fillBlank, matching, numeric, ordering, type SeedLesson, select, written } from "./build.ts"
import { withMath } from "./math.ts"

const tex = String.raw

const html = tex`
<p>La propriété de Thalès sert à calculer une longueur qu'on ne peut pas mesurer, comme la hauteur d'un arbre.</p>
<h2>1. La propriété</h2>
<p>$ABC$ est un triangle, $M$ est un point de $[AB]$ et $N$ est un point de $[AC]$. Si $(MN)$ est parallèle à $(BC)$, alors :</p>
<p>$\displaystyle \frac{AM}{AB} = \frac{AN}{AC} = \frac{MN}{BC}$</p>
<h2>2. Calculer une longueur</h2>
<p><strong>Exemple.</strong> $AB = 6$ cm, $AC = 9$ cm, $BC = 7{,}5$ cm et $AM = 4$ cm.</p>
<p>$\displaystyle \frac{AM}{AB} = \frac{4}{6} = \frac{2}{3}$, donc $\displaystyle AN = \frac{2}{3} \times 9 = 6$ cm et $\displaystyle MN = \frac{2}{3} \times 7{,}5 = 5$ cm.</p>
<h2>3. La réciproque</h2>
<p>$M$ est sur $[AB]$ et $N$ est sur $[AC]$. Si $\displaystyle \frac{AM}{AB} = \frac{AN}{AC}$, alors $(MN)$ est parallèle à $(BC)$.</p>
<h2>À retenir</h2>
<ul><li>Pars toujours du sommet commun $A$ : $AM$ sur $AB$, jamais $AM$ sur $MB$.</li><li>Vérifie que les droites sont parallèles avant d'utiliser la propriété.</li></ul>
`

const triangle = {
  type: "geometry",
  alt: "Triangle ABC. Le point M se déplace sur le côté AB. Le point N suit sur le côté AC pour que la droite MN reste parallèle à BC. Les longueurs AM, AB, AN et AC et leurs rapports s'affichent au-dessus de la figure.",
  spec: {
    points: [
      { id: "A", x: 2, y: 6 },
      { id: "B", x: 0, y: 0 },
      { id: "C", x: 9, y: 0 },
      { id: "M", x: 1, y: 3, draggable: true },
      { id: "N", x: 5.5, y: 3 },
    ],
    segments: [
      ["A", "B"],
      ["B", "C"],
      ["C", "A"],
      ["M", "N"],
    ],
    labels: [
      { from: "A", to: "M", text: "AM" },
      { from: "A", to: "B", text: "AB" },
      { from: "A", to: "N", text: "AN" },
      { from: "A", to: "C", text: "AC" },
    ],
    constraints: [
      { point: "M", on: "AB" },
      { point: "N", on: "AC", parallel_to: "BC", through: "M" },
    ],
  },
}

const card = { title: "Propriété de Thalès dans un triangle", subject: "Mathématiques" }
const setting = tex`Dans le triangle $ABC$, $M$ est sur $[AB]$, $N$ est sur $[AC]$ et $(MN)$ est parallèle à $(BC)$.`

export const thales: SeedLesson = {
  public_id: "lecon-thales",
  ...card,
  level: "3ème",
  minutes: 10,
  html: withMath(html),
  exercise: exercise(201, { public_id: "exercice-thales", ...card }, [
    choice(
      "single_choice",
      {
        content: `${setting} Quelle égalité est vraie ?`,
        explanation: tex`Chaque rapport part du sommet $A$ : le petit côté sur le grand.`,
      },
      ["AM/AB = AN/AC = MN/BC"],
      ["AM/MB = AN/AC = MN/BC", "AM/AB = AC/AN = MN/BC"],
    ),
    choice(
      "multiple_correct_3",
      {
        content: "Quelles sont les trois conditions à vérifier pour utiliser la propriété de Thalès dans le triangle ABC ?",
        explanation: "La propriété vaut pour tout triangle : l'angle droit n'est pas demandé.",
      },
      ["M est sur le côté [AB]", "N est sur le côté [AC]", "(MN) est parallèle à (BC)"],
      ["Le triangle ABC est rectangle"],
    ),
    numeric(
      {
        content: tex`${setting} On donne $AB = 8$ cm, $AC = 12$ cm et $AM = 2$ cm. Tu peux déplacer $M$ pour voir les rapports rester égaux. Combien mesure $AN$ ?`,
        explanation: tex`$\displaystyle \frac{AN}{12} = \frac{2}{8}$, donc $\displaystyle AN = \frac{12 \times 2}{8} = 3$ cm.`,
      },
      ["3"],
      { unit: "cm", figure: triangle },
    ),
    numeric(
      {
        content: tex`${setting} On donne $AM = 3$ cm, $AB = 7$ cm et $BC = 10$ cm. Combien mesure $MN$, au dixième près ?`,
        explanation: tex`$\displaystyle MN = \frac{3 \times 10}{7} \approx 4{,}3$ cm.`,
      },
      ["4.3"],
      { unit: "cm", tolerance: "0.05" },
    ),
    select(
      {
        content: `${setting} La droite (MN) est ___ à la droite (BC), et le triangle AMN est ___ du triangle ABC.`,
        explanation: tex`Le rapport $\displaystyle \frac{AM}{AB}$ est plus petit que 1 : le triangle $AMN$ est une réduction.`,
        points: "2.0",
      },
      ["parallèle", "perpendiculaire"],
      ["une réduction", "un agrandissement"],
    ),
    matching(
      {
        content: tex`Relie chaque couple de longueurs au rapport $\displaystyle \frac{AM}{AB}$.`,
        explanation: tex`$\displaystyle \frac{2}{8} = \frac{1}{4}$, $\displaystyle \frac{3}{9} = \frac{1}{3}$ et $\displaystyle \frac{5}{10} = \frac{1}{2}$.`,
      },
      [
        ["AM = 2 et AB = 8", "1/4"],
        ["AM = 3 et AB = 9", "1/3"],
        ["AM = 5 et AB = 10", "1/2"],
      ],
    ),
    ordering(
      {
        content: "Remets dans l'ordre les étapes de la rédaction.",
        explanation: "On vérifie les conditions, on écrit les rapports, puis on calcule.",
      },
      [
        "Vérifier la place des points et les droites parallèles",
        "Écrire l'égalité des rapports",
        "Remplacer par les longueurs connues",
        "Calculer la longueur cherchée",
      ],
    ),
    fillBlank(
      {
        content: tex`Quand $M$ est entre $A$ et $B$, le rapport $\displaystyle \frac{AM}{AB}$ s'appelle le coefficient de ___.`,
        explanation: tex`Il est plus petit que 1 : le triangle $AMN$ est une réduction du triangle $ABC$.`,
      },
      ["réduction", "proportionnalité"],
    ),
    written({
      content: tex`$M$ est sur $[AB]$ et $N$ est sur $[AC]$. On donne $AM = 2$, $AB = 5$, $AN = 3$ et $AC = 7{,}5$. Les droites $(MN)$ et $(BC)$ sont-elles parallèles ? Justifie.`,
      explanation: tex`$\displaystyle \frac{AM}{AB} = \frac{2}{5} = 0{,}4$ et $\displaystyle \frac{AN}{AC} = \frac{3}{7{,}5} = 0{,}4$. Les rapports sont égaux, donc $(MN)$ est parallèle à $(BC)$ d'après la réciproque de Thalès.`,
    }),
  ]),
}
