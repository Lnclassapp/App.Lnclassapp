# 🌐 UI · ComponentsHelper — API publique de la bibliothèque app/views/components
# Rôle : calcule classes et attributs des composants ; le balisage vit dans les partials
# UDR  : palette froide, écrans enseignant §3.1 · 0005, 0006, 0041, 0042, 0051, 0054, 0057, 0061, 0064, 0069, 0071, 0076, 0079, 0080, 0084, 0127 · ADR : 0009, 0049, 0067, 0083, 0103
module ComponentsHelper
  # Zones nommées d'un composant, remplies dans le bloc d'appel : `card.actions { … }`, `modal.footer { … }`.
  class Slots
    def initialize(view)
      @view = view
      @content = {}
    end

    def actions(&) = fill(:actions, &)
    def footer(&) = fill(:footer, &)
    def [](name) = @content[name]

    private

    def fill(name, &block)
      @content[name] = @view.capture(&block)
      nil
    end
  end

  # Onglets déclarés dans le bloc de `ui_tabs` : `tabs.tab(:key, "Libellé") { panneau }`.
  class Tabs
    Tab = Data.define(:key, :label, :icon, :content)

    attr_reader :items

    def initialize(view)
      @view = view
      @items = []
    end

    def tab(key, label, icon: nil, &block)
      @items << Tab.new(key: key.to_s, label:, icon:, content: @view.capture(&block))
      nil
    end
  end

  # UDR-0084 §3.1 : Heroicons d'abord, puis les icônes maison dessinées dans son style (casque, porte ouverte).
  ICON_ROOTS = [ Rails.root.join("vendor/heroicons"), Rails.root.join("vendor/lnclass-icons") ].freeze
  ICON_SETS = { outline: "24/outline", solid: "24/solid", mini: "20/solid" }.freeze
  ICON_SIZES = { sm: "size-4", md: "size-5", lg: "size-6", xl: "size-8" }.freeze
  ICON_CACHE = {} # rubocop:disable Style/MutableConstant -- cache des SVG lus sur disque

  # Lot E6 (politique-cache) : forme, variantes et tailles écrites une fois dans application.tailwind.css (classes
  # partagées ui-button*, leur contenu figé par test/design/shared_classes_test.rb).
  BUTTON_BASE = "ui-button"
  BUTTON_VARIANTS = { primary: "ui-button-primary", secondary: "ui-button-secondary",
                      ghost: "ui-button-ghost", danger: "ui-button-danger" }.freeze
  # `sm` agrandit sa zone tactile à 48 px par un pseudo-élément : le bouton paraît petit, le doigt ne le rate pas.
  BUTTON_SIZES = { sm: "ui-button-sm", md: "ui-button-md", lg: "ui-button-lg" }.freeze
  BUTTON_ICON_SIZES = { sm: :sm, md: :md, lg: :md }.freeze

  CARD_BASE = "block rounded-card border border-line bg-white shadow-card"
  # Lot E5 (politique-cache) : survol et focus d'une carte-lien, écrits une fois dans application.tailwind.css.
  CARD_LINK = "ui-card-link"
  # UDR-0005, amendement du 2026-10-06 : 16 px de rembourrage sous 640 px.
  CARD_PADDINGS = { none: nil, sm: "p-4", md: "p-4 sm:p-6", lg: "p-5 sm:p-8" }.freeze

  FIELD_BUILDERS = {
    text: :text_field, email: :email_field, password: :password_field, tel: :telephone_field,
    number: :number_field, date: :date_field, search: :search_field, url: :url_field,
    textarea: :text_area, select: :select, checkbox: :check_box
  }.freeze
  FIELD_INPUT = "block w-full rounded-ln border bg-white px-4 text-base text-ink transition placeholder:text-mute " \
                "focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:bg-mist disabled:text-mute"
  FIELD_SHAPES = { textarea: "min-h-32 py-3", select: "min-h-tap appearance-none pr-10" }.freeze
  # UDR palette froide §3.1 : bordure de champ en `line-strong`, plus marquée que celle d'une carte.
  FIELD_STATES = {
    valid: "border-line-strong focus:border-brand focus:ring-brand/20",
    invalid: "border-error focus:border-error focus:ring-error/20"
  }.freeze
  # Bouton œil d'un champ PIN (UDR-0051) : 48 px de large sur toute la hauteur du champ, à droite, dans le champ.
  FIELD_REVEAL_INPUT = "pr-14"
  FIELD_REVEAL_BUTTON = "absolute inset-y-0 right-0 flex w-tap cursor-pointer items-center justify-center rounded-ln " \
                        "text-mute transition hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 " \
                        "focus-visible:outline-brand"
  FIELD_CHECKBOX = "size-5 shrink-0 cursor-pointer rounded-sm accent-brand-strong focus-visible:outline-2 " \
                   "focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed"
  # Une option = toute l'étiquette cliquable, 48 px de haut ; l'option cochée prend la teinte de marque.
  RADIO_OPTION = "flex min-h-tap cursor-pointer items-center gap-3 rounded-ln border bg-white px-4 text-sm font-medium " \
                 "text-ink transition hover:bg-mist has-checked:border-brand has-checked:bg-brand-soft"
  RADIO_STATES = { valid: "border-line-strong", invalid: "border-error" }.freeze
  RADIO_INPUT = "size-5 shrink-0 cursor-pointer accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 " \
                "focus-visible:outline-brand"
  # Au téléphone, les options s'empilent toujours ; les colonnes ne s'ouvrent qu'à partir de `sm`.
  RADIO_COLUMNS = { 1 => nil, 2 => "sm:grid-cols-2", 3 => "sm:grid-cols-3" }.freeze

  # UDR-0089 §3.4 : `:form` (480 px) pour les fenêtres de formulaire de l'élève.
  MODAL_SIZES = { sm: "sm:max-w-sm", form: "sm:max-w-120", md: "sm:max-w-lg", lg: "sm:max-w-2xl" }.freeze
  # UDR-0061 §3.3 : `:sheet` est une feuille basse sous lg (`.dialog-sheet`, application.tailwind.css), centrée au-dessus.
  # UDR-0089 §3.4 : `:phone_sheet`, la même feuille sous 700 px seulement (palier du téléphone, UDR-0086 §3.5).
  # Mouvement réduit : ui-dialog ne glisse qu'en motion-safe (motion-reduce:animate-none, moins spécifique que open:, ne
  # l'arrêtait pas).
  # UDR accueil-eleve-qr-agrandi : `:phone_full`, plein écran sous 700 px, la modale centrée au-delà.
  MODAL_PLACEMENTS = { center: nil, sheet: "dialog-sheet", phone_sheet: "dialog-phone-sheet", phone_full: "dialog-phone-full",
                       drawer: "dialog-drawer" }.freeze
  # Poignée d'une feuille, cachée dès que la feuille redevient une modale centrée.
  SHEET_HANDLES = { sheet: "lg:hidden", phone_sheet: "min-[700px]:hidden" }.freeze
  DROPDOWN_ALIGNS = { start: "left-0", end: "right-0" }.freeze
  DROPDOWN_TONES = { default: "ui-menu-item-default", danger: "ui-menu-item-danger" }.freeze

  # UDR palette froide §3.3 : la pastille neutre est grise (« Fragile », « Mauvaise réponse ») ; le point de retard est
  # `warning-dot`, l'ambre ne dit que le retard.
  BADGE_TONES = {
    neutral: { chip: "bg-mist text-mute", dot: "bg-mute" },
    brand: { chip: "bg-brand-soft text-brand-strong", dot: "bg-brand" },
    info: { chip: "bg-info-soft text-info", dot: "bg-info" },
    success: { chip: "bg-success-soft text-success", dot: "bg-success" },
    warning: { chip: "bg-warning-soft text-warning", dot: "bg-warning-dot" },
    error: { chip: "bg-error-soft text-error", dot: "bg-error" },
    teacher: { chip: "bg-teacher/15 text-ink", dot: "bg-teacher" },
    school: { chip: "bg-school/10 text-school", dot: "bg-school" },
    team: { chip: "bg-team/10 text-team", dot: "bg-team" },
    gold: { chip: "bg-gold/20 text-ink", dot: "bg-gold" }
  }.freeze
  # Lot E5 (politique-cache) : la forme et les tailles d'un badge, écrites une fois dans application.tailwind.css
  # (petit badge en 12 px, UDR-0005, amendement du 2026-10-06).
  BADGE_BASE = "ui-badge"
  BADGE_SIZES = { sm: "ui-badge-sm", md: "ui-badge-md" }.freeze
  ROLE_TONES = { student: :brand, teacher: :teacher, team: :team, school_admin: :school }.freeze
  # Teinte d'une matière = sa catégorie (`materials.category`, enum literature / science / other), jamais son nom (CA-26).
  SUBJECT_CATEGORIES = {
    literature: { tone: :gold, icon: "book-open" },
    science: { tone: :brand, icon: "beaker" },
    other: { tone: :team, icon: "academic-cap" }
  }.freeze
  SUBJECT_FALLBACK = { tone: :neutral, icon: "book-open" }.freeze
  # UDR-0069 §3.3 : la bulle d'une matière porte l'illustration du modèle de l'accueil élève, choisie par le slug figé de la
  # matière (exception à CA-26, décidée par le porteur : ce sont les seules matières illustrées) ; toute autre → générique.
  Illustration = Data.define(:path, :tint)
  SUBJECT_ILLUSTRATIONS = {
    %w[mathematiques maths] => %w[maths bg-tint-indigo],
    %w[physique-chimie pc] => %w[physique-chimie bg-tint-lilac],
    %w[svt sciences-de-la-vie-et-de-la-terre] => %w[svt bg-tint-green],
    %w[francais] => %w[francais bg-tint-yellow],
    %w[histoire-geographie histoire-geo hg] => %w[histoire-geographie bg-tint-lavender],
    %w[edhc] => %w[edhc bg-tint-pink],
    %w[philosophie philo] => %w[philosophie bg-tint-pink],
    %w[invite] => %w[inviter bg-tint-red]
  }.flat_map { |slugs, (file, tint)| slugs.map { [ it, Illustration.new(path: "subjects/#{file}.svg", tint:) ] } }.to_h.freeze
  SUBJECT_ILLUSTRATION_FALLBACK = Illustration.new(path: "subjects/generique.svg", tint: "bg-mist")
  # UDR-0074 §3.5, §3.7 : pastille de la direction posée sur une bulle ; classes écrites en entier pour Tailwind.
  # warning : l'ambre de l'urgence, sur la matière d'un exercice en retard de l'élève (UDR-0076 §3.1, charte §9).
  SIGNAL_DOTS = { green: "bg-signal-green", yellow: "bg-signal-yellow", red: "bg-signal-red", warning: "bg-warning-dot" }.freeze

  AVATAR_SIZES = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-14 text-lg", xl: "size-28 text-3xl" }.freeze
  # Chaque ton passe AA avec son texte, en clair comme en sombre (test/design/dark_mode_test.rb) : tous peuvent être tirés.
  AVATAR_TONES = {
    brand: "bg-brand text-on-brand", teacher: "bg-teacher text-ink", school: "bg-school text-white",
    team: "bg-team text-white", gold: "bg-gold text-ink"
  }.freeze
  # UDR-0084 §3.4 : pastille « + » d'un avatar sans photo, 16 px à la taille sm.
  AVATAR_BADGE_SIZES = { sm: "size-4 text-2xs", md: "size-5 text-xs", lg: "size-6 text-sm", xl: "size-8 text-base" }.freeze
  AVATAR_BADGE = "absolute -right-0.5 -bottom-0.5 grid place-items-center rounded-full bg-brand font-medium leading-none " \
                 "text-on-brand ring-2 ring-white"

  # UDR palette froide §2, UDR enseignant §3.1 : barre de progression pleine de la couleur du rôle (role_fill_class) sur
  # une piste `line`. Une case par élément fait, sans largeur calculée (ni `style`, ni valeur arbitraire) ; au-delà de
  # PROGRESS_SEGMENTS éléments, les cases se partagent le total à proportion.
  PROGRESS_TRACK = "flex h-2 w-full overflow-hidden rounded-full bg-line"
  PROGRESS_SEGMENTS = 30

  TOAST_TYPES = {
    success: { icon: "check-circle", tone: "text-success", bar: "bg-success", delay: 5000 },
    info: { icon: "information-circle", tone: "text-info", bar: "bg-info", delay: 5000 },
    warning: { icon: "exclamation-triangle", tone: "text-warning", bar: "bg-warning", delay: 8000 },
    error: { icon: "x-circle", tone: "text-error", bar: "bg-error", delay: 0 }
  }.freeze
  FLASH_TYPES = { notice: :success, alert: :error }.freeze

  LOADING_VARIANTS = %i[spinner skeleton].freeze
  LOADING_WIDTHS = %w[w-full w-5/6 w-2/3].freeze

  # Icône heroicons vendorée (vendor/heroicons, MIT), sinon maison (vendor/lnclass-icons). Décorative par défaut ;
  # `label:` la rend lisible.
  def ui_icon(name, variant: :outline, size: :md, label: nil, **html)
    set = option!(ICON_SETS, variant, "ui_icon variant")
    svg = heroicon_source(set, name.to_s)
    classes = class_names("shrink-0", option!(ICON_SIZES, size, "ui_icon size"), html[:class])
    a11y = label ? %(role="img" aria-label="#{ERB::Util.html_escape(label)}") : %(aria-hidden="true")
    return sprite_icon(set, name.to_s, classes, a11y) if @icon_sprite

    svg.sub(' aria-hidden="true"', "")
       .sub("<svg ", %(<svg class="#{ERB::Util.html_escape(classes)}" #{a11y} focusable="false" ))
       .html_safe
  end

  # Liste longue (ADR-0067) : dans le bloc, chaque ui_icon reprend par <use> un <symbol> émis une seule fois, après le
  # bloc, hors de ses lignes : un Turbo Stream qui retire une ligne n'emporte pas le dessin des autres.
  # prefix : préfixe des identifiants des <symbol>, quand plusieurs blocs se suivent dans la même page (pages du
  # catalogue chargées au défilement) : jamais deux <symbol> de même id.
  def ui_icon_sprite(prefix: nil, &block)
    @icon_sprite = {}
    @icon_sprite_prefix = prefix
    content = capture(&block)
    symbols = @icon_sprite.map { |id, (root, paths)| %(<symbol id="#{id}" #{root}>#{paths}</symbol>).html_safe } # rubocop:disable Rails/OutputSafety -- fichier vendu, jamais une saisie
    safe_join([ content, tag.svg(safe_join(symbols), class: "absolute size-0 overflow-hidden", "aria-hidden": "true", focusable: "false") ])
  ensure
    @icon_sprite = nil
    @icon_sprite_prefix = nil
  end

  def ui_spinner(size: :md)
    render "components/spinner", classes: option!(ICON_SIZES, size, "ui_spinner size")
  end

  # Bouton, ou lien quand `href:` est donné. Désactivé et en chargement restent annoncés (`aria-disabled`, `aria-busy`).
  def ui_button(label = nil, variant: :primary, size: :md, href: nil, type: :button, icon: nil, icon_end: nil,
                disabled: false, loading: false, method: nil, full: false, **html, &block)
    inert = disabled || loading
    attributes = html.merge(
      class: class_names(BUTTON_BASE, option!(BUTTON_VARIANTS, variant, "ui_button variant"),
                         option!(BUTTON_SIZES, size, "ui_button size"), { "w-full" => full }, html[:class])
    )
    attributes[:"aria-busy"] = "true" if loading

    if href.nil?
      tag_name = :button
      attributes.merge!(type:, disabled: inert)
    elsif inert
      tag_name = :a
      attributes.merge!(role: "link", "aria-disabled": "true")
    else
      tag_name = :a
      attributes[:href] = href
      attributes[:data] = (attributes[:data] || {}).merge(turbo_method: method) if method
    end

    render "components/button", tag_name:, attributes:, content: block ? capture(&block) : label,
           icon:, icon_end:, loading:, icon_size: BUTTON_ICON_SIZES.fetch(size.to_sym)
  end

  # Carte : en-tête facultatif (icône, titre, sous-titre, `card.actions`), corps, `card.footer`.
  # Avec `href:`, toute la carte est un lien qui se soulève au survol — n'y mettez alors aucun autre élément interactif.
  def ui_card(title: nil, subtitle: nil, icon: nil, href: nil, padding: :md, heading: :h2, **html, &block)
    slots = Slots.new(self)
    body = block ? capture(slots, &block) : nil
    attributes = html.merge(
      href:,
      class: class_names(CARD_BASE, option!(CARD_PADDINGS, padding, "ui_card padding"), { CARD_LINK => href }, html[:class])
    )
    render "components/card", tag_name: href ? :a : :div, attributes:, title:, subtitle:, icon:, heading:, body:, slots:
  end

  # Champ complet : libellé, contrôle, aide, erreur, reliés par `aria-describedby`. Tout attribut en plus va au contrôle.
  # `reveal: true` (mot de passe seulement) ajoute le bouton œil du contrôleur `password-reveal` (UDR-0051).
  # `autofocus: true` désigne le champ au contrôleur `autofocus` (UDR-0054 §3.3), jamais par l'attribut `autofocus`.
  def ui_field(form, method, as: :text, label: nil, hint: nil, required: false, choices: [], reveal: false,
               autofocus: false, **input_html)
    builder = option!(FIELD_BUILDERS, as, "ui_field as")
    kind = as.to_sym
    raise ArgumentError, "ui_field reveal : réservé à as: :password (reçu « #{kind} »)" if reveal && kind != :password
    id = form.field_id(method)
    error = field_errors(form.object, method).first
    described_by = [ ("#{id}_hint" if hint), ("#{id}_error" if error) ].compact

    input_html = input_html.merge(
      id:, required:, "aria-invalid": ("true" if error), "aria-describedby": described_by.join(" ").presence
    )
    input_html[:class] = field_classes(kind, error, class_names(input_html[:class], { FIELD_REVEAL_INPUT => reveal }))
    input_html[:data] = { **input_html.fetch(:data, {}), password_reveal_target: "input" } if reveal
    input_html[:data] = { **input_html.fetch(:data, {}), autofocus_target: "field" } if autofocus
    input_html[:data] = digits_only(input_html.fetch(:data, {})) if digits_only?(kind, input_html)
    control = case kind
    when :select then form.select(method, choices, { prompt: input_html.delete(:prompt) }, input_html)
    else form.public_send(builder, method, input_html)
    end

    render "components/field", form:, method:, kind:, control:, id:, hint:, error:, required:, reveal:,
           label: label || field_label(form.object, method)
  end

  # Groupe de boutons radio : `fieldset` et `legend`, une option de 48 px par choix `[libellé, valeur]`, la valeur
  # de l'objet cochée. L'aide et la première erreur, sous le groupe, sont reliées à chaque option.
  def ui_radio_group(form, method, choices:, label: nil, hint: nil, required: false, columns: 2)
    group = choice_group("ui_radio_group", form, method, label:, hint:, columns:)
    render "components/radio_group", **group.except(:aria), choices:, required:,
           input_html: { required:, class: RADIO_INPUT, **group[:aria] }
  end

  # Groupe de cases à cocher (UDR-0071 §3.8), pendant de `ui_radio_group` : mêmes `fieldset`, options et aide ; les
  # valeurs de l'objet (un tableau) sont cochées. Un champ caché vide envoie le tableau même sans case cochée.
  # `required:` ne pose que l'astérisque : `required` sur chaque case exigerait de toutes les cocher ; le serveur
  # refuse un groupe vide.
  def ui_checkbox_group(form, method, choices:, label: nil, hint: nil, required: false, columns: 2)
    group = choice_group("ui_checkbox_group", form, method, label:, hint:, columns:)
    render "components/checkbox_group", **group.except(:aria), choices:, required:,
           input_html: { multiple: true, class: FIELD_CHECKBOX, **group[:aria] }
  end

  # `document_title:` (le résultat de `page_title`) nomme l'onglet tant que la modale est ouverte (UDR-0054 §3.1) ;
  # une confirmation n'en a pas. Le focus d'ouverture est l'affaire du contrôleur `autofocus` de la <dialog>.
  # `trigger_href:` fait du déclencheur un lien, suivi sans JavaScript, que le contrôleur `modal` intercepte (UDR-0061).
  # `placement: :sheet` : feuille ancrée en bas sous lg, avec sa poignée ; `:drawer` : panneau ancré à gauche, sans poignée
  # (UDR-0080 §3.2) ; `:center` (défaut) ne change rien.
  # `trigger_full:` étire le déclencheur sur toute la largeur de sa cellule : une entrée de rôle de la page d'accueil (UDR-0064).
  # `described_by:` l'id du texte qui explique une confirmation, lu à l'ouverture (aria-describedby, UDR-0083).
  # `trigger_label:` fait du déclencheur un bouton icône (`trigger_icon:`), sans texte, nommé par ce libellé (UDR-0087 §3.2).
  # `opener:` un déclencheur au format libre (HTML déjà rendu, `data-action="modal#open"`), placé dans le périmètre du contrôleur
  # `modal` : la tuile « Plus » de la grille de l'élève (UDR accueil-eleve-grille-plus §3). Sans lui, rien ne change.
  def ui_modal(title:, id: nil, size: :md, trigger: nil, trigger_variant: :secondary, trigger_icon: nil, open: false,
               document_title: nil, trigger_href: nil, trigger_size: :md, trigger_full: false, trigger_class: nil,
               placement: :center, described_by: nil, trigger_label: nil, opener: nil, &block)
    slots = Slots.new(self)
    body = block ? capture(slots, &block) : nil
    render "components/modal", id: id || "modal-#{title.parameterize}", title:, trigger:, trigger_variant:,
           trigger_icon:, trigger_href:, trigger_size:, trigger_full:, trigger_class:, open:, body:, slots:, document_title:,
           size_class: option!(MODAL_SIZES, size, "ui_modal size"),
           placement_class: option!(MODAL_PLACEMENTS, placement, "ui_modal placement"), handle_class: SHEET_HANDLES[placement.to_sym],
           described_by:, trigger_label:, opener:
  end

  # Menu déroulant. `trigger:` remplace le bouton icône par un contenu libre (avatar + nom, par exemple).
  # `fixed: true` place le menu en position fixe à l'ouverture : il échappe au défilement d'un tableau (UDR-0042).
  def ui_dropdown(label:, icon: "ellipsis-vertical", trigger: nil, align: :end, id: nil, fixed: false, &block)
    render "components/dropdown", label:, icon:, trigger:, id: id || "menu-#{label.parameterize}", fixed:,
           align_class: option!(DROPDOWN_ALIGNS, align, "ui_dropdown align"), items: capture(&block)
  end

  # Entrée de menu : lien (`href:`, `method:`, `frame:` pour l'ouvrir dans un Turbo Frame), bouton qui ouvre une
  # <dialog> de la page (`dialog:` son id, UDR-0042), ou entrée inactive sans l'un ni l'autre.
  # `detail:` : une ligne grise sous le libellé (« Code QEF Z3R · WhatsApp, lien, QR code »).
  def ui_dropdown_item(label, href: nil, icon: nil, method: nil, tone: :default, frame: nil, dialog: nil, detail: nil)
    classes = class_names("ui-menu-item", option!(DROPDOWN_TONES, tone, "ui_dropdown_item tone"), ("py-2" if detail))
    text = detail ? tag.span(safe_join([ tag.span(label, class: "block"), tag.span(detail, class: "block text-xs font-normal text-mute") ])) : tag.span(label)
    content = safe_join([ (ui_icon(icon, class: "opacity-70") if icon), text ].compact)
    return dropdown_dialog_item(content, classes, dialog) if dialog
    return tag.span(content, class: class_names(classes, "opacity-50"), role: "menuitem", "aria-disabled": "true", tabindex: -1) if href.nil?

    # Un lien vers la page ouverte est marqué courant (« Mon profil », UDR-0041) ; une action (DELETE…) ne l'est jamais.
    link_to content, href, class: classes, role: "menuitem", tabindex: -1,
                           data: { turbo_method: method, turbo_frame: frame, action: ("dropdown#dismiss" if frame || method) }.compact,
                           "aria-current": ("page" if method.nil? && current_page?(href))
  end

  def ui_tabs(id:, label: nil, selected: nil, &block)
    tabs = Tabs.new(self)
    capture(tabs, &block)
    render "components/tabs", id:, label:, tabs: tabs.items, selected: (selected || tabs.items.first&.key).to_s
  end

  def ui_badge(label, tone: :neutral, size: :md, icon: nil, dot: false)
    colors = option!(BADGE_TONES, tone, "ui_badge tone")
    tag.span(class: class_names(BADGE_BASE, colors[:chip], option!(BADGE_SIZES, size, "ui_badge size"))) do
      safe_join([ (tag.span(class: "size-1.5 rounded-full #{colors[:dot]}", "aria-hidden": "true") if dot),
                  (ui_icon(icon, variant: :mini, size: :sm) if icon), label ].compact)
    end
  end

  # done : éléments faits ; total : éléments attendus ; role : :student (bleu) ou :teacher (jaune). label : nom lu par
  # les lecteurs d'écran (« 3 jours sur 7 »), le texte visible restant à côté de la barre.
  def ui_progress(done:, total:, role:, label: nil)
    fill = role_fill_class(role)
    total = [ total.to_i, 0 ].max
    done = done.to_i.clamp(0, total)
    segments = [ total, PROGRESS_SEGMENTS ].min
    filled = total.zero? ? 0 : (done * segments).fdiv(total).round
    cases = Array.new(segments) { |index| tag.span(class: class_names("flex-1", fill => index < filled)) }

    tag.div(safe_join(cases), class: PROGRESS_TRACK, role: "progressbar", "aria-valuenow": done, "aria-valuemin": 0,
                              "aria-valuemax": total, "aria-label": label)
  end

  def ui_role_badge(role, size: :md)
    ui_badge(t("shared.roles.#{role}"), tone: option!(ROLE_TONES, role, "ui_role_badge role"), size:, dot: true)
  end

  # Une catégorie inconnue ou absente donne la teinte neutre : le badge reste lisible, sans couleur inventée.
  # slug : slug figé d'une matière, ou :invite pour l'action « Inviter ». → Illustration(path, tint)
  def subject_illustration(slug)
    SUBJECT_ILLUSTRATIONS.fetch(slug.to_s, SUBJECT_ILLUSTRATION_FALLBACK)
  end

  # UDR-0146 §3 : le libellé court d'une matière (« Maths »), par slug figé (`shared.subjects.short`) ;
  # nil sans entrée, et la vue garde le nom entier.
  def subject_short_label(slug)
    I18n.t("shared.subjects.short.#{slug}", default: nil)
  end

  # Bulle ronde teintée, illustration 40 px, libellé dessous (UDR-0069 §3.3, charte §9) ; sr_suffix complète le nom accessible.
  # signal (UDR-0074 §3.5) : nil, :green, :yellow ou :red — pastille décorative, que sr_suffix doit dire.
  # UDR accueil-enseignant-actions §3.2 : les teintes des ronds de niveaux, en rotation (jetons `tint-*`, clair et sombre).
  LEVEL_TINTS = %w[bg-tint-indigo bg-tint-green bg-tint-yellow bg-tint-pink bg-tint-lilac bg-tint-red bg-tint-lavender].freeze

  def level_tint(index) = LEVEL_TINTS[index % LEVEL_TINTS.size]

  # short_label : libellé seul visible (« PC »), à toutes les tailles (UDR-0084 §3.5) ; le nom entier reste lu et en title.
  # text: + tint: (UDR accueil-enseignant-actions §3.2) : le rond porte ce texte (« Tle D ») sur cette teinte, sans illustration ;
  # le libellé dessous n'est plus que lu, et en title.
  # link_html (UDR-0079 §3.7) : attributs ajoutés au lien (target, rel, data), vide par défaut : rendu inchangé sans lui.
  # icon: + tint: (ux-compte-enseignant, Lot G) : le rond porte cette icône `ui_icon` sur cette teinte, le short_label dessous.
  def ui_subject_bubble(label:, href:, illustration: nil, short_label: nil, sr_suffix: nil, id: nil, signal: nil, link_html: {},
                        text: nil, tint: nil, icon: nil)
    dot = (option!(SIGNAL_DOTS, signal, "ui_subject_bubble signal") if signal)
    render "components/subject_bubble", label:, short_label:, href:, illustration:, sr_suffix:, id:, dot:, link_html:, text:, tint:, icon:
  end

  def ui_subject_badge(label, category:, size: :md)
    config = SUBJECT_CATEGORIES.fetch(category.to_s.to_sym, SUBJECT_FALLBACK)
    ui_badge(label, tone: config[:tone], size:, icon: config[:icon])
  end

  # ADR-0103 §4.5 : les matières d'un enseignant, dans l'ordre (MaterialTag : name, category), un badge chacune.
  def ui_subject_badges(tags, size: :md, gap: "gap-1.5")
    tag.div(safe_join(tags.map { ui_subject_badge(it.name, category: it.category, size:) }), class: class_names("flex flex-wrap", gap))
  end

  # Photo si `src:`, sinon initiales (premier et dernier mot) sur une couleur stable dérivée de `tone_seed:` (le
  # public_id du compte, UDR-0084 §3.4), à défaut du nom. `add_photo: true` pose la pastille « + », sans photo seulement.
  def ui_avatar(name, src: nil, size: :md, tone: nil, tone_seed: nil, add_photo: false)
    classes = class_names("ui-avatar",
                          option!(AVATAR_SIZES, size, "ui_avatar size"))
    # Photo de profil (ADR-0060, UDR-0047) : une seule taille servie, recadrée par le rond ; hors écran, pas chargée.
    return image_tag(src, alt: name, loading: "lazy", decoding: "async", class: class_names(classes, "object-cover")) if src

    tone ||= AVATAR_TONES.keys[(tone_seed || name).to_s.sum % AVATAR_TONES.size]
    avatar = tag.span(avatar_initials(name), role: "img", "aria-label": name,
                                             class: class_names(classes, option!(AVATAR_TONES, tone, "ui_avatar tone")))
    return avatar unless add_photo

    # Décorative : « Ajouter ma photo » est écrit dans le menu de l'avatar.
    badge = tag.span("+", "aria-hidden": "true", class: class_names(AVATAR_BADGE, AVATAR_BADGE_SIZES.fetch(size.to_sym)))
    tag.span(avatar + badge, class: "relative inline-flex shrink-0")
  end

  # Le message est rendu côté serveur, dans le HTML du toast : il survit au Turbo Stream comme à la redirection.
  # `persistent: true` garde le toast jusqu'à sa fermeture ; une erreur l'est toujours.
  # `action: { label:, href:, method: }` (UDR-0071 §3.6) ajoute un bouton entre le texte et la croix (« Annuler »).
  def ui_toast(message, type: :info, title: nil, persistent: false, action: nil)
    config = option!(TOAST_TYPES, type, "ui_toast type")
    render "components/toast", message:, title:, type: type.to_sym, config:, delay: persistent ? 0 : config[:delay], action:
  end

  # Un flash est un message, ou { "message", "title" } quand le titre du type ne dit pas la situation. Toute autre valeur
  # (le drapeau de rechargement de l'authentification) ne donne aucun toast.
  def flash_toast(flash_key, value)
    message, title = value.is_a?(Hash) ? value.values_at("message", "title") : value
    ui_toast(message, type: toast_type_for(flash_key), title:) if message.is_a?(String)
  end

  def toast_type_for(flash_key)
    key = flash_key.to_sym
    FLASH_TYPES.fetch(key) { TOAST_TYPES.key?(key) ? key : :info }
  end

  def turbo_stream_toast(message, type: :info, title: nil, action: nil)
    turbo_stream.append("toasts", ui_toast(message, type:, title:, action:))
  end

  # heading: :h1 quand l'état vide est toute la page (compte en attente) : son titre en devient le titre (UDR-0054 §3.1).
  def ui_empty_state(title:, description: nil, icon: "inbox", action: nil, heading: :p, &block)
    actions = if block
      capture(&block)
    elsif action
      ui_button(action[:label], href: action[:href], variant: action.fetch(:variant, :primary), icon: action[:icon])
    end
    render "components/empty_state", title:, description:, icon:, actions:, heading:
  end

  # retry_method : verbe de « Réessayer » (GET par défaut) ; :post pour une action qui change l'état (data-turbo-method).
  def ui_error_state(title: nil, message: nil, retry_href: nil, retry_label: nil, retry_method: nil)
    render "components/error_state", title:, message:, retry_href:, retry_label:, retry_method:
  end

  def ui_loading_state(label: nil, variant: :spinner, lines: 3)
    variant = variant.to_sym
    raise ArgumentError, "ui_loading_state variant : « #{variant} » inconnu (#{LOADING_VARIANTS.join(', ')})" unless LOADING_VARIANTS.include?(variant)

    render "components/loading_state", label:, variant:, widths: Array.new(lines) { |i| LOADING_WIDTHS[i % LOADING_WIDTHS.size] }
  end

  # Pagination simple : précédent · « Page x sur y » · suivant. Ne rend rien s'il n'y a qu'une page.
  def ui_pagination(page:, pages:, param: :page)
    pages = pages.to_i
    return if pages <= 1

    page = page.to_i.clamp(1, pages)
    render "components/pagination", page:, pages:,
           previous_href: (pagination_href(param, page - 1) if page > 1),
           next_href: (pagination_href(param, page + 1) if page < pages)
  end

  # `back: { label:, href: }` pose le lien de retour au-dessus du titre (UDR-0054 §3.2).
  def ui_page_header(title:, subtitle: nil, back: nil, &block)
    render "components/page_header", title:, subtitle:, back:, actions: (capture(&block) if block)
  end

  # Retour : lien discret à chevron, libellé du nom de la page d'arrivée, sans « Retour à » (UDR-0054 §3.2).
  def ui_back_link(label, href:)
    render "components/back_link", label:, href:
  end

  # Aide à la demande : <details> natif, ouvert au clic, au toucher et au clavier, panneau dans le flux (UDR-0054 §3.4).
  def ui_info_tip(text, label:)
    render "components/info_tip", text:, label:
  end

  # Copie d'une valeur rendue par le serveur (contrôleur `clipboard`, UDR-0054 §3.5). Le bouton reste caché sans
  # JavaScript ; `copied:` et `failed:` sont les messages des deux toasts.
  def ui_copy_button(text, label:, copied:, failed: t("shared.clipboard.failed"), aria_label: nil, variant: :secondary,
                     size: :sm, icon: "clipboard-document")
    button = ui_button(label, variant:, size:, icon:, hidden: true, "aria-label": aria_label,
                              data: { clipboard_target: "button", action: "clipboard#copy" })
    render "components/copy_button", text:, button:, copied: ui_toast(copied, type: :success),
           failed: ui_toast(failed, type: :error)
  end

  # UDR-0057 R3 : une liste montre au plus REVEAL_LIMIT lignes, puis « Voir plus » révèle les suivantes, déjà rendues.
  REVEAL_LIMIT = 3

  # Attributs du conteneur de la liste (contrôleur `reveal`) : `tag.div(data: ui_reveal_data) { … }`.
  def ui_reveal_data(step: 0)
    { controller: "reveal", reveal_step_value: step, reveal_one_value: t("components.reveal.announce_one"),
      reveal_other_value: t("components.reveal.announce_other") }
  end

  # Attributs d'une ligne : masquée à partir de la (REVEAL_LIMIT + 1)e, révélée par « Voir plus ».
  def ui_reveal_item(index)
    { hidden: index >= REVEAL_LIMIT, data: { reveal_target: "item" } }
  end

  # « Voir plus » et sa région d'annonce, seulement s'il y a plus de REVEAL_LIMIT lignes.
  def ui_reveal_more(total, label: t("components.reveal.more"))
    return if total <= REVEAL_LIMIT

    safe_join([
      ui_button(label, variant: :ghost, size: :sm, full: true, icon_end: "chevron-down",
                       data: { reveal_target: "button", action: "reveal#more" }),
      tag.p(class: "sr-only", role: "status", "aria-live": "polite", data: { reveal_target: "status" })
    ])
  end

  private

  # UDR-0189 §3.7 : un numéro (as: :tel) ou un code secret (as: :password, inputmode numérique) ne garde que des chiffres
  # pendant la frappe (contrôleur digits-only).
  def digits_only?(kind, input_html) = kind == :tel || (kind == :password && input_html[:inputmode].to_s == "numeric")

  def digits_only(data)
    { **data, controller: [ data[:controller], "digits-only" ].compact.join(" ") }
  end

  def option!(table, key, component)
    table.fetch(key.to_sym) { raise ArgumentError, "#{component} : « #{key} » inconnu (#{table.keys.join(', ')})" }
  end

  # Ce que partagent les groupes de radios et de cases : grille, id, aide, première erreur, libellé, classe d'option,
  # et les attributs ARIA de chaque contrôle.
  def choice_group(component, form, method, label:, hint:, columns:)
    grid = RADIO_COLUMNS.fetch(columns) do
      raise ArgumentError, "#{component} columns : « #{columns} » inconnu (#{RADIO_COLUMNS.keys.join(', ')})"
    end
    id = form.field_id(method)
    error = field_errors(form.object, method).first
    described_by = [ ("#{id}_hint" if hint), ("#{id}_error" if error) ].compact.join(" ").presence

    { form:, method:, id:, hint:, error:, grid:, label: label || field_label(form.object, method),
      option_class: class_names(RADIO_OPTION, RADIO_STATES[error ? :invalid : :valid]),
      aria: { "aria-invalid": ("true" if error), "aria-describedby": described_by } }
  end

  # Ferme le menu, rend le focus au bouton ⋮ puis ouvre la <dialog> : à sa fermeture, le focus revient au bouton.
  def dropdown_dialog_item(content, classes, dialog)
    tag.button(content, type: "button", class: class_names(classes, "cursor-pointer text-left"), role: "menuitem",
                        tabindex: -1, "aria-haspopup": "dialog", "aria-controls": dialog,
                        data: { action: "dropdown#openDialog", dropdown_dialog_param: dialog })
  end

  # Les attributs racine du fichier (viewBox, fill, stroke, stroke-width) sont écrits une fois, sur le <symbol> : son
  # instance dans <use> les porte, et son tracé en hérite ; `currentColor` y prend la couleur du <svg> (ADR-0067, levier 3c).
  def sprite_icon(set, name, classes, a11y)
    root, paths = ICON_CACHE[[ set, name, :sprite ]] ||= begin
      attributes, inner = heroicon_source(set, name).match(%r{\A<svg ([^>]*)>\s*(.*?)\s*</svg>\z}m).captures
      [ attributes.gsub(/\s*(?:xmlns|aria-hidden|data-slot)="[^"]*"/, "").strip, inner ]
    end
    id = "#{@icon_sprite_prefix}icon-#{set.tr('/', '-')}-#{name}"
    @icon_sprite[id] ||= [ root, paths ]
    %(<svg class="#{ERB::Util.html_escape(classes)}" #{a11y} focusable="false"><use href="##{id}"></use></svg>).html_safe # rubocop:disable Rails/OutputSafety -- classes échappées, identifiant du fichier vendu
  end

  def heroicon_source(set, name)
    ICON_CACHE[[ set, name ]] ||= begin
      path = (ICON_ROOTS.map { it.join(set, "#{name}.svg") }.find(&:file?) if name.match?(/\A[a-z0-9-]+\z/))
      raise ArgumentError, "ui_icon : icône « #{name} » absente de vendor/heroicons/#{set} et de vendor/lnclass-icons/#{set}" unless path

      path.read.strip
    end
  end

  def field_classes(kind, error, extra)
    return class_names(FIELD_CHECKBOX, extra) if kind == :checkbox

    class_names(FIELD_INPUT, FIELD_SHAPES[kind] || "min-h-tap", FIELD_STATES[error ? :invalid : :valid], extra)
  end

  def field_errors(object, method)
    object.respond_to?(:errors) ? object.errors[method] : []
  end

  def field_label(object, method)
    object.class.respond_to?(:human_attribute_name) ? object.class.human_attribute_name(method) : method.to_s.humanize
  end

  def avatar_initials(name)
    words = name.to_s.split
    return "?" if words.empty?

    [ words.first, words.last ].uniq.map { |word| word[0] }.join.upcase
  end

  def pagination_href(param, page)
    "#{request.path}?#{request.query_parameters.merge(param.to_s => page).to_query}"
  end
end
