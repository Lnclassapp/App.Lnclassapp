require "test_helper"

module Queries
  module Analytics
    # Les chiffres des critères Gherkin Activation, Revenu et « Actifs de J8 à J14 » sortent d'événements fabriqués.
    class AarrrQueryTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 4, 30)

      setup { @query = AarrrQuery.new(today: -> { TODAY }, cache: ActiveSupport::Cache::NullStore.new) }

      def tiles(from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31), **filters) = @query.tiles(from:, to:, **filters)

      test "a period without any event gives nil everywhere, never zero" do
        result = tiles

        assert_equal %i[acquisition activation retention referral revenue], result[:tiles].keys
        result[:tiles].each_value { |tile| assert_nil tile[:value] }
        assert_nil result[:rolled_up_at]
        assert_equal(%i[visits signups first_lesson_read first_exercise_completed active_week_2 card_activated], @query.funnel(from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31)).map { it[:step] })
        assert(@query.funnel(from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31)).drop(1).all? { it[:count].nil? })
      end

      test "acquisition counts the signups of the period, compares with the previous period and lists the top sources" do
        log_event("signup_completed", at: Date.new(2026, 3, 5), user_id: 1, dedup_key: "user:1", properties: { source: "whatsapp" })
        log_event("signup_completed", at: Date.new(2026, 3, 6), user_id: 2, dedup_key: "user:2", properties: { source: "whatsapp" })
        log_event("signup_completed", at: Date.new(2026, 3, 7), user_id: 3, dedup_key: "user:3", properties: { source: "school" })
        log_event("signup_completed", at: Date.new(2026, 2, 5), user_id: 4, dedup_key: "user:4")
        log_event("signup_completed", at: Date.new(2026, 3, 8), user_id: 5, role: "teacher", dedup_key: "user:5")

        tile = tiles[:tiles][:acquisition]

        assert_equal 3, tile[:value]
        assert_equal 1, tile[:previous]
        assert_equal [ { source: "whatsapp", count: 2 }, { source: "school", count: 1 } ], tile[:sources]
        assert_equal 1, tiles(population: :teachers)[:tiles][:acquisition][:value]
      end

      test "a measure that starts inside the period says since when" do
        log_signup(1, at: Date.new(2026, 3, 10))
        log_event("referral_signup", at: Date.new(2026, 3, 12), user_id: 1, dedup_key: "referral:1")

        assert_equal Date.new(2026, 3, 10), tiles[:tiles][:acquisition][:since]
        assert_nil tiles(from: Date.new(2026, 3, 10), to: Date.new(2026, 3, 31))[:tiles][:acquisition][:since]
      end

      test "closed days are read from the daily counts and the days after the last rollup from the journal" do
        log_signup(1, at: Date.new(2026, 3, 5))
        log_signup(2, at: Date.new(2026, 3, 6))
        roll_up_through(Date.new(2026, 3, 5))
        log_signup(3, at: Date.new(2026, 3, 7)) # après le dernier rollup

        result = tiles

        assert_equal 3, result[:tiles][:acquisition][:value]
        assert_equal Time.utc(2026, 3, 6), result[:rolled_up_at]
        Orm::AnalyticsDailyCount.where(name: "signup_completed").update_all(events: 0) # preuve : le jour 5 vient bien de l'agrégat
        assert_equal 2, tiles[:tiles][:acquisition][:value]
      end

      # Gherkin Activation : inscrit le 1er à 23 h 50, exercice terminé le 8 à 23 h → activé (sous 7 jours).
      test "a student signed up the 1st at 23:50 who completes an exercise the 8th at 23:00 is activated" do
        log_signup(1, at: Time.utc(2026, 3, 1, 23, 50))
        log_event("exercise_completed", at: Time.utc(2026, 3, 8, 23, 0), user_id: 1, dedup_key: "done:a")
        log_signup(2, at: Time.utc(2026, 3, 1, 23, 50))
        log_event("exercise_completed", at: Time.utc(2026, 3, 9, 0, 30), user_id: 2, dedup_key: "done:b")
        log_signup(3, at: Time.utc(2026, 3, 2, 9, 0))

        tile = tiles[:tiles][:activation]

        assert_equal 33.3, tile[:value]
        assert_equal 1, tile[:activated]
        assert_equal 3, tile[:total]
      end

      # Gherkin Activation : enseignant, première assignation, 5 élèves distincts sous 14 jours.
      test "a teacher is activated with 5 distinct students on the first assignment and not with 4" do
        log_signup(10, at: Date.new(2026, 3, 1), role: "teacher")
        log_event("assignment_created", at: Date.new(2026, 3, 2), user_id: 10, role: "teacher", classroom_id: 7, dedup_key: "assign:b1:7")
        5.times { |i| log_event("exercise_completed", at: Date.new(2026, 3, 5), user_id: 100 + i, classroom_id: 7, properties: { assigned: true }, dedup_key: "done:t#{i}") }
        log_signup(11, at: Date.new(2026, 3, 1), role: "teacher")
        log_event("assignment_created", at: Date.new(2026, 3, 2), user_id: 11, role: "teacher", classroom_id: 8, dedup_key: "assign:b2:8")
        4.times { |i| log_event("exercise_completed", at: Date.new(2026, 3, 5), user_id: 200 + i, classroom_id: 8, properties: { assigned: true }, dedup_key: "done:u#{i}") }
        # 2e assignation suivie par 5 élèves, 1re par 2 : pas activé
        log_signup(12, at: Date.new(2026, 3, 1), role: "teacher")
        log_event("assignment_created", at: Date.new(2026, 3, 2), user_id: 12, role: "teacher", classroom_id: 9, dedup_key: "assign:b3:9")
        2.times { |i| log_event("exercise_completed", at: Date.new(2026, 3, 5), user_id: 300 + i, classroom_id: 9, properties: { assigned: true }, dedup_key: "done:v#{i}") }
        log_event("assignment_created", at: Date.new(2026, 3, 20), user_id: 12, role: "teacher", classroom_id: 6, dedup_key: "assign:b4:6")
        5.times { |i| log_event("exercise_completed", at: Date.new(2026, 3, 22), user_id: 400 + i, classroom_id: 6, properties: { assigned: true }, dedup_key: "done:w#{i}") }

        tile = tiles(population: :teachers)[:tiles][:activation]

        assert_equal 1, tile[:activated]
        assert_equal 3, tile[:total]
      end

      test "retention is the share of the most recent complete cohort active exactly on day 7" do
        10.times { |i| log_signup(i + 1, at: Date.new(2026, 3, 10)) }
        [ 1, 2, 3 ].each { |id| log_active_day(id, on: Date.new(2026, 3, 17)) }
        log_active_day(4, on: Date.new(2026, 3, 18)) # J8 : ne compte pas à J7

        tile = tiles[:tiles][:retention]

        assert_equal 30.0, tile[:value]
        assert_equal 3, tile[:active]
        assert_equal 10, tile[:size]
        assert_equal Date.new(2026, 3, 10), tile[:cohort]
      end

      test "a cohort younger than 7 days is not complete: retention stays nil" do
        10.times { |i| log_signup(i + 1, at: TODAY - 3) }

        assert_nil tiles(from: TODAY - 10, to: TODAY)[:tiles][:retention][:value]
      end

      test "referral is the k factor: referral signups per signup, nil without signup" do
        4.times { |i| log_signup(i + 1, at: Date.new(2026, 3, 5)) }
        log_event("referral_signup", at: Date.new(2026, 3, 6), user_id: 1, dedup_key: "referral:1")

        assert_in_delta 0.25, tiles[:tiles][:referral][:value]
        assert_nil tiles(from: Date.new(2025, 1, 1), to: Date.new(2025, 1, 31))[:tiles][:referral][:value]
      end

      # Gherkin Revenu : deux cartes de 10 000 XOF activées en mars, une annulée en avril.
      test "revenue is counted in the month of activation: March 20 000, April minus 10 000" do
        log_event("card_activated", at: Date.new(2026, 3, 3), user_id: 1, dedup_key: "card:a:on", properties: { price_xof: 10_000 })
        log_event("card_activated", at: Date.new(2026, 3, 9), user_id: 2, dedup_key: "card:b:on", properties: { price_xof: 10_000 })
        log_event("card_cancelled", at: Date.new(2026, 4, 2), user_id: 1, dedup_key: "card:a:off", properties: { price_xof: 10_000 })
        log_active_day(1, on: Date.new(2026, 3, 4))
        log_active_day(2, on: Date.new(2026, 3, 5))
        log_active_day(3, on: Date.new(2026, 3, 6))
        log_active_day(4, on: Date.new(2026, 3, 7))

        march = tiles[:tiles][:revenue]
        april = tiles(from: Date.new(2026, 4, 1), to: Date.new(2026, 4, 30))[:tiles][:revenue]

        assert_equal 20_000, march[:value]
        assert_equal 50.0, march[:card_share]
        assert_equal(-10_000, april[:value])
        assert_equal 20_000, april[:previous]
      end

      # Gherkin : inscrit le 1er, actif le 5 seulement → non ; actif le 9 → oui.
      test "the funnel counts the cohort of signups step by step, active week 2 meaning an active day from D8 to D14" do
        1.upto(4) { |id| log_signup(id, at: Date.new(2026, 3, 1)) }
        log_event("visit_landed", at: Date.new(2026, 3, 1), role: nil, dedup_key: nil)
        log_event("visit_landed", at: Date.new(2026, 3, 1), role: nil, dedup_key: nil)
        [ 1, 2, 3 ].each { |id| log_event("lesson_read", at: Date.new(2026, 3, 1), user_id: id, dedup_key: "read:#{id}:1") }
        [ 1, 2 ].each { |id| log_event("exercise_completed", at: Date.new(2026, 3, 2), user_id: id, dedup_key: "done:#{id}") }
        log_active_day(1, on: Date.new(2026, 3, 5)) # J4 seulement
        log_active_day(2, on: Date.new(2026, 3, 9)) # J8
        log_active_day(3, on: Date.new(2026, 3, 15)) # J14
        log_active_day(4, on: Date.new(2026, 3, 16)) # J15 : hors marche
        log_event("card_activated", at: Date.new(2026, 3, 20), user_id: 2, dedup_key: "card:x:on", properties: { price_xof: 10_000 })

        funnel = @query.funnel(from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31)).to_h { [ it[:step], it[:count] ] }

        assert_equal({ visits: 2, signups: 4, first_lesson_read: 3, first_exercise_completed: 2, active_week_2: 2, card_activated: 1 }, funnel)
      end

      test "an establishment filter makes the anonymous visits unmeasured" do
        log_event("visit_landed", at: Date.new(2026, 3, 1), role: nil)
        log_signup(1, at: Date.new(2026, 3, 1), school_id: 5)

        funnel = @query.funnel(from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31), school_id: 5).to_h { [ it[:step], it[:count] ] }

        assert_nil funnel[:visits]
        assert_equal 1, funnel[:signups]
      end

      test "a funnel step is split by class with each class' share of the step" do
        drena = create_drena
        school = create_school(drena:, name: "Collège du Plateau")
        one = create_classroom(school:, name: "6e A")
        two = create_classroom(school:, name: "6e B")
        log_signup(1, at: Date.new(2026, 3, 1), school_id: school.id, classroom_id: one.id)
        log_signup(2, at: Date.new(2026, 3, 1), school_id: school.id, classroom_id: one.id)
        log_signup(3, at: Date.new(2026, 3, 1), school_id: school.id, classroom_id: two.id)
        log_event("lesson_read", at: Date.new(2026, 3, 2), user_id: 1, dedup_key: "read:1:1")
        log_event("lesson_read", at: Date.new(2026, 3, 2), user_id: 3, dedup_key: "read:3:1")

        rows = @query.funnel_by_class(step: :first_lesson_read, from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31))

        assert_equal [ one.id, two.id ], rows.map { it[:classroom_id] }
        assert_equal [ 1, 1 ], rows.map { it[:count] }
        assert_equal [ 50.0, 50.0 ], rows.map { it[:share] }
        assert_includes rows.first[:classroom_label], "6e A"
        assert_empty @query.funnel_by_class(step: :visits, from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31))
        assert_raises(ArgumentError) { @query.funnel_by_class(step: :nope, from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31)) }
      end

      test "a funnel step of one school is split by class, labelled by the class name alone" do
        school = create_school(name: "Collège du Plateau")
        other = create_school(name: "Lycée de Cocody")
        one = create_classroom(school:, name: "6e A")
        log_signup(1, at: Date.new(2026, 3, 1), school_id: school.id, classroom_id: one.id)
        log_signup(2, at: Date.new(2026, 3, 1), school_id: other.id, classroom_id: create_classroom(school: other, name: "5e A").id)

        rows = @query.funnel_by_class(step: :signups, from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31), school_id: school.id)

        assert_equal [ [ one.id, "6e A", 1 ] ], rows.map { it.values_at(:classroom_id, :classroom_label, :count) }
      end

      test "a second read of the same filters comes from the cache, without any SQL" do
        log_signup(1, at: Date.new(2026, 3, 5))
        cached = AarrrQuery.new(today: -> { TODAY }, cache: ActiveSupport::Cache::MemoryStore.new)
        range = { from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31) }
        tiles = cached.tiles(**range)
        funnel = cached.funnel(**range)

        assert_queries_count(0) do
          assert_equal tiles, cached.tiles(**range)
          assert_equal funnel, cached.funnel(**range)
        end
      end

      test "the whole screen reads in at most 15 SQL queries" do
        20.times { |i| log_signup(i + 1, at: Date.new(2026, 3, 1 + (i % 10))) }
        log_event("visit_landed", at: Date.new(2026, 3, 1), role: nil)
        roll_up_through(Date.new(2026, 3, 8))
        repository = Repositories::Analytics::AarrrReadRepository.new(aarrr: @query, cohorts: CohortQuery.new(today: -> { TODAY }, cache: ActiveSupport::Cache::NullStore.new),
                                                                      schools: SchoolTableQuery.new(cache: ActiveSupport::Cache::NullStore.new))
        range = { from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31) }

        count = 0
        counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" || payload[:cached] || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/i) }
        ActiveSupport::Notifications.subscribed(counter, "sql.active_record") do
          repository.tiles(**range)
          repository.funnel(**range)
          repository.cohorts(grain: :week, **range)
          repository.schools(**range)
        end

        assert_operator count, :<=, 15
        assert_operator count, :>, 0
      end
    end
  end
end
