# 🔌 INFRA · Health::SampleStore
# Rôle : écrit les mesures de santé par un seul INSERT … ON CONFLICT DO UPDATE additif (health_samples) et purge au-delà de 90 jours
# ADR  : 0155 (§4.1, §4.3, §6)
module Health
  class SampleStore
    RETENTION = 90.days
    UNIQUE_INDEX = "index_health_samples_on_hour_and_kind_and_key".freeze
    HISTOGRAM_COLUMNS = %w[le_100 le_200 le_300 le_500 le_750 le_1000 le_1500 le_2000 le_3000 le_10000 gt_10000].freeze
    COUNTERS = (%w[count failures duration_ms_sum] + HISTOGRAM_COLUMNS).freeze
    # Deux processus qui écrivent la même heure s'additionnent ; le maximum garde le plus grand.
    ON_CONFLICT = Arel.sql(
      (COUNTERS.map { "#{it} = health_samples.#{it} + excluded.#{it}" } +
       [ "duration_ms_max = GREATEST(health_samples.duration_ms_max, excluded.duration_ms_max)" ]).join(", ")
    )

    # `rows` : des Health::Collector::Row. Une seule instruction, quel que soit leur nombre ; rend le nombre de lignes écrites.
    def upsert(rows)
      return 0 if rows.empty?

      Orm::HealthSample.upsert_all(rows.map { attributes(it) }, unique_by: UNIQUE_INDEX, on_duplicate: ON_CONFLICT, returning: false)
      rows.size
    end

    # Supprime les heures de plus de 90 jours et rend leur nombre.
    def purge(now: Time.current) = Orm::HealthSample.where(hour: ...(now - RETENTION)).delete_all

    private

    def attributes(row)
      { hour: row.hour, kind: row.kind, key: row.key, count: row.count, failures: row.failures,
        duration_ms_sum: row.duration_ms_sum, duration_ms_max: row.duration_ms_max }
        .merge(HISTOGRAM_COLUMNS.zip(row.histogram.counts).to_h)
    end
  end
end
