# 🌐 UI · Assessment::ComprehensionHelper — couleur, icône et libellé de la compréhension d'un exercice assigné
# Rôle : seul endroit où une catégorie, un signe de progrès ou un badge d'élève devient une classe, une icône ou un texte (écrans enseignant)
# ADR  : 0033, 0079, 0097 (§4.6) · UDR : 0072 (§3.2, §3.3), 0109 (§3.2), enseignant (§3.8)
module Assessment
  module ComprehensionHelper
    DOT_CLASSES = { struggling: "bg-struggling", fragile: "bg-fragile", acquired: "bg-success" }.freeze
    SOFT_CLASSES = { struggling: "bg-struggling-soft", fragile: "bg-fragile-soft", acquired: "bg-success-soft" }.freeze
    TREND_ICONS = { progress: "arrow-trending-up", decline: "arrow-trending-down",
                    stable: "arrow-long-right", stagnant: "arrow-long-right" }.freeze
    # Les tons de BadgesHelper::BADGE_LEVEL_TONES, appliqués à l'icône seule ; un palier à 0 s'atténue (UDR-0072 §3.3).
    BADGE_ICON_CLASSES = { bronze: "text-warning", silver: "text-mute", gold: "text-gold", diamond: "text-info" }.freeze
    # Le trophée des paliers, défini une fois par page puis repris par <use> : 28 trophées en ligne pesaient 26,7 Ko sur
    # la page classe (Lot C, D3 ; budget de l'ADR-0067).
    TROPHY_SYMBOL_ID = "comprehension-trophy"
    TROPHY_PATH = File.read(Rails.root.join("vendor/heroicons/20/solid/trophy.svg"))[%r{<path .*?/>}m].freeze

    # category : :struggling, :fragile, :acquired, ou nil (moins de 5 faits : pas encore lisible).
    def comprehension_dot_class(category)
      category.nil? ? "bg-line" : DOT_CLASSES.fetch(category)
    end

    def comprehension_soft_class(category)
      category.nil? ? "bg-mist" : SOFT_CLASSES.fetch(category)
    end

    def comprehension_label(category)
      t("assessment.comprehension.categories.#{category || :unreadable}")
    end

    # trend : :progress, :decline, :stable, :stagnant, ou nil (un seul essai : un libellé, pas d'icône).
    def trend_icon(trend)
      TREND_ICONS.fetch(trend) unless trend.nil?
    end

    def trend_label(trend)
      t("assessment.comprehension.trends.#{trend || :single}")
    end

    # AS-23 (ADR-0097 §4.6, UDR-0109 §3.2) : le prochain geste d'une lecture (ComprehensionDetailQuery::Detail), choisi par le
    # domaine ; la vue ne fait que le traduire. → [ symbole, interpolations de assessment.comprehension.next_step.* ] | nil
    def comprehension_next_step(comprehension)
      pending = comprehension.present - comprehension.done
      decline = comprehension.trend_counts.fetch(:decline)
      step = Entities::Assessment::NextStep.for(done: comprehension.done, pending:, readable: comprehension.readable,
                                                dominant: comprehension.category, decline:)
      case step
      when nil then nil
      when :remind then [ step, { count: pending, min: Entities::Assessment::Comprehension::MIN_DONE_FOR_READING } ]
      when :watch_decline then [ step, { count: decline } ]
      when :revisit_notion then [ step, { count: comprehension.badge_counts.fetch(:none) + comprehension.badge_counts.fetch(:bronze), target: revisit_target(comprehension, :notion) } ]
      when :revisit_questions then [ step, { target: revisit_target(comprehension, :questions) } ]
      else [ step, {} ]
      end
    end

    # « la question 3 », la moins réussie de la classe (maquette) ; sans tentative, de quoi dire quand même quoi reprendre.
    def revisit_target(comprehension, fallback)
      number = comprehension.weakest_question
      number ? t("assessment.comprehension.next_step.target.question", number:) : t("assessment.comprehension.next_step.target.#{fallback}")
    end
    private :revisit_target

    # ux-compte-enseignant, Lot C : « 5 en Or, 5 en Bronze », les médailles présentes seulement, la plus haute d'abord ; "" sans médaille.
    def comprehension_medal_summary(badge_counts)
      parts = Entities::Assessment::Grading::BADGE_ORDER.reverse.filter_map do |level|
        count = badge_counts.fetch(level)
        t("assessment.comprehension.medal_part", count:, level: badge_label(level)) if count.positive?
      end
      parts.join(", ")
    end

    # Les questions du devoir, de la moins à la plus réussie (à égalité, l'ordre de l'énoncé) ; sans tentative, elles n'ont pas de score à lire.
    def comprehension_weakest_questions(questions)
      questions.reject { it.rate.nil? }.sort_by { [ it.rate, it.number ] }
    end

    def comprehension_badge_class(level, count)
      count.zero? ? "text-line" : BADGE_ICON_CLASSES.fetch(level)
    end

    # UDR enseignant §3.8 : une des cinq cases du rapport. badge : :none (« À refaire » : fait, sans médaille gagnée) ou un palier.
    def comprehension_box_label(badge)
      badge == :none ? t("assessment.comprehension.badge_none") : badge_label(badge)
    end

    # UDR médailles : la pastille d'un élève qui a fait l'exercice, sa médaille seule (trophée du palier + nom, « À refaire » sans
    # médaille dans la classe) ; jamais la note sur 20. student : répond à badge (:none ou un palier).
    def comprehension_grade_badge(student)
      level = student.badge unless student.badge == :none
      parts = [ (comprehension_trophy(comprehension_badge_class(level, 1)) if level), tag.span(comprehension_box_label(student.badge), class: "text-ink") ]
      ui_badge safe_join(parts.compact, " "), tone: :neutral
    end

    # La pastille d'un élève qui n'a pas fait l'exercice : « En retard » une fois la date limite passée, sinon rien.
    def comprehension_late_badge(overdue)
      ui_badge t("assessment.comprehension.student.late"), tone: :warning, dot: true if overdue
    end

    # Le premier appel d'une page émet aussi le <symbol> ; les suivants ne font que le reprendre.
    def comprehension_trophy(css_class, size: "size-4")
      icon = tag.svg(tag.use(href: "##{TROPHY_SYMBOL_ID}"), viewBox: "0 0 20 20", fill: "currentColor",
                     class: class_names(size, "shrink-0", css_class), "aria-hidden": "true", focusable: "false")
      return icon if @comprehension_trophy_defined

      @comprehension_trophy_defined = true
      symbol = tag.symbol(TROPHY_PATH.html_safe, id: TROPHY_SYMBOL_ID, viewBox: "0 0 20 20") # rubocop:disable Rails/OutputSafety -- fichier vendu, jamais une saisie
      safe_join([ tag.svg(symbol, class: "absolute size-0 overflow-hidden", "aria-hidden": "true", focusable: "false"), icon ])
    end
  end
end
