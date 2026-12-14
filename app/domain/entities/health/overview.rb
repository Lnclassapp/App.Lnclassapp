# 🧠 DOMAINE · Entities::Health::Overview
# Rôle : les chiffres de l'écran « Support et santé » (écrans sous 1,5 s, erreurs serveur, tâches en échec, push délivrés, cumul nocturne, à traiter) à partir des mesures lues ; Ruby pur
# ADR  : 0155 (§4.2, §4.4) · UDR : 0201 (cockpit de l'équipe)
module Entities
  module Health
    # Les mesures arrivent par Ports::Health::OverviewReadPort ; ici on décide : un écran n'est classé qu'à partir de 50 requêtes GET,
    # il est « sous 1,5 s » quand 95 % au moins de ses requêtes durent 1,5 s ou moins (exact : 1 500 est un seuil de l'histogramme),
    # son p95 est interpolé dans sa classe. Une mesure absente vaut nil, jamais 0.
    class Overview
      SCREEN_BUDGET_MS = 1500
      PERCENTILE = 0.95
      MIN_SCREEN_REQUESTS = 50
      SLOWEST_SHOWN = 5
      # Statuts d'envoi qui comptent pour « Push délivrés » ; `disabled` et `not_configured` n'ont rien tenté.
      PUSH_ATTEMPTED = %w[delivered retry failed gone].freeze
      PUSH_FAILED = %w[retry failed gone].freeze
      # Le cumul de 1 h 10 (Abidjan = UTC) n'est attendu pour la veille qu'à partir de 2 h : avant, l'avant-veille suffit.
      NIGHTLY_GRACE = 2.hours

      Screen = Data.define(:key, :requests, :p95, :share_under_budget) do
        def within_budget? = share_under_budget >= PERCENTILE
      end

      attr_reader :since, :first_sample_at, :requests, :server_errors, :push

      # since : début de la fenêtre lue ; first_sample_at : première heure mesurée de toute la table (nil si aucune) ;
      # screens : [{ key:, histogram: LatencyHistogram }] des écrans servis en GET ; requests, server_errors : toutes méthodes ;
      # failed_jobs : [{ class_name:, count: }] ; push : { statut => nombre } ; nightly_day : dernier jour agrégé (Date | nil) ;
      # nightly_run_failed : la dernière exécution du cumul a-t-elle échoué (true, false, nil sans exécution mesurée).
      def initialize(now:, since:, first_sample_at:, screens:, requests:, server_errors:, failed_jobs:, push:, nightly_day:, nightly_run_failed:)
        @now = now.utc
        @since = since
        @first_sample_at = first_sample_at
        @screens = screens
        @requests = requests
        @server_errors = server_errors
        @failed_jobs = failed_jobs
        @push = push
        @nightly_day = nightly_day
        @nightly_run_failed = nightly_run_failed
      end

      # Au moins une requête mesurée dans la fenêtre ; sinon l'écran dit « pas encore de mesure ».
      def measured? = requests.positive?

      # Les écrans classés (50 requêtes GET au moins), le plus lent d'abord, puis le plus visité, puis par clé.
      def counted_screens
        @counted_screens ||= @screens.filter_map { build_screen(it) }.sort_by { [ -it.p95, -it.requests, it.key ] }
      end

      def slowest = counted_screens.first(SLOWEST_SHOWN)

      def within_budget_count = counted_screens.count(&:within_budget?)

      # Part des écrans classés dont le p95 tient sous 1,5 s, de 0 à 100 ; nil sans écran classé.
      def within_budget_percent
        counted_screens.empty? ? nil : within_budget_count * 100.0 / counted_screens.size
      end

      # Part des requêtes (toutes méthodes) en erreur serveur, de 0 à 100 ; nil sans requête.
      def server_error_percent = requests.zero? ? nil : server_errors * 100.0 / requests

      # Tâches en attente dans Mission Control, par classe, la plus nombreuse d'abord.
      def failed_jobs = @failed_jobs.sort_by { [ -it.fetch(:count), it.fetch(:class_name) ] }

      def failed_jobs_total = @failed_jobs.sum { it.fetch(:count) }

      def push_attempted = push.values_at(*PUSH_ATTEMPTED).sum(&:to_i)

      def push_failed = push.values_at(*PUSH_FAILED).sum(&:to_i)

      # delivered / (delivered + retry + failed + gone), de 0 à 100 ; nil sans envoi tenté.
      def push_delivered_percent = push_attempted.zero? ? nil : push.fetch("delivered", 0) * 100.0 / push_attempted

      # :ok (hier agrégé, dernière exécution sans échec) · :late (jours de retard) · :failed (à jour mais dernière exécution en échec) · :unknown (rien d'agrégé).
      def nightly_status
        return :unknown if @nightly_day.nil?
        return :late if nightly_late_days.positive?

        @nightly_run_failed ? :failed : :ok
      end

      # Jours entre le jour attendu (hier) et le dernier jour agrégé, 0 si à jour ; nil sans jour agrégé.
      def nightly_late_days = @nightly_day && [ (expected_day - @nightly_day).to_i, 0 ].max

      # « À traiter » : les tâches en échec par classe, puis le cumul nocturne s'il est en retard ou en échec.
      def to_treat
        items = failed_jobs.map { { kind: :failed_jobs, class_name: it.fetch(:class_name), count: it.fetch(:count) } }
        items << { kind: :nightly_late, days: nightly_late_days } if nightly_status == :late
        items << { kind: :nightly_failed } if nightly_status == :failed
        items
      end

      private

      def expected_day = (@now - NIGHTLY_GRACE).to_date - 1

      def build_screen(raw)
        histogram = raw.fetch(:histogram)
        return if histogram.total < MIN_SCREEN_REQUESTS

        Screen.new(key: raw.fetch(:key), requests: histogram.total, p95: histogram.percentile(PERCENTILE),
                   share_under_budget: histogram.share_under(SCREEN_BUDGET_MS))
      end
    end
  end
end
