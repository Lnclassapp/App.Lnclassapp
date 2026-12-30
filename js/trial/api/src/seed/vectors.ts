import { choice, exercise, fillBlank, matching, numeric, ordering, type SeedLesson, select, written } from "./build.ts"
import { withMath } from "./math.ts"

const tex = String.raw

export const vectorsSource = tex`
<p>Avec un repère, un déplacement devient deux nombres. Tu peux alors calculer une distance ou un milieu sans mesurer.</p>
<h2>1. Les coordonnées d'un vecteur</h2>
<p>Le plan est muni d'un repère orthonormé $(O\,;\,I\,;\,J)$. Pour deux points $A(x_A\,;\,y_A)$ et $B(x_B\,;\,y_B)$ :</p>
<p>$\displaystyle \overrightarrow{AB}\begin{pmatrix} x_B - x_A \\ y_B - y_A \end{pmatrix}$</p>
<p><strong>Exemple.</strong> Avec $A(1\,;\,2)$ et $B(4\,;\,6)$, on obtient $\displaystyle \overrightarrow{AB}\begin{pmatrix} 4 - 1 \\ 6 - 2 \end{pmatrix}$, donc $\displaystyle \overrightarrow{AB}\begin{pmatrix} 3 \\ 4 \end{pmatrix}$.</p>
<figure>
<svg viewBox="0 0 240 310" width="240" height="310" role="img" aria-label="Dans un repère, le vecteur AB va du point A(1 ; 2) au point B(4 ; 6) : 3 unités vers la droite et 4 unités vers le haut.">
<g fill="none" stroke="currentColor" stroke-width="1.5"><path d="M30 300V20M10 280H230"/><path d="M66 276v8M102 276v8M138 276v8M174 276v8M210 276v8M26 244h8M26 208h8M26 172h8M26 136h8M26 100h8M26 64h8M26 28h8"/></g>
<path d="M66 208H174V64" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4"/>
<path d="M66 208L170 69.3" fill="none" stroke="#1d4ed8" stroke-width="3"/><path d="M174 64L172 75L164 69Z" fill="#1d4ed8" stroke="#1d4ed8"/>
<g fill="currentColor" font-size="15" font-family="sans-serif"><text x="48" y="212">A</text><text x="180" y="60">B</text><text x="116" y="226">3</text><text x="180" y="142">4</text><text x="14" y="297">O</text><text x="62" y="300">I</text><text x="12" y="249">J</text></g>
</svg>
<figcaption>De A à B : 3 vers la droite, 4 vers le haut.</figcaption>
</figure>
<h2>2. Vecteurs égaux et vecteurs colinéaires</h2>
<ul>
<li>Deux vecteurs sont égaux quand ils ont les mêmes coordonnées. $\overrightarrow{AB} = \overrightarrow{CD}$ veut dire que $ABDC$ est un parallélogramme (si les points ne sont pas alignés).</li>
<li>Les vecteurs $\displaystyle \vec{u}\begin{pmatrix} x \\ y \end{pmatrix}$ et $\displaystyle \vec{v}\begin{pmatrix} x' \\ y' \end{pmatrix}$ sont colinéaires quand $xy' - x'y = 0$.</li>
<li>Ils sont orthogonaux quand $xx' + yy' = 0$.</li>
<li>Relation de Chasles : $\overrightarrow{AB} + \overrightarrow{BC} = \overrightarrow{AC}$.</li>
</ul>
<h2>3. Le milieu d'un segment</h2>
<p>Le milieu $M$ de $[AB]$ a pour coordonnées $\displaystyle x_M = \frac{x_A + x_B}{2}$ et $\displaystyle y_M = \frac{y_A + y_B}{2}$.</p>
<h2>4. La distance entre deux points</h2>
<p>$\displaystyle AB = \sqrt{(x_B - x_A)^2 + (y_B - y_A)^2}$</p>
<p><strong>Exemple.</strong> $AB = \sqrt{3^2 + 4^2} = \sqrt{25} = 5$.</p>
<h2>À retenir</h2>
<table>
<thead><tr><th scope="col">Tu cherches</th><th scope="col">Tu calcules</th><th scope="col">Avec A(1 ; 2) et B(4 ; 6)</th></tr></thead>
<tbody>
<tr><th scope="row">Le vecteur</th><td>arrivée moins départ</td><td>$\displaystyle \overrightarrow{AB}\begin{pmatrix} 3 \\ 4 \end{pmatrix}$</td></tr>
<tr><th scope="row">Le milieu</th><td>la moyenne</td><td>$\displaystyle M\left(\frac{5}{2}\,;\,4\right)$</td></tr>
<tr><th scope="row">La distance</th><td>la racine carrée de la somme des carrés</td><td>$AB = 5$</td></tr>
</tbody>
</table>
`

// D part d'une mauvaise place : l'élève le glisse jusqu'à ce que les deux rapports affichés valent 1.
const parallelogram = {
  type: "geometry",
  alt: "Quadrilatère ABDC dans un repère, avec A(0 ; 0), B(4 ; 1) et C(1 ; 3). Le point D se déplace. Les longueurs des quatre côtés et les rapports des côtés opposés s'affichent au-dessus de la figure.",
  spec: {
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 4, y: 1 },
      { id: "C", x: 1, y: 3 },
      { id: "D", x: 7, y: 3, draggable: true },
    ],
    segments: [
      ["A", "B"],
      ["B", "D"],
      ["D", "C"],
      ["C", "A"],
    ],
    labels: [
      { from: "A", to: "B", text: "AB" },
      { from: "C", to: "D", text: "CD" },
      { from: "A", to: "C", text: "AC" },
      { from: "B", to: "D", text: "BD" },
    ],
  },
}

const card = { title: "Coordonnées d'un vecteur", subject: "Mathématiques" }

export const vectors: SeedLesson = {
  public_id: "lecon-vecteurs",
  ...card,
  level: "3ème",
  minutes: 12,
  html: withMath(vectorsSource),
  exercise: exercise(101, { public_id: "exercice-vecteurs", ...card }, [
    choice(
      "single_choice",
      {
        content: tex`On donne $A(2\,;\,-1)$ et $B(5\,;\,3)$. Quelle est la distance $AB$ ?`,
        explanation: tex`$AB = \sqrt{(5 - 2)^2 + (3 + 1)^2} = \sqrt{9 + 16} = \sqrt{25} = 5$.`,
      },
      ["5"],
      ["7", "√7", "25"],
    ),
    numeric(
      {
        content: tex`On donne $E(-1\,;\,3)$ et $F(5\,;\,1)$. Le vecteur $\overrightarrow{EF}$ a pour abscisse ___ et pour ordonnée ___.`,
        explanation: tex`Arrivée moins départ : $5 - (-1) = 6$ et $1 - 3 = -2$.`,
        points: "2.0",
      },
      ["6", "-2"],
    ),
    choice(
      "multiple_correct_2",
      {
        content: tex`Quels sont les deux vecteurs colinéaires à $\displaystyle \vec{u}\begin{pmatrix} 2 \\ -3 \end{pmatrix}$ ?`,
        explanation: tex`Le premier est $2\vec{u}$ et le second est $-\vec{u}$. Pour les autres, $xy' - x'y$ n'est pas nul.`,
      },
      ["(4 ; −6)", "(−2 ; 3)"],
      ["(3 ; −2)", "(2 ; 3)"],
    ),
    select(
      {
        content: tex`Quand $\overrightarrow{AM} = \overrightarrow{MB}$, le point $M$ est ___ du segment $[AB]$.`,
        explanation: tex`Le même déplacement mène de $A$ à $M$, puis de $M$ à $B$ : $M$ est au milieu.`,
      },
      ["le milieu", "une extrémité", "un sommet"],
    ),
    matching(
      {
        content: "Relie chaque segment à son milieu.",
        explanation: tex`On calcule la moyenne des abscisses, puis celle des ordonnées. Par exemple, $\displaystyle \frac{0 + 4}{2} = 2$ et $\displaystyle \frac{0 + 2}{2} = 1$.`,
      },
      [
        ["A(0 ; 0) et B(4 ; 2)", "(2 ; 1)"],
        ["C(1 ; 3) et D(3 ; 7)", "(2 ; 5)"],
        ["E(−2 ; 4) et F(6 ; 0)", "(2 ; 2)"],
      ],
    ),
    ordering(
      {
        content: tex`Remets dans l'ordre les étapes du calcul de la distance $AB$.`,
        explanation: tex`C'est l'ordre des calculs dans $\sqrt{(x_B - x_A)^2 + (y_B - y_A)^2}$.`,
      },
      [
        "Lire les coordonnées de A et de B",
        "Calculer la différence des abscisses et celle des ordonnées",
        "Élever chaque différence au carré",
        "Additionner les deux carrés",
        "Prendre la racine carrée de la somme",
      ],
    ),
    numeric(
      {
        content: tex`On donne $A(0\,;\,0)$, $B(4\,;\,1)$ et $C(1\,;\,3)$. Déplace $D$ pour que $ABDC$ soit un parallélogramme. Quelle est alors l'ordonnée de $D$ ?`,
        explanation: tex`Il faut $\overrightarrow{CD} = \overrightarrow{AB}$, donc $x_D = 1 + 4 = 5$ et $y_D = 3 + 1 = 4$.`,
      },
      ["4"],
      { figure: parallelogram },
    ),
    fillBlank(
      {
        content: tex`L'égalité $\overrightarrow{AB} + \overrightarrow{BC} = \overrightarrow{AC}$ s'appelle la relation de ___.`,
        explanation: "Elle porte le nom du mathématicien français Michel Chasles.",
      },
      ["Chasles"],
    ),
    written({
      content: tex`On donne $A(1\,;\,1)$, $B(4\,;\,5)$ et $C(5\,;\,-2)$. Montre que le triangle $ABC$ est rectangle et isocèle en $A$.`,
      explanation: tex`$\displaystyle \overrightarrow{AB}\begin{pmatrix} 3 \\ 4 \end{pmatrix}$ et $\displaystyle \overrightarrow{AC}\begin{pmatrix} 4 \\ -3 \end{pmatrix}$. $3 \times 4 + 4 \times (-3) = 0$ : le triangle est rectangle en $A$. $AB = \sqrt{9 + 16} = 5$ et $AC = \sqrt{16 + 9} = 5$ : il est isocèle en $A$.`,
    }),
  ]),
}
