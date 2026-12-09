# 🔌 INFRA · Queries::Analytics::BackfillEvents
# Rôle : reprend l'historique des tables métier dans analytics_events (backfilled), mêmes dedup_key que les use cases ; rejouable
# ADR  : XXXX (journal d'événements) §4.4 ; chantier dashboard-aarrr, Lot H
module Queries
  module Analytics
    # Lit les tables métier par lots (curseur sur l'id, `batch_size` lignes), construit les événements par l'entité (mêmes noms, mêmes
    # propriétés, mêmes clés que les lots A–E) et les écrit par `record_many` (ON CONFLICT DO NOTHING) : un fait déjà journalisé en
    # direct, ou par une reprise précédente, n'est jamais doublé. Le jour est celui d'Abidjan (UTC+0), posé par l'entité.
    #
    # Non repris faute de source : signup_started, app_opened (seule la dernière ouverture est stockée), pwa_installed, push_opened,
    # invite_opened. Les faits sans clé (login_succeeded, share_clicked, visit_landed) ne sont repris qu'avant le premier événement
    # direct du même nom, et une seule fois (même utilisateur, même instant).
    class BackfillEvents
      BATCH_SIZE = 5_000

      # Fragments de contexte : classe et établissement de l'élève (classe principale), établissement de l'enseignant.
      CONTEXT = <<~SQL.freeze
        LEFT JOIN LATERAL (
          SELECT cs.classroom_id, c.school_id FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id
          WHERE cs.student_id = %<user>s ORDER BY cs.primary DESC, cs.joined_at, cs.id LIMIT 1
        ) sctx ON true
        LEFT JOIN LATERAL (
          SELECT ss.school_id FROM school_staffs ss WHERE ss.user_id = %<user>s ORDER BY (ss.archived_at IS NULL) DESC, ss.id LIMIT 1
        ) tctx ON true
      SQL
      SCHOOL = "COALESCE(sctx.school_id, tctx.school_id)".freeze

      Source = Data.define(:key, :event_name, :sql, :keyless, :build) do
        def initialize(key:, event_name: nil, sql:, build:, keyless: false) = super
      end

      def initialize(batch_size: BATCH_SIZE, event_log: Repositories::Analytics::EventLogRepository.new)
        @batch_size = batch_size
        @event_log = event_log
      end

      def source_keys = sources.map(&:key)

      # only : clés de sources (défaut toutes) ; after : { clé => dernier id traité } pour reprendre ; rollup : agrège les jours repris.
      # → { written:, rows:, days:, last_ids: { clé => dernier id } }
      def call(only: nil, after: {}, rollup: false, on_batch: nil)
        selected = sources.select { only.nil? || only.map(&:to_s).include?(it.key) }
        days = Set.new
        written = rows = 0
        last_ids = {}
        selected.each do |source|
          cursor = after.fetch(source.key, 0).to_i
          cutoff = source.keyless ? first_live_at(source.event_name) : nil
          loop do
            batch = fetch(source, cursor, cutoff)
            break if batch.empty?

            events = batch.flat_map { source.build.call(it) }
            written += @event_log.record_many(events:)
            rows += batch.size
            events.each { days << it.occurred_on }
            cursor = batch.last.fetch("id")
            last_ids[source.key] = cursor
            on_batch&.call(source.key, cursor, written)
            break if batch.size < @batch_size
          end
        end
        roll_up(days) if rollup
        { written:, rows:, days: days.sort, last_ids: }
      end

      # Le job nocturne, rejoué pour chaque jour repris (DELETE puis INSERT du jour : sans risque de doublon).
      def roll_up(days) = days.sort.each { ::Analytics::RollupDailyCountsJob.perform_now(it) }

      private

      def first_live_at(name) = Orm::AnalyticsEvent.where(name:, backfilled: false).minimum(:occurred_at)

      def fetch(source, cursor, cutoff)
        sql = Orm::AnalyticsEvent.sanitize_sql_array([ source.sql, { after: cursor, limit: @batch_size, cutoff: cutoff } ])
        Orm::AnalyticsEvent.connection.select_all(sql, "BackfillEvents").to_a
      end

      def event(name, row, at: row["at"], dedup_key: nil, properties: {}, **context)
        Entities::Analytics::Event.new(
          name:, occurred_at: at, user_id: row["user_id"], role: row["role"], school_id: row["school_id"], classroom_id: row["classroom_id"],
          dedup_key:, properties: properties.compact, backfilled: true, **context
        )
      end

      def active_day(row, at: row["at"], classroom: true)
        Entities::Analytics::Event.active_day(user_id: row["user_id"], role: row["role"], school_id: row["school_id"], at:,
                                              classroom_id: (row["classroom_id"] if classroom)).then do |live|
          # Même événement que le direct, marqué repris.
          event("active_day", row, at:, dedup_key: live.dedup_key, classroom_id: live.classroom_id)
        end
      end

      def sources = @sources ||= build_sources

      # Un compte supprimé sur demande ne revient jamais dans le journal par la reprise (ADR événements d'usage v2 §5).
      def not_anonymized(column) = "NOT EXISTS (SELECT 1 FROM users x WHERE x.id = #{column} AND x.anonymized_at IS NOT NULL)"

      def student_context = format(CONTEXT, user: "u.id")

      # Cinq colonnes communes à toutes les requêtes : id (curseur), at, user_id, role, school_id, classroom_id.
      def build_sources # rubocop:disable Metrics/MethodLength
        [
          Source.new(key: "users", build: ->(r) { [ signup(r) ] }, sql: <<~SQL),
            SELECT u.id, u.created_at AS at, u.id AS user_id, u.role, #{SCHOOL} AS school_id, sctx.classroom_id,
                   COALESCE(u.origin_source, 'direct') AS source, u.origin_campaign AS campaign, u.origin_visitor_id AS visitor_id,
                   sa.source AS flow
            FROM users u #{student_context}
            LEFT JOIN LATERAL (SELECT source FROM signup_attributions WHERE student_id = u.id ORDER BY id LIMIT 1) sa ON true
            WHERE u.role IN ('student', 'teacher') AND u.anonymized_at IS NULL AND u.id > :after ORDER BY u.id LIMIT :limit
          SQL
          Source.new(key: "classroom_students", build: ->(r) { [ join(r) ] }, sql: <<~SQL),
            SELECT cs.id, cs.joined_at AS at, cs.student_id AS user_id, 'student' AS role, c.school_id, cs.classroom_id, cs.joined_via
            FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id
            WHERE cs.id > :after AND NOT EXISTS (SELECT 1 FROM users x WHERE x.id = cs.student_id AND x.anonymized_at IS NOT NULL)
            ORDER BY cs.id LIMIT :limit
          SQL
          Source.new(key: "login_attempts", event_name: "login_succeeded", keyless: true, build: ->(r) { [ login(r) ] }, sql: <<~SQL),
            SELECT la.id, la.created_at AS at, la.user_id, u.role, #{SCHOOL} AS school_id, sctx.classroom_id
            FROM login_attempts la JOIN users u ON u.id = la.user_id #{format(CONTEXT, user: 'u.id')}
            WHERE la.succeeded AND la.kind = 'pin' AND la.id > :after
              AND (CAST(:cutoff AS timestamptz) IS NULL OR la.created_at < CAST(:cutoff AS timestamptz))
              AND NOT EXISTS (SELECT 1 FROM analytics_events e WHERE e.name = 'login_succeeded' AND e.backfilled
                              AND e.occurred_on = (la.created_at AT TIME ZONE 'UTC')::date AND e.user_id = la.user_id AND e.occurred_at = la.created_at)
            ORDER BY la.id LIMIT :limit
          SQL
          Source.new(key: "essential_reads", build: ->(r) { [ lesson_read(r), active_day(r, classroom: false) ] }, sql: <<~SQL),
            SELECT er.id, er.first_read_at AS at, er.student_id AS user_id, 'student' AS role, c.school_id, NULL AS classroom_id,
                   er.essential_id, e.course_id
            FROM essential_reads er JOIN essentials e ON e.id = er.essential_id
            LEFT JOIN LATERAL (SELECT cl.school_id FROM classroom_students cs JOIN classrooms cl ON cl.id = cs.classroom_id
                               WHERE cs.student_id = er.student_id ORDER BY cs.primary DESC, cs.joined_at, cs.id LIMIT 1) c ON true
            WHERE er.id > :after ORDER BY er.id LIMIT :limit
          SQL
          Source.new(key: "session_starts", build: ->(r) { [ exercise_started(r) ] }, sql: <<~SQL),
            SELECT s.id, s.started_at AS at, s.student_id AS user_id, 'student' AS role, sctx.school_id, sctx.classroom_id,
                   s.public_id, s.exercise_id, s.kind, (s.classroom_assignment_id IS NOT NULL) AS assigned
            FROM exercise_sessions s #{format(CONTEXT, user: 's.student_id')}
            WHERE s.id > :after ORDER BY s.id LIMIT :limit
          SQL
          Source.new(key: "session_completions", build: ->(r) { [ exercise_completed(r), active_day(r) ] }, sql: <<~SQL),
            SELECT s.id, s.completed_at AS at, s.student_id AS user_id, 'student' AS role, sctx.school_id, sctx.classroom_id,
                   s.public_id, s.exercise_id, s.score_percent, (s.classroom_assignment_id IS NOT NULL) AS assigned,
                   GREATEST(EXTRACT(EPOCH FROM (s.completed_at - s.started_at))::int, 0) AS duration_s
            FROM exercise_sessions s #{format(CONTEXT, user: 's.student_id')}
            WHERE s.status = 'completed' AND s.completed_at IS NOT NULL AND s.id > :after ORDER BY s.id LIMIT :limit
          SQL
          Source.new(key: "classrooms", build: ->(r) { [ class_created(r) ] }, sql: <<~SQL),
            SELECT c.id, c.created_at AS at, NULL::bigint AS user_id, NULL AS role, c.school_id, c.id AS classroom_id, l.slug AS level
            FROM classrooms c JOIN levels l ON l.id = c.level_id WHERE c.id > :after ORDER BY c.id LIMIT :limit
          SQL
          # Un envoi = un fait par classe : le groupe se lit d'un bloc (curseur sur son plus petit id).
          Source.new(key: "assignments", build: ->(r) { assignment(r) }, sql: <<~SQL),
            SELECT MIN(a.id) AS id, MIN(a.assigned_at) AS at, MIN(a.assigned_by_id) AS user_id, MIN(u.role) AS role,
                   MIN(c.school_id) AS school_id, a.classroom_id, MIN(COALESCE(a.batch_public_id, a.public_id)) AS batch, COUNT(*) AS exercises
            FROM classroom_assignments a JOIN classrooms c ON c.id = a.classroom_id JOIN users u ON u.id = a.assigned_by_id
            WHERE #{not_anonymized('a.assigned_by_id')}
            GROUP BY COALESCE(a.batch_public_id, a.public_id), a.classroom_id
            HAVING MIN(a.id) > :after ORDER BY MIN(a.id) LIMIT :limit
          SQL
          Source.new(key: "referrals", build: ->(r) { [ referral(r, r["source"], r["inviter_role"]) ] }, sql: <<~SQL),
            SELECT r.id, r.created_at AS at, r.referee_id AS user_id, u.role, r.school_id, NULL AS classroom_id, r.source, ru.role AS inviter_role
            FROM referrals r JOIN users u ON u.id = r.referee_id JOIN users ru ON ru.id = r.referrer_id
            WHERE r.id > :after AND #{not_anonymized('r.referee_id')} ORDER BY r.id LIMIT :limit
          SQL
          Source.new(key: "student_invites", build: ->(r) { [ referral(r, "student_invite", "student") ] }, sql: <<~SQL),
            SELECT sa.id, sa.created_at AS at, sa.student_id AS user_id, 'student' AS role, c.school_id, sa.classroom_id
            FROM signup_attributions sa JOIN classrooms c ON c.id = sa.classroom_id
            WHERE sa.inviter_id IS NOT NULL AND sa.id > :after
              AND #{not_anonymized('sa.student_id')} AND #{not_anonymized('sa.inviter_id')} ORDER BY sa.id LIMIT :limit
          SQL
          Source.new(key: "referral_shares", event_name: "share_clicked", keyless: true, build: ->(r) { [ share(r) ] }, sql: <<~SQL),
            SELECT rs.id, rs.created_at AS at, rs.user_id, 'teacher' AS role, tctx.school_id, NULL AS classroom_id, rs.channel
            FROM referral_shares rs
            LEFT JOIN LATERAL (SELECT ss.school_id FROM school_staffs ss WHERE ss.user_id = rs.user_id
                               ORDER BY (ss.archived_at IS NULL) DESC, ss.id LIMIT 1) tctx ON true
            WHERE rs.id > :after AND #{not_anonymized('rs.user_id')}
              AND (CAST(:cutoff AS timestamptz) IS NULL OR rs.created_at < CAST(:cutoff AS timestamptz))
              AND NOT EXISTS (SELECT 1 FROM analytics_events e WHERE e.name = 'share_clicked' AND e.backfilled
                              AND e.occurred_on = (rs.created_at AT TIME ZONE 'UTC')::date AND e.user_id = rs.user_id AND e.occurred_at = rs.created_at)
            ORDER BY rs.id LIMIT :limit
          SQL
          Source.new(key: "cards", build: ->(r) { cards(r) }, sql: <<~SQL),
            SELECT k.id, k.activated_at, k.cancelled_at, k.student_id, k.cancelled_by_id, k.school_id, k.public_id, k.price_xof
            FROM billing_activation_cards k
            WHERE (k.activated_at IS NOT NULL OR k.cancelled_at IS NOT NULL) AND k.id > :after AND #{not_anonymized('k.student_id')}
            ORDER BY k.id LIMIT :limit
          SQL
          Source.new(key: "remittances", build: ->(r) { [ remittance(r) ] }, sql: <<~SQL),
            SELECT b.id, b.created_at AS at, b.recorded_by_id AS user_id, 'team' AS role, NULL AS school_id, NULL AS classroom_id, b.amount_xof
            FROM billing_remittances b WHERE b.id > :after ORDER BY b.id LIMIT :limit
          SQL
          Source.new(key: "push_deliveries", build: ->(r) { [ push_sent(r) ] }, sql: <<~SQL),
            SELECT d.id, d.sent_at AS at, d.user_id, 'student' AS role, NULL AS school_id, NULL AS classroom_id, d.motive
            FROM push_deliveries d WHERE d.status = 'delivered' AND d.id > :after ORDER BY d.id LIMIT :limit
          SQL
          Source.new(key: "growth_visits", event_name: "visit_landed", keyless: true, build: ->(r) { [ visit(r) ] }, sql: <<~SQL)
            SELECT v.id, v.created_at AS at, v.student_id AS user_id, CASE WHEN v.student_id IS NULL THEN NULL ELSE 'student' END AS role,
                   NULL AS school_id, NULL AS classroom_id, v.source, v.campaign
            FROM growth_visits v
            WHERE v.id > :after AND (v.student_id IS NULL OR #{not_anonymized('v.student_id')})
              AND (CAST(:cutoff AS timestamptz) IS NULL OR v.created_at < CAST(:cutoff AS timestamptz))
              AND NOT EXISTS (SELECT 1 FROM analytics_events e WHERE e.name = 'visit_landed' AND e.backfilled
                              AND e.occurred_on = (v.created_at AT TIME ZONE 'UTC')::date AND e.user_id IS NOT DISTINCT FROM v.student_id
                              AND e.occurred_at = v.created_at AND e.properties->>'source' = v.source)
            ORDER BY v.id LIMIT :limit
          SQL
        ]
      end

      def signup(r)
        event("signup_completed", r, dedup_key: "user:#{r['user_id']}", visitor_id: r["visitor_id"],
                                     properties: { source: r["source"], campaign: r["campaign"], flow: r["flow"] })
      end

      def join(r) = event("classroom_joined", r, dedup_key: "join:#{r['user_id']}:#{r['classroom_id']}", properties: { source: r["joined_via"] })

      def login(r) = event("login_succeeded", r, properties: { kind: "pin" })

      def lesson_read(r)
        event("lesson_read", r, dedup_key: "read:#{r['user_id']}:#{r['essential_id']}", properties: { course_id: r["course_id"] })
      end

      def exercise_started(r)
        event("exercise_started", r, dedup_key: "start:#{r['public_id']}",
                                     properties: { exercise_id: r["exercise_id"], assigned: r["assigned"], kind: r["kind"] })
      end

      def exercise_completed(r)
        event("exercise_completed", r, dedup_key: "done:#{r['public_id']}",
                                       properties: { exercise_id: r["exercise_id"], score: r["score_percent"].to_f, duration_s: r["duration_s"],
                                                     assigned: r["assigned"] })
      end

      def class_created(r) = event("class_created", r, dedup_key: "class:#{r['id']}", properties: { level: r["level"] })

      def assignment(r)
        created = event("assignment_created", r, dedup_key: "assign:#{r['batch']}:#{r['classroom_id']}", properties: { exercises: r["exercises"] })
        r["role"] == "teacher" ? [ created, active_day(r, classroom: false) ] : [ created ]
      end

      def referral(r, source, inviter_role)
        event("referral_signup", r, dedup_key: "referral:#{r['user_id']}", properties: { source:, inviter_role: })
      end

      def share(r) = event("share_clicked", r, properties: { channel: r["channel"] })

      def cards(r)
        on = event("card_activated", r.merge("user_id" => r["student_id"], "role" => "student"), at: r["activated_at"],
                                                                                                   dedup_key: "card:#{r['public_id']}:on", properties: { price_xof: r["price_xof"] }) if r["activated_at"]
        off = event("card_cancelled", r.merge("user_id" => r["cancelled_by_id"], "role" => "team"), at: r["cancelled_at"],
                                                                                                     dedup_key: "card:#{r['public_id']}:off", properties: { price_xof: r["price_xof"] }) if r["cancelled_at"] && r["activated_at"]
        [ on, off ].compact
      end

      def remittance(r) = event("remittance_recorded", r, dedup_key: "remit:#{r['id']}", properties: { amount_xof: r["amount_xof"] })

      def push_sent(r) = event("push_sent", r, dedup_key: "push:#{r['id']}", properties: { motive: r["motive"] })

      def visit(r) = event("visit_landed", r, properties: { source: r["source"], campaign: r["campaign"] })
    end
  end
end
