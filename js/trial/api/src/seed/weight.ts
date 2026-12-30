import { choice, exercise, fillBlank, matching, numeric, ordering, type SeedLesson, select, written } from "./build.ts"
import { withMath } from "./math.ts"

const tex = String.raw

const html = tex`
<p>Au marché, on dit « ce sac pèse 25 kilos ». En physique, les kilogrammes mesurent la masse, pas le poids.</p>
<h2>1. La masse</h2>
<p>La masse d'un corps ne change pas quand on le déplace. Elle se mesure avec une balance, en kilogrammes (kg).</p>
<h2>2. Le poids</h2>
<p>Le poids d'un corps est l'attraction que la Terre exerce sur lui. Il se mesure avec un dynamomètre, en newtons (N).</p>
<ul><li>Point d'application : le centre de gravité du corps.</li><li>Direction : la verticale du lieu.</li><li>Sens : du haut vers le bas.</li></ul>
<h2>3. La relation entre les deux</h2>
<p>$P = m \times g$, avec $P$ en newtons, $m$ en kilogrammes et $g$ en newtons par kilogramme (N/kg).</p>
<p>$g$ est l'intensité de la pesanteur. Sur la Terre, $g \approx 10$ N/kg. Sur la Lune, $g \approx 1{,}6$ N/kg.</p>
<p><strong>Exemple.</strong> Un sac de 25 kg a un poids $P = 25 \times 10 = 250$ N. À l'inverse, $\displaystyle m = \frac{P}{g} = \frac{250}{10} = 25$ kg.</p>
`

const card = { title: "Masse et poids d'un corps", subject: "Physique-Chimie" }

export const weight: SeedLesson = {
  public_id: "lecon-masse-poids",
  ...card,
  level: "3ème",
  minutes: 8,
  html: withMath(html),
  exercise: exercise(301, { public_id: "exercice-masse-poids", ...card }, [
    choice(
      "true_false",
      {
        content: "Quand on emporte un corps sur la Lune, sa masse change.",
        explanation: "C'est faux : la masse ne change pas. C'est le poids qui devient environ six fois plus petit.",
      },
      ["Faux"],
      ["Vrai"],
    ),
    choice(
      "single_choice",
      {
        content: "Quel appareil mesure le poids d'un corps ?",
        explanation: "La balance mesure la masse ; le dynamomètre mesure une force, comme le poids.",
      },
      ["Le dynamomètre"],
      ["La balance", "Le thermomètre", "Le voltmètre"],
    ),
    choice(
      "multiple_correct_2",
      {
        content: "Quelles sont les deux phrases vraies sur le poids d'un corps ?",
        explanation: "Le poids est vertical, dirigé vers le bas, et se mesure en newtons.",
      },
      ["Sa direction est verticale", "Son sens est du haut vers le bas"],
      ["Il se mesure en kilogrammes", "Sa direction est horizontale"],
    ),
    numeric(
      {
        content: "Un sac de riz a une masse de 50 kg. Quel est son poids, avec g = 10 N/kg ?",
        explanation: tex`$P = m \times g = 50 \times 10 = 500$ N.`,
      },
      ["500"],
      { unit: "N" },
    ),
    select({ content: "L'unité du poids est ___.", explanation: "Le poids est une force : il se mesure en newtons." }, [
      "le newton",
      "le kilogramme",
      "le litre",
    ]),
    matching(
      {
        content: "Relie chaque grandeur à son unité.",
        explanation: tex`On retrouve l'unité de $g$ avec $\displaystyle g = \frac{P}{m}$ : des newtons par kilogramme.`,
      },
      [
        ["La masse", "kilogramme (kg)"],
        ["Le poids", "newton (N)"],
        ["L'intensité de la pesanteur", "newton par kilogramme (N/kg)"],
      ],
    ),
    ordering(
      {
        content: "Remets dans l'ordre les étapes de la mesure d'un poids.",
        explanation: "On règle l'appareil avant d'accrocher l'objet, et on lit quand rien ne bouge.",
      },
      [
        "Vérifier que le dynamomètre indique zéro",
        "Suspendre l'objet au crochet",
        "Attendre que l'objet ne bouge plus",
        "Lire la valeur en newtons",
      ],
    ),
    fillBlank(
      {
        content: "Le poids d'un corps s'applique en son centre de ___.",
        explanation: "C'est le centre de gravité, aussi appelé centre de masse.",
      },
      ["gravité", "masse"],
    ),
    written({
      content: "Un élève dit : « Mon poids est de 45 kg. » Explique son erreur, puis calcule son poids avec g = 10 N/kg.",
      explanation: tex`45 kg est sa masse, car le kilogramme est l'unité de masse. Son poids est $P = 45 \times 10 = 450$ N.`,
    }),
  ]),
}
