require "test_helper"

module Queries
  module Analytics
    # Les chiffres du critère « Actifs de J8 à J14 » et de l'entonnoir des élèves sortent d'événements fabriqués.
    class AarrrQueryTest < ActiveSupport::TestCase
      FROM = Date.new(2026, 3, 1)
      TO = Date.new(2026, 3, 31)

      setup { @query = AarrrQuery.new(cache: ActiveSupport::Cache::NullStore.new) }

      test "a period without any event gives the six steps in order, nil everywhere but the visits, never zero" do
        funnel = @query.funnel(from: FROM, to: TO)

        assert_equal(%i[visits signups first_lesson_read first_exercise_completed active_week_2 card_activated], funnel.map { it[:step] })
        assert(funnel.drop(1).all? { it[:count].nil? })
      end

      # Gherkin : inscrit le 1er, actif le 5 seulement → non ; actif le 9 → oui.
      test "the funnel counts the cohort of signups step by step, active week 2 meaning an active day from D8 to D14" do
        1.upto(4) { |id| log_signup(id, at: FROM) }
        log_event("visit_landed", at: FROM, role: nil, dedup_key: nil)
        log_event("visit_landed", at: FROM, role: nil, dedup_key: nil)
        [ 1, 2, 3 ].each { |id| log_event("lesson_read", at: FROM, user_id: id, dedup_key: "read:#{id}:1") }
        [ 1, 2 ].each { |id| log_event("exercise_completed", at: Date.new(2026, 3, 2), user_id: id, dedup_key: "done:#{id}") }
        log_active_day(1, on: Date.new(2026, 3, 5)) # J4 seulement
        log_active_day(2, on: Date.new(2026, 3, 9)) # J8
        log_active_day(3, on: Date.new(2026, 3, 15)) # J14
        log_active_day(4, on: Date.new(2026, 3, 16)) # J15 : hors marche
        log_event("card_activated", at: Date.new(2026, 3, 20), user_id: 2, dedup_key: "card:x:on", properties: { price_xof: 10_000 })

        funnel = @query.funnel(from: FROM, to: TO).to_h { [ it[:step], it[:count] ] }

        assert_equal({ visits: 2, signups: 4, first_lesson_read: 3, first_exercise_completed: 2, active_week_2: 2, card_activated: 1 }, funnel)
      end

      test "an establishment filter makes the anonymous visits unmeasured" do
        log_event("visit_landed", at: FROM, role: nil)
        log_signup(1, at: FROM, school_id: 5)

        funnel = @query.funnel(from: FROM, to: TO, school_id: 5).to_h { [ it[:step], it[:count] ] }

        assert_nil funnel[:visits]
        assert_equal 1, funnel[:signups]
      end

      test "a measure that starts inside the period says since when" do
        log_signup(1, at: Date.new(2026, 3, 10))
        log_event("visit_landed", at: Date.new(2026, 3, 12), role: nil)

        funnel = @query.funnel(from: FROM, to: TO).to_h { [ it[:step], it[:since] ] }

        assert_equal [ Date.new(2026, 3, 12), Date.new(2026, 3, 10) ], funnel.values_at(:visits, :signups)
        assert_nil funnel[:card_activated]
      end

      test "a second read of the same filters comes from the cache, without any SQL" do
        log_signup(1, at: Date.new(2026, 3, 5))
        cached = AarrrQuery.new(cache: ActiveSupport::Cache::MemoryStore.new)
        funnel = cached.funnel(from: FROM, to: TO)

        assert_queries_count(0) { assert_equal funnel, cached.funnel(from: FROM, to: TO) }
      end

      test "the funnel reads in at most 3 SQL queries, the school filter included" do
        20.times { |i| log_signup(i + 1, at: Date.new(2026, 3, 1 + (i % 10))) }
        log_event("visit_landed", at: Date.new(2026, 3, 1), role: nil)
        roll_up_through(Date.new(2026, 3, 8))

        [ {}, { school_id: 5 } ].each do |filter|
          count = 0
          counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" || payload[:cached] || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/i) }
          ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { @query.funnel(from: FROM, to: TO, **filter) }

          assert_operator count, :<=, 3
          assert_operator count, :>, 0
        end
      end
    end
  end
end
