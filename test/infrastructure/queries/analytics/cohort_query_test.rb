require "test_helper"

module Queries
  module Analytics
    # Rétention par cohorte d'inscription, mesurée en active_day ; une cellule pas encore atteinte est vide (nil), jamais 0 %.
    class CohortQueryTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 3, 30)
      FIRST = Date.new(2026, 3, 1)

      setup { @query = CohortQuery.new(today: -> { TODAY }, cache: ActiveSupport::Cache::NullStore.new) }

      def cohorts(grain:, step: nil, from: FIRST, to: FIRST, **filters) = @query.cohorts(grain:, from:, to:, step:, **filters)

      # Gherkin Rétention : 10 inscrits le même jour, 3 actifs à J7 → 30 % et « 3 sur 10 ».
      test "the J7 cell of a cohort of 10 with 3 active on day 7 is 30 percent, 3 of 10" do
        10.times { |i| log_signup(i + 1, at: FIRST) }
        [ 1, 2, 3 ].each { |id| log_active_day(id, on: FIRST + 7) }
        log_active_day(4, on: FIRST + 8)

        row = cohorts(grain: :nth, step: 7).first

        assert_equal FIRST, row[:cohort]
        assert_equal 10, row[:size]
        assert_equal [ { step: 7, active: 3, rate: 30.0 } ], row[:cells]
      end

      test "a cohort of less than 7 days has an empty J7 cell, not 0 percent" do
        3.times { |i| log_signup(i + 1, at: TODAY - 3) }

        row = cohorts(grain: :nth, step: 7, from: TODAY - 3, to: TODAY - 3).first

        assert_equal 3, row[:size]
        assert_equal [ nil ], row[:cells]
      end

      test "the daily grain gives 30 cells from J1, empty beyond the age of the cohort" do
        4.times { |i| log_signup(i + 1, at: TODAY - 10) }
        log_active_day(1, on: TODAY - 9)
        log_active_day(1, on: TODAY - 7)
        log_active_day(2, on: TODAY - 7)

        cells = cohorts(grain: :day, from: TODAY - 10, to: TODAY - 10).first[:cells]

        assert_equal 30, cells.size
        assert_equal({ step: 1, active: 1, rate: 25.0 }, cells[0])
        assert_equal({ step: 2, active: 0, rate: 0.0 }, cells[1])
        assert_equal({ step: 3, active: 2, rate: 50.0 }, cells[2])
        assert_equal({ step: 9, active: 0, rate: 0.0 }, cells[8])
        assert_nil cells[10] # J11 tombe le jour même : pas encore clos
        assert cells.drop(10).all?(&:nil?)
      end

      test "the weekly grain counts a student once per week when active at least one day of it" do
        # lundi 2 mars 2026 : cohorte de la semaine du 2 au 8
        2.times { |i| log_signup(i + 1, at: Date.new(2026, 3, 2)) }
        log_signup(3, at: Date.new(2026, 3, 4))
        log_active_day(1, on: Date.new(2026, 3, 3)) # S1 (J1)
        log_active_day(1, on: Date.new(2026, 3, 5)) # S1 encore : une fois
        log_active_day(2, on: Date.new(2026, 3, 10)) # J8 : S2
        log_active_day(3, on: Date.new(2026, 3, 12)) # J8 : S2

        row = cohorts(grain: :week, from: Date.new(2026, 3, 2), to: Date.new(2026, 3, 8)).first

        assert_equal Date.new(2026, 3, 2), row[:cohort]
        assert_equal 3, row[:size]
        assert_equal 12, row[:cells].size
        assert_equal({ step: 1, active: 1, rate: 33.3 }, row[:cells][0])
        assert_equal({ step: 2, active: 2, rate: 66.7 }, row[:cells][1])
        assert_equal({ step: 3, active: 0, rate: 0.0 }, row[:cells][2])
        assert_nil row[:cells][4] # la semaine S5 n'est pas close
      end

      test "cohorts come most recent first and a period without signup has none" do
        log_signup(1, at: Date.new(2026, 3, 1))
        log_signup(2, at: Date.new(2026, 3, 3))

        rows = cohorts(grain: :nth, step: 1, from: FIRST, to: Date.new(2026, 3, 31))

        assert_equal [ Date.new(2026, 3, 3), FIRST ], rows.map { it[:cohort] }
        assert_empty cohorts(grain: :nth, step: 1, from: Date.new(2025, 1, 1), to: Date.new(2025, 1, 31))
      end

      test "the teacher population reads teacher signups only" do
        log_signup(1, at: FIRST, role: "teacher")
        log_signup(2, at: FIRST)
        log_active_day(1, on: FIRST + 1, role: "teacher")

        row = cohorts(grain: :nth, step: 1, population: :teachers).first

        assert_equal 1, row[:size]
        assert_equal 100.0, row[:cells].first[:rate]
      end

      test "teacher cohorts by day and by week count the active teachers, a teacher once per week" do
        log_signup(1, at: FIRST, role: "teacher")
        [ FIRST + 2, FIRST + 3 ].each { |day| log_active_day(1, on: day, role: "teacher") }

        daily = cohorts(grain: :day, population: :teachers).first
        weekly = cohorts(grain: :week, population: :teachers).first

        assert_equal [ 1, 1 ], daily[:cells].first(3).drop(1).map { it[:active] }
        assert_equal 1, weekly[:cells].first[:active]
      end

      test "a period without teacher signup has no teacher cohort" do
        log_signup(1, at: FIRST)

        assert_empty cohorts(grain: :day, population: :teachers)
      end

      test "a school filter keeps the signups of that school" do
        log_signup(1, at: FIRST, school_id: 5)
        log_signup(2, at: FIRST, school_id: 6)

        assert_equal 1, cohorts(grain: :nth, step: 1, school_id: 5).first[:size]
      end

      test "an unknown grain or a step out of 1..90 is refused" do
        assert_raises(ArgumentError) { cohorts(grain: :month) }
        assert_raises(ArgumentError) { cohorts(grain: :nth, step: nil) }
        assert_raises(ArgumentError) { cohorts(grain: :nth, step: 91) }
      end
    end
  end
end
