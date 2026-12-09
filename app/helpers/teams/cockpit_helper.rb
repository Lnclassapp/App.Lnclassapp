# 🌐 UI · Teams::CockpitHelper — mise en forme des chiffres du Cockpit de l'équipe (UDR « cockpit de l'équipe »)
# Rôle : nombres, variation contre S-1, libellé de semaine, géométrie des barres SVG ; « — » pour l'absence de données, aucun style en ligne
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module CockpitHelper
    NBSP = " ".freeze
    MINUS = "−".freeze
    DASH = "—".freeze
    # Géométrie d'un graphique de barres : viewBox de BAR_STEP par semaine sur BAR_AREA de haut.
    BAR_STEP = 24
    BAR_WIDTH = 18
    BAR_AREA = 80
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

    # « 09/12/2026 00:00 » : l'heure à laquelle s'arrêtent les chiffres (cumul nocturne).
    def cockpit_stamp(time) = time.in_time_zone.strftime("%d/%m/%Y %H:%M")

    # Une source du Cockpit se lit par sa traduction si elle est dans la liste fermée de Entities::Analytics::Source, « Autre » sinon :
    # jamais une clé lue dans un texte venu de la base (un libellé inconnu ou pointé ne trouve aucune traduction).
    def cockpit_source_label(source)
      key = Entities::Analytics::Source::ALL.include?(source) ? source : Entities::Analytics::Source::UNKNOWN
      t("analytics.shared.sources.#{key}")
    end

    # « Semaine du 30 nov. », suivie de « · vacances » pour une semaine de vacances.
    def cockpit_week_label(week, calendar)
      calendar.holiday_week?(week) ? t("teams.cockpit.shared.week_holiday", label: week.label) : week.label
    end

    # Une barre par semaine, la plus haute à BAR_AREA, une valeur nulle ou absente à MIN_BAR (elle reste visible).
    # → [{ x:, y:, width:, height:, value:, holiday:, selected:, label_x: }]
    def cockpit_bars(series:, weeks:, calendar:, selected:)
      top = series.values.compact.max.to_i
      weeks.each_with_index.map do |week, index|
        value = series[week.monday]
        height = top.positive? && value.to_i.positive? ? [ (value * BAR_AREA / top.to_f).round, MIN_BAR ].max : MIN_BAR
        { x: index * BAR_STEP + ((BAR_STEP - BAR_WIDTH) / 2), y: BAR_AREA - height, width: BAR_WIDTH, height:, value:,
          holiday: calendar.holiday_week?(week), selected: week == selected, label_x: (index * BAR_STEP) + (BAR_STEP / 2) }
      end
    end

    # « 12 semaines, de 1 980 à 2 418 » : la série dite en clair, pour l'aria-label du SVG.
    def cockpit_bars_label(values, count)
      measured = values.compact
      return t("teams.cockpit.shared.no_data_short") if measured.empty?

      t("teams.cockpit.shared.bars_label", count:, first: cockpit_number(measured.first), last: cockpit_number(measured.last))
    end
  end
end
