import design from "#i18n/generated/design/index.ts"
import { scope } from "#i18n/index.ts"
import { Avatar } from "#web/components/avatar.tsx"
import { Badge, RoleBadge, SubjectBadge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Example, Section } from "#web/components/design.tsx"
import { Icon } from "#web/components/icon.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { asset } from "#web/lib/asset.ts"
import { ROLES } from "#web/lib/shell.ts"

const t = scope(design, "design.index")

const SWATCHES = {
  ink: "bg-ink",
  mute: "bg-mute",
  line: "bg-line",
  mist: "bg-mist",
  paper: "bg-paper",
  white: "bg-white",
  brand: "bg-brand",
  "brand-soft": "bg-brand-soft",
  "brand-strong": "bg-brand-strong",
  teacher: "bg-teacher",
  school: "bg-school",
  team: "bg-team",
  gold: "bg-gold",
  success: "bg-success",
  "success-soft": "bg-success-soft",
  warning: "bg-warning",
  "warning-soft": "bg-warning-soft",
  error: "bg-error",
  "error-soft": "bg-error-soft",
  info: "bg-info",
  "info-soft": "bg-info-soft",
}
const RADII = { sm: "rounded-sm", ln: "rounded-ln", card: "rounded-card", sheet: "rounded-sheet", full: "rounded-full" }
const SHADOWS = { card: "shadow-card", lift: "shadow-lift", pop: "shadow-pop" }
const SPACINGS = { "tap — 3rem": "w-tap", "gutter — 1.25rem": "w-gutter", "bar — 4rem": "w-bar", "rail — 18rem": "w-rail" }

const Colors = () => (
  <Section id="colors" title={t(".sections.colors")}>
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
      {Object.entries(SWATCHES).map(([name, color]) => (
        <li key={name} data-token={name}>
          <div className={`h-16 rounded-ln border border-line ${color}`} />
          <p className="mt-2 font-mono text-xs">{name}</p>
        </li>
      ))}
    </ul>
  </Section>
)

const Typography = () => (
  <Section id="typography" title={t(".sections.typography")}>
    <div className="space-y-3">
      <p className="font-display text-5xl leading-display font-medium tracking-tight">{t(".typography.display")}</p>
      <p className="font-display text-3xl font-medium tracking-tight">{t(".typography.title")}</p>
      <p className="font-display text-xl font-medium">{t(".typography.subtitle")}</p>
      <p className="text-base">{t(".typography.body")}</p>
      <p className="text-sm text-mute">{t(".typography.secondary")}</p>
      <p className="text-2xs font-medium tracking-widest text-mute uppercase">{t(".typography.caption")}</p>
      <MathText as="p" id="design_math" className="text-base" text={t(".typography.math")} />
    </div>
  </Section>
)

const Shape = () => (
  <Section id="shape" title={t(".sections.shape")}>
    <Example name="radius" label={t(".shape.radius")}>
      <div className="flex flex-wrap gap-4">
        {Object.entries(RADII).map(([name, radius]) => (
          <div key={name} className={`grid size-24 place-items-center border border-line bg-white font-mono text-xs ${radius}`}>
            {name}
          </div>
        ))}
      </div>
    </Example>
    <Example name="shadow" label={t(".shape.shadow")}>
      <div className="flex flex-wrap gap-6">
        {Object.entries(SHADOWS).map(([name, shadow]) => (
          <div key={name} className={`grid size-28 place-items-center rounded-card bg-white font-mono text-xs ${shadow}`}>
            {name}
          </div>
        ))}
      </div>
    </Example>
    <Example name="spacing" label={t(".shape.spacing")}>
      <ul className="space-y-2 font-mono text-xs">
        {Object.entries(SPACINGS).map(([name, width]) => (
          <li key={name} className="flex items-center gap-3">
            <span className={`h-3 rounded-sm bg-brand ${width}`} />
            {name}
          </li>
        ))}
      </ul>
    </Example>
  </Section>
)

const Icons = () => (
  <Section id="icons" title={t(".sections.icons")} api='<Icon name="home" variant="outline|solid|mini" size="sm|md|lg|xl" label />'>
    <Example name="icon-variants" label={t(".icons.variants")}>
      <div className="flex flex-wrap items-center gap-6">
        {(["outline", "solid", "mini"] as const).map((variant) => (
          <span key={variant} className="flex items-center gap-2 text-sm" data-variant={variant}>
            <Icon name="academic-cap" variant={variant} />
            {variant}
          </span>
        ))}
      </div>
    </Example>
    <Example name="icon-sizes" label={t(".icons.sizes")}>
      <div className="flex flex-wrap items-end gap-6">
        {(["sm", "md", "lg", "xl"] as const).map((size) => (
          <span key={size} data-size={size}>
            <Icon name="book-open" size={size} />
          </span>
        ))}
        <span data-labelled="true">
          <Icon name="check-circle" size="lg" label={t(".icons.labelled")} className="text-success" />
        </span>
      </div>
    </Example>
  </Section>
)

const Buttons = () => (
  <Section
    id="buttons"
    title={t(".sections.buttons")}
    api="<Button variant size href method type icon iconEnd disabled loading full /> · <ButtonTo action method body confirm />"
  >
    <Example name="button-variants" label={t(".buttons.variants")}>
      <div className="flex flex-wrap gap-3">
        {(["primary", "secondary", "ghost", "danger"] as const).map((variant) => (
          <Button key={variant} variant={variant} data-variant={variant}>
            {t(`.buttons.variant_names.${variant}`)}
          </Button>
        ))}
      </div>
    </Example>
    <Example name="button-sizes" label={t(".buttons.sizes")}>
      <div className="flex flex-wrap items-center gap-3">
        {(["sm", "md", "lg"] as const).map((size) => (
          <Button key={size} size={size} data-size={size}>
            {t(`.buttons.size_names.${size}`)}
          </Button>
        ))}
      </div>
    </Example>
    <Example name="button-states" label={t(".buttons.states")}>
      <div className="flex flex-wrap items-center gap-3">
        <Button icon="plus" data-state="icon">
          {t(".buttons.with_icon")}
        </Button>
        <Button variant="secondary" iconEnd="chevron-right" data-state="icon-end">
          {t(".buttons.with_icon_end")}
        </Button>
        <Button disabled data-state="disabled">
          {t(".buttons.disabled")}
        </Button>
        <Button loading data-state="loading">
          {t(".buttons.loading")}
        </Button>
        <Button href="/design#buttons" data-state="link">
          {t(".buttons.link")}
        </Button>
        <Button href="/design" variant="secondary" disabled data-state="disabled-link">
          {t(".buttons.disabled_link")}
        </Button>
      </div>
      <div className="mt-3 max-w-form">
        <Button full data-state="full">
          {t(".buttons.full")}
        </Button>
      </div>
    </Example>
  </Section>
)

const TONES = ["neutral", "brand", "info", "success", "warning", "error", "teacher", "school", "team", "gold"] as const
const CATEGORIES = ["literature", "science", "other", "unknown"] as const

const Badges = () => (
  <Section
    id="badges"
    title={t(".sections.badges")}
    api="<Badge tone size icon dot /> · <RoleBadge role /> · <SubjectBadge name category /> · <DueBadge dueOn done />"
  >
    <Example name="badge-tones" label={t(".badges.tones")}>
      <div className="flex flex-wrap gap-2">
        {TONES.map((tone) => (
          <span key={tone} data-tone={tone}>
            <Badge tone={tone} dot>
              {tone}
            </Badge>
          </span>
        ))}
        <Badge size="sm">{t(".badges.small")}</Badge>
        <Badge tone="success" icon="check-circle">
          {t(".badges.with_icon")}
        </Badge>
      </div>
    </Example>
    <Example name="badge-roles" label={t(".badges.roles")}>
      <div className="flex flex-wrap gap-2">
        {ROLES.map((role) => (
          <span key={role} data-role={role}>
            <RoleBadge role={role} />
          </span>
        ))}
      </div>
    </Example>
    <Example name="badge-subjects" label={t(".badges.subjects")}>
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((category) => (
          <span key={category} data-category={category}>
            <SubjectBadge name={t(`.badges.subject_examples.${category}`)} category={category} />
          </span>
        ))}
      </div>
    </Example>
  </Section>
)

const Avatars = () => (
  <Section id="avatars" title={t(".sections.avatars")} api="<Avatar name src size tone toneSeed addPhoto />">
    <Example name="avatar-variants" label={t(".avatars.variants")}>
      <div className="flex flex-wrap items-center gap-4">
        {(["sm", "md", "lg", "xl"] as const).map((size) => (
          <Avatar key={size} name={t(".avatars.name")} size={size} />
        ))}
        {(["brand", "teacher", "school", "team", "gold"] as const).map((tone) => (
          <Avatar key={tone} name={t(".avatars.name")} tone={tone} />
        ))}
        <Avatar name={t(".avatars.single")} />
        <Avatar name={t(".avatars.name")} src={asset("logo/teacher.jpg")} size="lg" />
      </div>
    </Example>
  </Section>
)

const Cards = () => (
  <Section id="cards" title={t(".sections.cards")} api="<Card title subtitle icon href padding heading actions footer />">
    <div className="grid gap-5 md:grid-cols-2">
      <Example name="card-plain" label={t(".cards.plain")}>
        <Card>
          <p className="text-mute">{t(".cards.body")}</p>
        </Card>
      </Example>
      <Example name="card-header" label={t(".cards.header")}>
        <Card
          title={t(".cards.title")}
          subtitle={t(".cards.subtitle")}
          icon="building-library"
          actions={
            <Button variant="ghost" size="sm">
              {t(".cards.see_all")}
            </Button>
          }
          footer={
            <>
              <Button variant="secondary" size="sm">
                {t(".cards.cancel")}
              </Button>
              <Button size="sm">{t(".cards.save")}</Button>
            </>
          }
        >
          <p className="text-mute">{t(".cards.body")}</p>
        </Card>
      </Example>
      <Example name="card-link" label={t(".cards.link")}>
        <Card title={t(".cards.course")} subtitle={t(".cards.course_meta")} icon="book-open" href="/design#cards">
          <SubjectBadge name={t(".cards.subject")} category="science" />
        </Card>
      </Example>
      <Example name="card-paddings" label={t(".cards.paddings")}>
        <div className="space-y-3">
          {(["none", "sm", "lg"] as const).map((padding) => (
            <Card key={padding} padding={padding} data-padding={padding}>
              <p className="text-sm text-mute">{padding}</p>
            </Card>
          ))}
        </div>
      </Example>
    </div>
  </Section>
)

export const Foundations = () => (
  <>
    <Colors />
    <Typography />
    <Shape />
    <Icons />
    <Buttons />
    <Badges />
    <Avatars />
    <Cards />
  </>
)
