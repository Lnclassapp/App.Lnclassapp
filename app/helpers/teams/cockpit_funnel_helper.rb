# 🌐 UI · Teams::CockpitFunnelHelper — mise en forme de l'onglet « Entonnoirs » du Cockpit
# Rôle : largeur de barre par paliers de 5 % (classes littérales, aucun style), pourcentages et médiane en texte ; « — » sans mesure
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) §3
module Teams
  module CockpitFunnelHelper
    # Chaînes littérales : Tailwind ne compile que les classes qu'il lit dans les sources. Paliers de 5 %, de 0 à 100.
    BAR_WIDTHS = %w[w-0 w-1/20 w-1/10 w-3/20 w-1/5 w-1/4 w-3/10 w-7/20 w-2/5 w-9/20 w-1/2 w-11/20 w-3/5 w-13/20 w-7/10 w-3/4
                    w-4/5 w-17/20 w-9/10 w-19/20 w-full].freeze
    STEP = 5

    # `share` : 0 à 100 ou nil ; une valeur mesurée mais non nulle garde au moins un palier pour rester visible.
    def funnel_bar_width(share)
      return BAR_WIDTHS.first if share.nil? || share <= 0

      BAR_WIDTHS.fetch([ (share / STEP).round, 1 ].max.clamp(0, BAR_WIDTHS.size - 1))
    end

    # 66,7 → « 67 % » (espace insécable) ; « — » sans mesure.
    def funnel_percent(value) = value.nil? ? CockpitHelper::DASH : "#{value.round}#{CockpitHelper::NBSP}%"

    # « 4 j » ; « — » sans médiane.
    def funnel_days(days) = days.nil? ? CockpitHelper::DASH : t("teams.cockpit.funnels.show.days", count: days)

    # La part de la première marche mesurée, 0 à 100 ; nil si elle n'est pas mesurée.
    def funnel_student_rows(steps)
      top = steps.filter_map { it[:count] }.find(&:positive?)
      previous = nil
      steps.map do |row|
        count = row[:count]
        built = { step: row[:step], count:, share: (count && top ? count * 100.0 / top : nil),
                  conversion: (count && previous&.positive? ? count * 100.0 / previous : nil) }
        previous = count
        built
      end
    end
  end
end
