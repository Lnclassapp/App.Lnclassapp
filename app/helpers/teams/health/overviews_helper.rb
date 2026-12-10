# 🌐 UI · Teams::Health::OverviewsHelper — mise en forme de l'écran « Support et santé » (UDR 0201, ADR-0155)
# Rôle : pourcentages, durées, libellé d'un écran par sa route nommée, état du cumul nocturne ; « — » pour l'absence de mesure, jamais 0 %
# ADR  : 0155 (§4.4)
module Teams
  module Health
    module OverviewsHelper
      NBSP = Teams::CockpitHelper::NBSP
      DASH = Teams::CockpitHelper::DASH
      # « contrôleur#action » tel que l'écrit la mesure ; tout autre texte venu de la base est montré tel quel, jamais lu comme une clé de traduction.
      ROUTE_KEY = %r{\A(?<controller>[a-z0-9_]+(?:/[a-z0-9_]+)*)#(?<action>[a-z0-9_]+)\z}

      # « 92 % » ; « — » sans mesure.
      def health_percent(value) = value.nil? ? DASH : "#{value.round}#{NBSP}%"

      # « 0,3 % » ; « 0 % » sans erreur ; « < 0,1 % » quand il y en a mais moins qu'un dixième (jamais « 0 % » à tort) ; « — » sans requête.
      def health_error_percent(value, errors:)
        return DASH if value.nil?
        return "< 0,1#{NBSP}%" if errors.positive? && value.round(1).zero?

        "#{number_with_precision(value, precision: 1, strip_insignificant_zeros: true, separator: ',')}#{NBSP}%"
      end

      # « 850 ms » sous la seconde, « 1,9 s » au-delà.
      def health_duration(ms)
        return "#{ms.round}#{NBSP}ms" if ms < 1000

        "#{number_with_precision(ms / 1000.0, precision: 1, separator: ',')}#{NBSP}s"
      end

      # « 4 déc. » : le jour où la mesure a commencé.
      def health_day(time) = "#{time.day} #{Entities::Analytics::SchoolWeek::MONTHS.fetch(time.month - 1)}"

      # Le libellé de l'écran (teams.health.routes.<contrôleur>.<action>), à défaut sa route nommée.
      def health_screen_label(key)
        match = ROUTE_KEY.match(key)
        return key if match.nil?

        t("teams.health.routes.#{match[:controller]}.#{match[:action]}", default: key)
      end

      # La valeur de la tuile « Cumul nocturne » : OK, retard en jours, dernière exécution en échec, ou « — ».
      def health_nightly_value(overview)
        case overview.nightly_status
        when :ok then t("teams.health.nightly.ok")
        when :late then t("teams.health.nightly.late", count: overview.nightly_late_days)
        when :failed then t("teams.health.nightly.failed")
        else DASH
        end
      end
    end
  end
end
