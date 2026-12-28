import dictations from "#i18n/generated/teams/crm/dictations.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { AuthWelcome } from "#web/components/auth.tsx"
import { DueBadge, SubjectBadges } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Section } from "#web/components/design.tsx"
import { Field } from "#web/components/field.tsx"
import { Figure } from "#web/components/figure.tsx"
import { HelpSheet } from "#web/components/help-sheet.tsx"
import { Modal } from "#web/components/modal.tsx"
import { PinPad } from "#web/components/pin-pad.tsx"
import { Progress } from "#web/components/progress.tsx"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { RichHtml } from "#web/components/rich-html.tsx"
import { RichTextEditor } from "#web/components/rich-text-editor.tsx"
import { Group, InnerHeader, Row } from "#web/components/screens.tsx"
import { SubjectBubble, subjectIllustration, subjectShortLabel } from "#web/components/subject-bubble.tsx"
import { ThemeSwitch } from "#web/components/theme-switch.tsx"
import { VoiceRecorder } from "#web/components/voice-recorder.tsx"
import { FormContext } from "#web/lib/forms.ts"

const TODAY = "2026-12-28"
const DUES = [
  { dueOn: "2026-12-26", label: "En retard" },
  { dueOn: TODAY, label: "Aujourd'hui" },
  { dueOn: "2026-12-29", label: "Demain" },
  { dueOn: "2027-01-06", label: "Plus tard" },
  { dueOn: "2026-12-29", label: "Rendu : rien", done: true },
]
const LESSONS = ["Suites numériques", "Limites et continuité", "Dérivation", "Primitives", "Probabilités"]
const BUBBLES = [
  { slug: "mathematiques", label: "Mathématiques", signal: "green" },
  { slug: "svt", label: "Sciences de la vie et de la Terre", signal: "yellow" },
  { slug: "philosophie", label: "Philosophie", signal: "red" },
  { slug: "invite", label: "Inviter" },
] as const
const PLANE = {
  kind: "coordinate_plane",
  description: "La droite P = 10 m passe par l'origine et par le point B (3 kg ; 30 N).",
  params: { xmin: 0, xmax: 5, ymin: 0, ymax: 50, lines: [{ a: 10, b: 0 }], points: [{ id: "B", x: 3, y: 30 }] },
}
const LESSON =
  "<h3>Aire du disque</h3><p>Pour un rayon <strong>r</strong> : $A = \\pi r^2$, soit $$A = 3{,}14 \\times r^2$$</p><ul><li>r en mètres</li><li>A en mètres carrés</li></ul>"
const { errors, ...recorder } = dictations.teams.crm.dictations.recorder
const REFUSED = {
  scope: null,
  values: {},
  errors: { base: ["Ce numéro et ce code ne vont pas ensemble."] },
  pending: false,
  accepted: false,
  offline: false,
}

/** Les briques que `/design` de Rails ne montrait pas. */
export const More = () => (
  <div className="mx-auto max-w-page px-gutter py-10 lg:px-8">
    <Section
      id="screens"
      title="Écrans de l'élève"
      api="<InnerHeader title backHref actions subtitle /> · <Group id title total> <Row title href icon tint detail value trailing folded /> · <SubjectBubble />"
    >
      <div className="max-w-form space-y-4 rounded-card bg-mist p-4">
        <InnerHeader title="Mathématiques" subtitle="Terminale D" backHref="/design/plus" />
        <Group id="design-lessons" title="Leçons" total={LESSONS.length}>
          {LESSONS.map((title, index) => (
            <Row key={title} title={title} href="/design/plus" detail="12 min" value={`${index + 1}/5`} folded={index >= REVEAL_LIMIT} />
          ))}
        </Group>
        <div className="grid grid-cols-4 gap-2">
          {BUBBLES.map(({ slug, label, ...bubble }) => (
            <SubjectBubble
              key={slug}
              href="/design/plus"
              label={label}
              illustration={subjectIllustration(slug)}
              shortLabel={subjectShortLabel(slug) ?? label}
              {...bubble}
            />
          ))}
        </div>
        <Progress done={3} total={7} label="3 leçons sur 7" />
      </div>
    </Section>

    <Section id="dates" title="Échéances et matières" api="<DueBadge dueOn on done /> · <SubjectBadges tags />">
      <div className="flex flex-wrap gap-2">
        {DUES.map(({ label, ...due }) => (
          <DueBadge key={label} on={TODAY} {...due} />
        ))}
      </div>
      <SubjectBadges
        tags={[
          { name: "Mathématiques", category: "science" },
          { name: "Français", category: "literature" },
        ]}
      />
    </Section>

    <Section
      id="rich"
      title="HTML du serveur, formules, figures"
      api="<RichHtml html math /> · <MathText text /> · <Figure kind params controls description frame />"
    >
      <div className="grid gap-8 md:grid-cols-2">
        <RichHtml html={LESSON} math className="trix-content" />
        <Figure {...PLANE} frame="app" />
      </div>
    </Section>

    <Section id="editor" title="Texte mis en forme" api="<RichTextEditor name label hint images />">
      <ActionForm action="/design/frame" values={{ body: "<div>Bonjour <strong>à tous</strong></div>" }}>
        <RichTextEditor name="body" label="Réponse" hint="Gras, italique, listes." />
      </ActionForm>
    </Section>

    <Section id="secrets" title="Code secret et dictée" api="<PinPad prefix field error mode> · <VoiceRecorder texts /> · <Alert />">
      <div className="grid gap-8 md:grid-cols-2">
        <ActionForm action="/design/frame" className="max-w-form space-y-4" onSuccess={() => false}>
          <PinPad
            prefix="design"
            field={
              <Field name="pin" as="password" reveal required label="Code secret" maxLength={4} inputMode="numeric" autoComplete="off" />
            }
          >
            {(button) => (
              <Button type="submit" full {...button}>
                Continuer
              </Button>
            )}
          </PinPad>
        </ActionForm>
        <div className="space-y-6">
          <ActionForm action="/design/frame">
            <VoiceRecorder texts={{ ...recorder, tooBig: errors.too_large, unsupported: errors.unsupported_type }} />
          </ActionForm>
          <FormContext value={REFUSED}>
            <Alert />
          </FormContext>
        </div>
      </div>
    </Section>

    <Section
      id="placements"
      title="Feuilles et thème"
      api='<Modal placement="sheet|phone_sheet|phone_full|drawer" /> · <HelpSheet /> · <ThemeSwitch />'
    >
      <div className="flex flex-wrap items-center gap-3">
        {(["sheet", "phone_sheet", "phone_full", "drawer"] as const).map((placement) => (
          <Modal
            key={placement}
            id={`design-${placement}`}
            title={placement}
            placement={placement}
            trigger={placement}
            triggerVariant="secondary"
          >
            <p className="text-mute">La fenêtre se place selon la largeur de l'écran.</p>
          </Modal>
        ))}
        <HelpSheet />
        <ThemeSwitch variant="icon" />
      </div>
      <div className="max-w-form">
        <ThemeSwitch />
      </div>
    </Section>

    <Section id="welcome" title="Accueil des écrans de connexion" api='<AuthWelcome variant="card|panel" title text teacher />'>
      <div className="grid gap-6 md:grid-cols-2">
        <AuthWelcome variant="card" title="Bienvenue" text="Entre ton numéro." />
        <AuthWelcome variant="panel" title="Bienvenue" text="Votre espace enseignant." teacher />
      </div>
    </Section>
  </div>
)
