# 🔌 INFRA · Queries::Analytics::Sql
# Rôle : briques SQL communes des requêtes de l'entonnoir et du Cockpit (filtres, jours clos / jour en cours) ; lecture seule
# ADR  : XXXX (journal d'événements)
module Queries
  module Analytics
    module Sql
      ROLES = { students: "student", teachers: "teacher" }.freeze

      module_function

      # JIT coupé pour la requête : ces requêtes sont lourdes pour le planificateur (coût estimé élevé) mais brèves, et la compilation JIT
      # coûtait 0,5 s à chaque première exécution (mesure du Lot K : 608 ms avec, 55 ms sans).
      def rows(sql, binds)
        connection = Orm::AnalyticsEvent.connection
        connection.transaction do
          connection.raw_connection.exec("SET LOCAL jit = off") # hors journal SQL : ne compte pas dans le budget de requêtes de l'écran
          connection.select_all(Orm::AnalyticsEvent.sanitize_sql_array([ sql, binds ])).to_a
        end
      end

      CACHE_TTL = 10.minutes

      # Garde le résultat 10 minutes ; `key` doit porter tous les filtres et le jour courant.
      def cached(cache, *key, &) = cache.fetch([ "analytics", *key ], expires_in: CACHE_TTL, &)

      def role_for(population) = ROLES.fetch(population) { raise ArgumentError, "population inconnue : #{population.inspect}" }

      # Filtres établissement et classe sur la table `table` ; la classe ne joue que si l'établissement est donné.
      def scope(school_id:, classroom_id:)
        sql = +""
        sql << " AND school_id = :school_id" if school_id
        sql << " AND classroom_id = :classroom_id" if school_id && classroom_id
        sql
      end

      def binds(school_id:, classroom_id:, **more) = { school_id:, classroom_id: (school_id ? classroom_id : nil) }.merge(more)

      # Jours clos dans analytics_daily_counts (≤ dernier jour agrégé), jours suivants dans analytics_events.
      # Colonnes : name, day, events, source. Binds attendus : :names, :c_from, :c_to. Tous établissements, tous rôles.
      def counts_cte
        <<~SQL
          rolled AS (SELECT COALESCE(MAX(day), DATE '0001-01-01') AS d FROM analytics_daily_counts),
          c AS (
            SELECT name, day, events::bigint AS events, source FROM analytics_daily_counts, rolled
              WHERE name IN (:names) AND day BETWEEN :c_from AND :c_to AND day <= rolled.d
            UNION ALL
            SELECT name, occurred_on, 1, properties->>'source' FROM analytics_events, rolled
              WHERE name IN (:names) AND occurred_on BETWEEN :c_from AND :c_to AND occurred_on > rolled.d
          )
        SQL
      end

      def date(value) = value.is_a?(String) ? Date.parse(value) : value
    end
  end
end
