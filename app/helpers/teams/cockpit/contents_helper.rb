# 🌐 UI · Teams::Cockpit::ContentsHelper — mise en forme de l'onglet « Contenus » du Cockpit (UDR « cockpit de l'équipe » § Contenus)
# Rôle : pourcentages, variation en points, période, raison et détail d'un exercice à corriger, tableau de couverture niveau × matière
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module Cockpit
    module ContentsHelper
      Rules = Entities::Analytics::ContentRules
      T = "teams.cockpit.contents.show".freeze
      # Fonds teintés des pastilles (jetons du design system) : rose pour les bonnes réponses, jaune pour l'abandon.
      BADGE_CORRECT = "bg-tint-pink text-ink".freeze
      BADGE_ABANDONMENT = "bg-tint-yellow text-ink".freeze

      # « 14 % » ; « — » sans donnée (jamais 0 %).
      def contents_percent(rate)
        return Teams::CockpitHelper::DASH if rate.nil?

        "#{rate.round}#{Teams::CockpitHelper::NBSP}%"
      end

      # « ↑ +2 pts vs 30 j précédents » ; « — » sans l'une des deux périodes ; signe et flèche disent le sens, jamais la couleur.
      def contents_points_delta(current, previous)
        return Teams::CockpitHelper::DASH if current.nil? || previous.nil?

        points = (current - previous).round
        sign = (points.positive? && "+") || (points.negative? && Teams::CockpitHelper::MINUS) || ""
        arrow = (points.positive? && "↑ ") || (points.negative? && "↓ ") || ""
        t("#{T}.points", count: points.abs, value: points.abs, sign:, arrow:)
      end

      # « 7 nov. » : jour et mois abrégé.
      def contents_day(date) = "#{date.day} #{Entities::Analytics::SchoolWeek::MONTHS.fetch(date.month - 1)}"

      def contents_period_label(from, to) = t("#{T}.period", from: contents_day(from), to: contents_day(to))

      # { text:, label:, class: } de la pastille d'une ligne : la mesure en défaut (texte court, et phrase pour les lecteurs d'écran) ;
      # les bonnes réponses d'abord quand les deux le sont.
      def contents_badge(row)
        if Rules.low_correct_rate?(row[:correct_rate])
          rate = contents_percent(row[:correct_rate])
          { text: rate, label: t("#{T}.weak.badge_correct", rate:), class: BADGE_CORRECT }
        else
          rate = contents_percent(row[:abandonment_rate])
          { text: rate, label: t("#{T}.weak.badge_abandonment", rate:), class: BADGE_ABANDONMENT }
        end
      end

      # Les phrases sous le titre : chaque mesure en défaut, puis les séances perdues.
      def contents_details(row)
        sessions = row[:sessions]
        lines = []
        lines << t("#{T}.weak.correct", rate: contents_percent(row[:correct_rate]), count: sessions) if Rules.low_correct_rate?(row[:correct_rate])
        lines << t("#{T}.weak.abandonment", rate: contents_percent(row[:abandonment_rate]), count: sessions) if Rules.high_abandonment_rate?(row[:abandonment_rate])
        lines << t("#{T}.weak.lost", count: row[:lost_sessions])
        lines.join(" · ")
      end

      # Le tableau de couverture : { materials: [nom court], rows: [{ level:, cells: ["5 / 9" ou « — »] }] } ; seuls les niveaux et
      # matières qui ont au moins une leçon publiée y figurent, dans l'ordre du programme.
      def contents_coverage_table(coverage, labels)
        by_pair = coverage.index_by { [ it[:level], it[:material] ] }
        materials = labels[:materials].select { |material| coverage.any? { it[:material] == material[:slug] } }
        rows = labels[:levels].select { |level| coverage.any? { it[:level] == level[:slug] } }.map do |level|
          { level: level[:name], cells: materials.map { |material| contents_coverage_cell(by_pair[[ level[:slug], material[:slug] ]]) } }
        end
        { materials: materials.pluck(:name), rows: }
      end

      # « 5 / 9 » ; « — » quand la matière est absente du niveau.
      def contents_coverage_cell(entry)
        return Teams::CockpitHelper::DASH if entry.nil?

        t("#{T}.coverage.cell", done: entry[:done], published: entry[:published])
      end
    end
  end
end
