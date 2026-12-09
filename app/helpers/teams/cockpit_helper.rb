# 🌐 UI · Teams::CockpitHelper — mise en forme des chiffres du Cockpit de l'équipe (UDR « cockpit de l'équipe »)
# Rôle : nombres, variation contre S-1, libellé de semaine, géométrie des barres SVG ; « — » pour l'absence de données, aucun style en ligne
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module CockpitHelper
    NBSP = " ".freeze
    MINUS = "−".freeze
    DASH = "—".freeze
    # Géométrie d'un graphique de barres : viewBox de BAR_STEP par semaine sur BAR_AREA + LABEL_AREA de haut.
    BAR_STEP = 24
    BAR_WIDTH = 18
    BAR_AREA = 80
    LABEL_AREA = 14
    MIN_BAR = 2

    def cockpit_number(value) = value.nil? ? DASH : number_with_delimiter(value.to_i, delimiter: NBSP)

    # « +10,0 % vs S-1 » ; « — » sans semaine de comparaison (jamais 0 %).
    def cockpit_delta(current, previous)
      return DASH if current.nil? || previous.nil? || previous.zero?

      change = (current - previous) * 100.0 / previous
      sign = (change.positive? && "+") || (change.negative? && MINUS) || ""
      value = number_with_precision(change.abs, precision: 1, separator: ",")
      t("teams.cockpit.shared.delta", sign:, value:, nbsp: NBSP)
    end

    # Les paramètres propres à un onglet qui suivent d'un onglet à l'autre et du sélecteur de semaine : Élèves / Enseignants et découpe de la
    # Rétention. Une valeur hors liste (inconnue, tableau, hash) est ignorée : l'onglet retombe sur son défaut.
    def cockpit_carry
      population = params[:population]
      split = params[:split]
      { population: (population if Ports::Analytics::RetentionReadPort::POPULATIONS.map(&:to_s).include?(population)),
        split: (split if Ports::Analytics::RetentionReadPort::SPLITS.map(&:to_s).include?(split)) }.compact
    end

    # Le nom d'une source d'inscription ; hors de la liste fermée (donnée ancienne), « Autre » et non une traduction manquante.
    def cockpit_source_label(source)
      t("analytics.shared.sources.#{source}", default: t("analytics.shared.sources.#{Entities::Analytics::Source::UNKNOWN}"))
    end

    # « Semaine du 30 nov. », suivie de « · vacances » pour une semaine de vacances.
    def cockpit_week_label(week, calendar)
      calendar.holiday_week?(week) ? t("teams.cockpit.shared.week_holiday", label: week.label) : week.label
    end

    # Une barre par semaine, la plus haute à BAR_AREA, une valeur nulle ou absente à MIN_BAR (elle reste visible).
    # Tout en pour cent du graphique (largeur pour x, hauteur pour y) : le SVG n'a pas de viewBox et remplit son conteneur, à 390 comme à 1440 px.
    # → [{ x:, y:, width:, height:, value:, holiday:, selected:, label_x: }]
    def cockpit_bars(series:, weeks:, calendar:, selected:)
      top = series.values.compact.max.to_i
      step = 100.0 / weeks.size
      width = step * BAR_WIDTH / BAR_STEP
      weeks.each_with_index.map do |week, index|
        value = series[week.monday]
        height = top.positive? && value.to_i.positive? ? [ (value * BAR_AREA / top.to_f).round, MIN_BAR ].max : MIN_BAR
        { x: bar_percent((index * step) + ((step - width) / 2)), y: bar_percent_of_height(BAR_AREA - height), width: bar_percent(width),
          height: bar_percent_of_height(height), value:, holiday: calendar.holiday_week?(week), selected: week == selected,
          label_x: bar_percent((index * step) + (step / 2)) }
      end
    end

    # « 12 semaines, de 1 980 à 2 418 » : la série dite en clair, pour l'aria-label du SVG.
    def cockpit_bars_label(values, count)
      measured = values.compact
      return t("teams.cockpit.shared.no_data_short") if measured.empty?

      t("teams.cockpit.shared.bars_label", count:, first: cockpit_number(measured.first), last: cockpit_number(measured.last))
    end

    private

    def bar_percent(value) = "#{value.round(3)}%"

    def bar_percent_of_height(units) = bar_percent(units * 100.0 / (BAR_AREA + LABEL_AREA))
  end
end
