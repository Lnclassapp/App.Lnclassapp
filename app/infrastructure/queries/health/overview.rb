# 🔌 INFRA · Queries::Health::Overview
# Rôle : lit les mesures de santé de l'écran « Support et santé » (health_samples par (kind, hour), push_deliveries par sent_at, tâches en échec par classe, cumul nocturne) ; lecture seule, gardée 5 minutes
# ADR  : 0155 (§4.4, §4.5) · aucune donnée personnelle : des routes nommées, des classes de job, des comptes
module Queries
  module Health
    class Overview
      CACHE_TTL = 5.minutes
      ROLLUP_JOB = "Analytics::RollupDailyCountsJob".freeze
      HISTOGRAM = ::Health::SampleStore::HISTOGRAM_COLUMNS

      # cache : Rails.cache (Solid Cache en production) ; un test passe un NullStore pour lire en direct.
      def initialize(cache: Rails.cache)
        @cache = cache
      end

      # since : début de la fenêtre (une heure pleine). → les faits de Ports::Health::OverviewReadPort#facts.
      def call(since:)
        facts = @cache.fetch([ "health", "overview", since.to_i ], expires_in: CACHE_TTL) { read(since) }
        facts.merge(screens: facts.fetch(:screens).map { { key: it.fetch(:key), histogram: Entities::Health::LatencyHistogram.from_counts(it.fetch(:counts)) } })
      end

      private

      # Ce qui est gardé ne contient que des nombres, des textes et des dates : les histogrammes se reconstruisent à la lecture.
      def read(since)
        requests = request_rows(since)
        runs = rollup_runs(since)
        { first_sample_at: Orm::HealthSample.minimum(:hour), screens: screens(requests), requests: requests.sum { it.fetch("count") },
          server_errors: requests.sum { it.fetch("failures") }, failed_jobs: failed_jobs,
          push: Orm::Communication::PushDelivery.where(sent_at: since..).group(:status).count,
          nightly_day: Orm::AnalyticsDailyCount.maximum(:day), nightly_run_failed: runs&.positive? }
      end

      # Une ligne par route nommée : les durées additionnées sur la fenêtre (l'index (kind, hour) borne la lecture).
      def request_rows(since)
        sums = (%w[count failures] + HISTOGRAM).map { "SUM(#{it})::bigint AS #{it}" }.join(", ")
        Orm::HealthSample.where(kind: "request", hour: since..).group(:key).select(:key, Arel.sql(sums)).map(&:attributes).map { it.except("id") }
      end

      def screens(rows)
        served = served_in_get
        rows.select { |row| served.include?(row.fetch("key")) }.map { |row| { key: row.fetch("key"), counts: row.values_at(*HISTOGRAM) } }
      end

      # « contrôleur#action » des routes qui répondent en GET : la clé de mesure ne porte pas la méthode (ADR-0155 §4.2).
      def served_in_get
        Rails.application.routes.routes.filter_map do |route|
          next unless route.defaults[:controller] && route.verb.split("|").include?("GET")

          "#{route.defaults[:controller]}##{route.defaults[:action]}"
        end.to_set
      end

      # Les tâches qui attendent dans Mission Control, par classe (une tâche relancée ou écartée disparaît de la table).
      def failed_jobs
        Orm::HealthSample.connection.select_rows(<<~SQL.squish).map { |class_name, count| { class_name:, count: count.to_i } }
          SELECT solid_queue_jobs.class_name, COUNT(*) FROM solid_queue_failed_executions
          JOIN solid_queue_jobs ON solid_queue_jobs.id = solid_queue_failed_executions.job_id GROUP BY solid_queue_jobs.class_name
        SQL
      end

      # Les échecs de la dernière heure où le cumul nocturne a tourné dans la fenêtre ; nil sans exécution mesurée.
      def rollup_runs(since)
        Orm::HealthSample.where(kind: "job", key: ROLLUP_JOB, hour: since..).order(hour: :desc).limit(1).pick(:failures)
      end
    end
  end
end
