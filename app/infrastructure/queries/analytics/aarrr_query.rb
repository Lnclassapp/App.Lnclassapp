# 🔌 INFRA · Queries::Analytics::AarrrQuery
# Rôle : tuiles et entonnoir de l'écran AARRR de l'équipe (lecture seule) depuis les agrégats quotidiens, l'agrégat par élève et le journal ; 5 + 2 requêtes
# ADR  : XXXX (journal d'événements) §4.6 · UDR : XXXX (tableau de bord AARRR)
module Queries
  module Analytics
    # Mêmes méthodes et arguments que Ports::Analytics::AarrrReadPort. Les pourcentages vont de 0 à 100 (une décimale).
    # Les tuiles ajoutent au contrat { value:, previous:, since: } les effectifs que l'écran affiche (« 34 sur 120 », sources, part avec carte).
    class AarrrQuery
      D = Entities::Analytics::Definitions

      STEPS = %i[visits signups first_lesson_read first_exercise_completed active_week_2 card_activated].freeze
      FIRST_EVENT = { visits: "visit_landed", signups: "signup_completed", first_lesson_read: "lesson_read",
                      first_exercise_completed: "exercise_completed", active_week_2: "active_day", card_activated: "card_activated" }.freeze
      TILE_EVENTS = { acquisition: "signup_completed", activation: "exercise_completed", retention: "active_day",
                      referral: "referral_signup", revenue: "card_activated" }.freeze
      TOP_SOURCES = 3

      # `cache` : les chiffres sont gardés 10 minutes par filtre et par jour (ADR §4.5) ; un NullStore le désactive.
      def initialize(today: -> { Time.now.utc.to_date }, cache: Rails.cache)
        @today = today
        @cache = cache
      end

      def tiles(from:, to:, population: :students, school_id: nil, classroom_id: nil)
        Sql.cached(@cache, :tiles, from, to, population, school_id, classroom_id, @today.call) do
          read_tiles(from:, to:, population:, school_id:, classroom_id:)
        end
      end

      def funnel(from:, to:, school_id: nil, classroom_id: nil)
        Sql.cached(@cache, :funnel, from, to, school_id, classroom_id) { read_funnel(from:, to:, school_id:, classroom_id:) }
      end

      def funnel_by_class(step:, from:, to:, school_id: nil, classroom_id: nil)
        Sql.cached(@cache, :funnel_by_class, step, from, to, school_id, classroom_id) do
          read_funnel_by_class(step:, from:, to:, school_id:, classroom_id:)
        end
      end

      def read_tiles(from:, to:, population:, school_id:, classroom_id:)
        role = Sql.role_for(population)
        length = (to - from).to_i + 1
        previous_from = from - length
        binds = Sql.binds(school_id:, classroom_id:, role:, from:, to:, c_from: previous_from, c_to: to, su_from: previous_from,
                          pfrom: previous_from, names: %w[signup_completed referral_signup], population:,
                          retention_to: [ to, @today.call - (D::DAYS_PER_WEEK + 1) ].min)
        meta = meta_row
        counts = counts_by_window(binds, school_id:, classroom_id:)
        sinces = TILE_EVENTS.keys.index_with { |tile| since(meta[tile], from) }

        { tiles: {
            acquisition: acquisition(counts, sinces[:acquisition]),
            activation: activation(binds, population, school_id, classroom_id, sinces[:activation]),
            retention: retention(binds, population, school_id, classroom_id, sinces[:retention]),
            referral: referral(counts, sinces[:referral]),
            revenue: revenue(binds, school_id, classroom_id, sinces[:revenue])
          }, rolled_up_at: meta[:rolled] && (meta[:rolled] + 1).to_time(:utc) }
      end

      def read_funnel(from:, to:, school_id:, classroom_id:)
        binds = Sql.binds(school_id:, classroom_id:, from:, to:, c_from: from, c_to: to, names: [ "visit_landed" ], role: "student")
        edge = visits_and_firsts(binds, school_id)
        cohort = cohort_counts(binds, school_id, classroom_id)
        counts = { visits: edge[:visits], **cohort }
        STEPS.map do |step|
          { step:, count: counts[step], since: since(edge[:firsts][step], from) }
        end
      end

      def read_funnel_by_class(step:, from:, to:, school_id:, classroom_id:)
        raise ArgumentError, "marche inconnue : #{step.inspect}" unless STEPS.include?(step)
        return [] if step == :visits # les visites sont anonymes : aucune classe

        binds = Sql.binds(school_id:, classroom_id:, from:, to:, role: "student")
        label = school_id ? "cl.name" : "cl.name || ' · ' || sc.name"
        rows = Sql.rows(<<~SQL, binds)
          WITH #{signups_cte(school_id, classroom_id)}
          SELECT s.classroom_id, #{label} AS label, COUNT(*) AS n
          FROM s JOIN classrooms cl ON cl.id = s.classroom_id JOIN schools sc ON sc.id = cl.school_id
          WHERE s.classroom_id IS NOT NULL AND #{predicate(step)}
          GROUP BY s.classroom_id, cl.name, sc.name
        SQL
        total = rows.sum { it["n"] }
        rows.select { it["n"].positive? }.sort_by { [ -it["n"], it["label"] ] }.map do |row|
          { classroom_id: row["classroom_id"], classroom_label: row["label"], count: row["n"], share: D.rate(row["n"], total) }
        end
      end

      private :read_tiles, :read_funnel, :read_funnel_by_class

      private

      def since(first, from) = first && first > from ? first : nil

      # Jour d'agrégation le plus récent et premier jour mesuré de chaque événement (index (name, occurred_on), une lecture chacun).
      def meta_row
        firsts = TILE_EVENTS.map { |key, name| "(SELECT MIN(occurred_on) FROM analytics_events WHERE name = '#{name}') AS #{key}" }
        row = Sql.rows("SELECT (SELECT MAX(day) FROM analytics_daily_counts) AS rolled, #{firsts.join(', ')}", {}).first
        row.symbolize_keys.transform_values { Sql.date(it) }
      end

      def counts_by_window(binds, school_id:, classroom_id:)
        rows = Sql.rows(<<~SQL, binds)
          WITH #{Sql.counts_cte(role: true, school_id:, classroom_id:)}
          SELECT name, day >= :from AS cur, source, SUM(events)::bigint AS n FROM c GROUP BY 1, 2, 3
        SQL
        rows.group_by { [ it["name"], it["cur"] ] }
      end

      def total(counts, name, current) = counts[[ name, current ]]&.sum { it["n"] }

      def acquisition(counts, since)
        sources = (counts[[ "signup_completed", true ]] || []).group_by { it["source"] || "direct" }
                                                              .map { |source, rows| { source:, count: rows.sum { it["n"] } } }
                                                              .sort_by { [ -it[:count], it[:source] ] }.first(TOP_SOURCES)
        { value: total(counts, "signup_completed", true), previous: total(counts, "signup_completed", false), since:, sources: }
      end

      def referral(counts, since)
        { value: window_k(counts, true), previous: window_k(counts, false), since: }
      end

      def window_k(counts, current)
        signups = total(counts, "signup_completed", current)
        return nil unless signups

        D.k(referral_signups: total(counts, "referral_signup", current) || 0, signups:)
      end

      def activation(binds, population, school_id, classroom_id, since)
        rows = Sql.rows(<<~SQL, binds).index_by { it["cur"] }
          WITH #{Sql.signups_with_activation(population, school_id:, classroom_id:)}
          SELECT d >= :from AS cur, COUNT(*) AS total, COUNT(*) FILTER (WHERE activated) AS activated FROM su GROUP BY 1
        SQL
        now = rows[true]
        before = rows[false]
        { value: now && D.rate(now["activated"], now["total"]), previous: before && D.rate(before["activated"], before["total"]), since:,
          activated: now && now["activated"], total: now && now["total"] }
      end

      # Rétention : part de la cohorte d'inscription la plus récente de la fenêtre, close (J7 passé), active exactement à J7.
      def retention(binds, population, school_id, classroom_id, since)
        rows = Sql.rows(population == :students ? retention_from_facts(school_id, classroom_id) : retention_from_events(school_id, classroom_id), binds)
        rows = rows.index_by { it["cur"] }
        now = rows[true]
        before = rows[false]
        { value: now && D.rate(now["active"], now["size"]), previous: before && D.rate(before["active"], before["size"]), since:,
          cohort: now && Sql.date(now["cohort"]), active: now && now["active"], size: now && now["size"] }
      end

      # Élèves : « actif à J7 » est un fait de l'élève.
      def retention_from_facts(school_id, classroom_id)
        <<~SQL
          WITH #{StudentFacts.cte(from: ':pfrom', to: ':retention_to', school_id:, classroom_id:)},
          s AS (SELECT user_id, d, (d >= :from) AS cur, active_day_7 FROM sf), pick AS (SELECT cur, MAX(d) AS d FROM s GROUP BY cur)
          SELECT p.cur, p.d AS cohort, COUNT(*) AS size, COUNT(*) FILTER (WHERE s.active_day_7) AS active
          FROM s JOIN pick p ON p.cur = s.cur AND p.d = s.d GROUP BY p.cur, p.d
        SQL
      end

      # Enseignants : lus dans le journal.
      def retention_from_events(school_id, classroom_id)
        <<~SQL
          WITH s AS (
            SELECT user_id, occurred_on AS d, (occurred_on >= :from) AS cur FROM analytics_events
            WHERE name = 'signup_completed' AND role = :role AND user_id IS NOT NULL
              AND occurred_on BETWEEN :pfrom AND :retention_to#{Sql.scope(school_id:, classroom_id:)}
          ), pick AS (SELECT cur, MAX(d) AS d FROM s GROUP BY cur)
          SELECT p.cur, p.d AS cohort, COUNT(*) AS size,
                 COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM analytics_events a
                                                 WHERE a.user_id = s.user_id AND a.name = 'active_day'
                                                   AND a.occurred_on = s.d + #{D::DAYS_PER_WEEK})) AS active
          FROM s JOIN pick p ON p.cur = s.cur AND p.d = s.d GROUP BY p.cur, p.d
        SQL
      end

      # Revenu : cartes activées moins cartes annulées, au mois (jour) de l'événement ; part des élèves actifs avec une carte.
      def revenue(binds, school_id, classroom_id, since)
        rows = Sql.rows(<<~SQL, binds)
          WITH cards AS (
            SELECT (occurred_on >= :from) AS cur, name, COUNT(DISTINCT user_id) AS users,
                   COALESCE(SUM((properties->>'price_xof')::bigint), 0)::bigint AS xof
            FROM analytics_events
            WHERE name IN ('card_activated', 'card_cancelled') AND occurred_on BETWEEN :pfrom AND :to#{Sql.scope(school_id:, classroom_id:)}
            GROUP BY 1, 2
          )
          SELECT cards.*, (SELECT COUNT(DISTINCT user_id) FROM analytics_events
                            WHERE name = 'active_day' AND role = 'student' AND occurred_on BETWEEN :from AND :to#{Sql.scope(school_id:, classroom_id:)}) AS active
          FROM cards
        SQL
        by_window = rows.group_by { it["cur"] }
        now = by_window[true]
        { value: net(by_window[true]), previous: net(by_window[false]), since:,
          card_share: now && D.card_share(carded: now.find { it["name"] == "card_activated" }&.dig("users") || 0, active: now.first["active"]) }
      end

      def net(rows)
        return nil unless rows

        amount = ->(name) { rows.find { it["name"] == name }&.dig("xof") || 0 }
        D.net_revenue(activated_xof: amount.("card_activated"), cancelled_xof: amount.("card_cancelled"))
      end

      def visits_and_firsts(binds, school_id)
        firsts = FIRST_EVENT.map { |step, name| "(SELECT MIN(occurred_on) FROM analytics_events WHERE name = '#{name}') AS first_#{step}" }
        visits = school_id ? "NULL::bigint" : "(SELECT SUM(events)::bigint FROM c)"
        with = school_id ? "" : "WITH #{Sql.counts_cte}"
        row = Sql.rows("#{with} SELECT #{visits} AS visits, #{firsts.join(', ')}", binds).first
        { visits: row["visits"], firsts: FIRST_EVENT.keys.index_with { Sql.date(row["first_#{it}"]) } }
      end

      # Les élèves inscrits dans la période (CTE `s`, lue dans l'agrégat par élève) avec ce qu'ils ont fait ensuite, n'importe quand.
      def signups_cte(school_id, classroom_id) = StudentFacts.cte(from: ":from", to: ":to", school_id:, classroom_id:, as: "s")

      # Condition d'une marche sur `s`, un fait de l'élève. Un fait n'est compté qu'à partir de l'inscription.
      def predicate(step)
        { signups: "TRUE", first_lesson_read: "s.first_lesson_on IS NOT NULL", first_exercise_completed: "s.first_exercise_on IS NOT NULL",
          card_activated: "s.card_activated_on IS NOT NULL", active_week_2: "s.active_week_2" }.fetch(step)
      end

      # Les élèves inscrits dans la période, puis ce qu'ils ont fait ensuite (n'importe quand) ; nil partout sans inscrit.
      # Une seule requête, un SELECT par marche : chacun est une semi-jointure sur les inscrits.
      def cohort_counts(binds, school_id, classroom_id)
        selects = STEPS.drop(1).map { |step| "SELECT '#{step}' AS step, COUNT(*) AS n FROM s WHERE #{predicate(step)}" }
        counts = Sql.rows("WITH #{signups_cte(school_id, classroom_id)} #{selects.join(' UNION ALL ')}", binds).to_h { [ it["step"].to_sym, it["n"] ] }
        return STEPS.drop(1).index_with { nil } if counts[:signups].zero?

        counts
      end
    end
  end
end
