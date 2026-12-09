# 🌐 UI · Teams::Cockpit::RetentionsHelper — mise en forme de l'onglet « Rétention » du Cockpit (UDR « cockpit de l'équipe » § Rétention)
# Rôle : libellés de cohorte, cellule du tableau (palier de teinte, « vac. », vide), points de la courbe SVG rendue par le serveur
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module Cockpit
    module RetentionsHelper
      STEPS = (1..Ports::Analytics::RetentionReadPort::STEPS).to_a.freeze
      # Cinq paliers fixes de teinte (borne haute du taux, fond), texte sombre sur les teintes claires, blanc au-delà de 55 %.
      # Le fond et la couleur du texte sont deux listes distinctes : la garde de marque refuse de les lire dans une même chaîne.
      TONE_BACKGROUNDS = [ [ 20, "bg-brand/10" ], [ 40, "bg-brand/30" ], [ 60, "bg-brand/50" ],
                           [ 80, "bg-brand/70" ], [ 101, "bg-brand/90" ] ].freeze
      TONE_TEXTS = %w[text-ink text-ink text-on-brand text-on-brand text-on-brand].freeze
      # Géométrie de la courbe : viewBox 640 × 220, axes de 0 à 100 %.
      CURVE_LEFT = 40
      CURVE_RIGHT = 630
      CURVE_TOP = 20
      CURVE_BOTTOM = 200

      # « 2 nov. »
      def retention_day_label(date) = "#{date.day} #{Entities::Analytics::SchoolWeek::MONTHS.fetch(date.month - 1)}"

      # « 9 déc. 2026 »
      def retention_since_label = retention_day_label(Entities::Analytics::CockpitRules::TEACHER_ACTIVITY_SINCE) +
                                  " #{Entities::Analytics::CockpitRules::TEACHER_ACTIVITY_SINCE.year}"

      # { text:, class: } d'une cellule : vide hors d'atteinte, « vac. » une semaine de vacances, sinon « 62 % » teinté.
      def retention_cell(cohort, step, as_of:, holidays:)
        return { text: "", class: "bg-mist" } unless cohort.reached?(step, as_of:)
        return { text: t("teams.cockpit.bars.holiday_short"), class: "bg-line text-mute" } if holidays.holiday_week?(cohort.week_at(step))

        rate = cohort.rate(step, as_of:)

        { text: "#{rate.round}#{Teams::CockpitHelper::NBSP}%", class: cell_tone(rate) }
      end

      def cell_tone(rate)
        index = TONE_BACKGROUNDS.index { |limit, _| rate < limit }
        "#{TONE_BACKGROUNDS.fetch(index).last} #{TONE_TEXTS.fetch(index)}"
      end

      # Points d'une courbe de S0 (100 %) à S+n de la cohorte ; l'abscisse est le pas, l'ordonnée le taux.
      def retention_curve_points(cohort, as_of:)
        rates = [ 100.0 ] + STEPS.map { cohort.rate(it, as_of:) }
        rates.each_with_index.map { |rate, step| "#{curve_x(step, rates.size)},#{curve_y(rate)}" }.join(" ")
      end

      def curve_x(step, count) = (CURVE_LEFT + (step * (CURVE_RIGHT - CURVE_LEFT) / (count - 1.0))).round

      def curve_y(rate) = (CURVE_BOTTOM - (rate * (CURVE_BOTTOM - CURVE_TOP) / 100.0)).round

      # { 100 => 20, 66 => 80, 33 => 140, 0 => 200 } : ordonnée de chaque graduation.
      def retention_gridlines = [ 100, 66, 33, 0 ].index_with { curve_y(it) }
    end
  end
end
