# 🌐 UI · Teams::SchoolHealthHelper — mise en forme de l'onglet « Établissements » du Cockpit (tendance, mini-courbe SVG)
# Rôle : « −31 % » ou « — », points d'une courbe de 5 semaines, classes de couleur par statut (signe et mot disent la tendance, jamais la couleur seule)
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Teams
  module SchoolHealthHelper
    SPARK_WIDTH = 80
    SPARK_HEIGHT = 22
    SPARK_PAD = 3
    PILL = { at_risk: "bg-warning-soft text-warning", growing: "bg-success-soft text-success", stable: "bg-mist text-ink" }.freeze
    STROKE = { at_risk: "stroke-warning", growing: "stroke-success", stable: "stroke-mute" }.freeze

    # « +18 % », « −31 % » (espace insécable), « — » sans point de départ.
    def school_health_change(change)
      return Teams::CockpitHelper::DASH if change.nil?

      sign = (change.round.positive? && "+") || (change.round.negative? && Teams::CockpitHelper::MINUS) || ""
      "#{sign}#{change.abs.round}#{Teams::CockpitHelper::NBSP}%"
    end

    # « x,y x,y … » : la série mise à l'échelle de sa propre amplitude ; plate au milieu si toutes les valeurs sont égales.
    def school_health_points(series)
      low, high = series.minmax
      step = SPARK_WIDTH.to_f / (series.size - 1)
      span = SPARK_HEIGHT - (2 * SPARK_PAD)
      series.each_with_index.map do |value, index|
        y = high == low ? SPARK_HEIGHT / 2.0 : SPARK_PAD + (span * (high - value) / (high - low).to_f)
        "#{(index * step).round(1)},#{y.round(1)}"
      end.join(" ")
    end

    # « 100 à 70 en 4 semaines » : la série dite en clair pour l'aria-label.
    def school_health_series_label(series) = t("teams.cockpit.school_healths.show.series_label", from: series.first, to: series.last)

    def school_health_pill_class(status) = PILL.fetch(status)

    def school_health_stroke_class(status) = STROKE.fetch(status)
  end
end
