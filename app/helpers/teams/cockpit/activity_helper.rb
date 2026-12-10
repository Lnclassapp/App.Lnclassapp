# 🌐 UI · Teams::Cockpit::ActivityHelper — mise en forme de l'onglet « Activité » du Cockpit (UDR « cockpit, onglet Activité » §3)
# Rôle : libellés de jour et de période, variation en texte, échelle et points des courbes SVG rendues par le serveur, aria-label
# ADR  : XXXX (agrégat d'activité quotidienne) §4.4, 0051 · UDR : XXXX (cockpit, onglet Activité)
module Teams
  module Cockpit
    module ActivityHelper
      NBSP = Teams::CockpitHelper::NBSP
      DASH = Teams::CockpitHelper::DASH
      MINUS = Teams::CockpitHelper::MINUS
      # Géométrie de la courbe : viewBox 640 × 220.
      CURVE_LEFT = 40
      CURVE_RIGHT = 630
      CURVE_TOP = 20
      CURVE_BOTTOM = 200
      MIN_SCALE = 10
      SCOPE = "teams.cockpit.activities.shared".freeze

      # « 9 déc. »
      def activity_day_label(date) = "#{date.day} #{Entities::Analytics::SchoolWeek::MONTHS.fetch(date.month - 1)}"

      # « 14 h »
      def activity_hour_label(hour) = t("#{SCOPE}.hour", hour:)

      # « 30 derniers jours », « du 1 déc. au 9 déc. ».
      def activity_period_label(period)
        return custom_range_label(period) if period.preset == "custom"

        t("#{SCOPE}.#{period.label_key}")
      end

      # « ↑ +12 % », « ↓ −3 % », « → 0 % » ; « — » sans mesure à comparer (jamais une variation depuis zéro).
      def activity_delta(current, previous)
        return DASH if current.nil? || previous.nil? || previous.zero?

        change = ((current - previous) * 100.0 / previous).round
        arrow, sign = change.positive? ? [ "↑", "+" ] : (change.negative? ? [ "↓", MINUS ] : [ "→", "" ])
        "#{arrow} #{sign}#{change.abs}#{NBSP}%"
      end

      # « 18,4 % »
      def activity_ratio(value) = value.nil? ? DASH : "#{number_with_precision(value, precision: 1, separator: ",")}#{NBSP}%"

      def activity_average(value) = value.nil? ? DASH : cockpit_number(value.round)

      # Plus haute valeur affichée, arrondie au multiple de 5 × 10^(chiffres − 2) au-dessus (10 au moins) : des graduations lisibles.
      def activity_curve_max(series, live)
        top = (series.flat_map { [ it.dau, it.wau, it.mau ] } + [ live.to_i ]).max
        return MIN_SCALE if top <= MIN_SCALE

        unit = 5 * (10**(top.to_s.size - 2))
        (top.fdiv(unit).ceil * unit)
      end

      # [[valeur, ordonnée]] : le sommet, deux tiers, un tiers et zéro.
      def activity_gridlines(max)
        [ max, (max * 2 / 3.0).round, (max / 3.0).round, 0 ].zip([ CURVE_TOP, 80, 140, CURVE_BOTTOM ])
      end

      # Une polyline par suite de jours agrégés consécutifs : un jour manquant coupe la ligne. → ["40,110 237,20", …]
      def activity_curve_segments(days, series, key, max)
        by_day = series.index_by(&:day)
        runs = days.each_with_index.slice_when { |(_, _), (day, _)| !by_day.key?(day) }.map { |run| run.select { |day, _| by_day.key?(day) } }
        runs.reject(&:empty?).map do |run|
          run.map { |day, index| "#{curve_x_at(index, days.size)},#{curve_y_at(by_day.fetch(day).public_send(key), max)}" }.join(" ")
        end
      end

      # Le jour en cours sur la série DAU : { x:, y: }, nil s'il n'est pas dans la période.
      def activity_live_point(days, live, max)
        return nil if live.nil?

        { x: curve_x_at(days.size - 1, days.size), y: curve_y_at(live, max) }
      end

      # Premier, milieu et dernier jour sous l'axe. → [[x, "6 déc."], …]
      def activity_axis_labels(days)
        [ 0, (days.size - 1) / 2, days.size - 1 ].uniq.map { [ curve_x_at(it, days.size), activity_day_label(days.fetch(it)) ] }
      end

      # « DAU sur 30 jours, de 1 210 à 1 480 ; WAU de … ; MAU de … » : la série dite en clair.
      def activity_curve_label(series, days_count)
        ends = ->(key) { { first: cockpit_number(series.first.public_send(key)), last: cockpit_number(series.last.public_send(key)) } }
        [ t("#{SCOPE}.curve_label.dau", count: days_count, **ends.(:dau)), t("#{SCOPE}.curve_label.wau", **ends.(:wau)),
          t("#{SCOPE}.curve_label.mau", **ends.(:mau)) ].join(" ; ")
      end

      private

      # Une plage sur deux années dit l'année de chaque bout : « du 1 déc. 2025 au 1 déc. 2026 ».
      def custom_range_label(period)
        dates = [ period.from, period.to ]
        labels = dates.map { period.from.year == period.to.year ? activity_day_label(it) : "#{activity_day_label(it)} #{it.year}" }
        t("#{SCOPE}.custom_range", from: labels.first, to: labels.last)
      end

      def curve_x_at(index, count) = count < 2 ? CURVE_LEFT : (CURVE_LEFT + (index * (CURVE_RIGHT - CURVE_LEFT) / (count - 1.0))).round

      def curve_y_at(value, max) = (CURVE_BOTTOM - (value * (CURVE_BOTTOM - CURVE_TOP) / max.to_f)).round
    end
  end
end
