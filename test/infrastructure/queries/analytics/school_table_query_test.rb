require "test_helper"

module Queries
  module Analytics
    # Tableau par établissement : inscrits, activés, actifs 7 j, k, revenu ; trié, paginé par 25.
    class SchoolTableQueryTest < ActiveSupport::TestCase
      RANGE = { from: Date.new(2026, 3, 1), to: Date.new(2026, 3, 31) }.freeze

      setup do
        @query = SchoolTableQuery.new(cache: ActiveSupport::Cache::NullStore.new)
        drena = create_drena
        @plateau = create_school(drena:, name: "Collège du Plateau")
        @cocody = create_school(drena:, name: "Lycée de Cocody")
      end

      test "each school gets its signups, activated, 7-day actives, k and revenue" do
        4.times { |i| log_signup(i + 1, at: Date.new(2026, 3, 5), school_id: @plateau.id) }
        log_event("exercise_completed", at: Date.new(2026, 3, 6), user_id: 1, school_id: @plateau.id, dedup_key: "done:1")
        log_event("referral_signup", at: Date.new(2026, 3, 7), user_id: 2, school_id: @plateau.id, dedup_key: "referral:2")
        log_active_day(1, on: Date.new(2026, 3, 28), school_id: @plateau.id)
        log_active_day(2, on: Date.new(2026, 3, 31), school_id: @plateau.id)
        log_active_day(3, on: Date.new(2026, 3, 20), school_id: @plateau.id) # hors des 7 derniers jours
        log_event("card_activated", at: Date.new(2026, 3, 9), user_id: 1, school_id: @plateau.id, dedup_key: "card:a:on", properties: { price_xof: 10_000 })
        log_signup(9, at: Date.new(2026, 3, 5), school_id: @cocody.id)

        result = @query.schools(**RANGE)

        assert_equal 2, result[:total]
        assert_equal({ school_id: @plateau.id, name: "Collège du Plateau", signups: 4, activated: 1, active_7d: 2, k: 0.25, revenue_xof: 10_000 },
                     result[:rows].first)
        cocody = result[:rows].last

        assert_equal [ 1, 0, 0, 0.0, 0 ], cocody.values_at(:signups, :activated, :active_7d, :k, :revenue_xof)
      end

      test "the k of a school without signup is nil" do
        log_active_day(1, on: Date.new(2026, 3, 30), school_id: @cocody.id)

        row = @query.schools(**RANGE)[:rows].first

        assert_equal 0, row[:signups]
        assert_nil row[:k]
      end

      test "rows sort by the asked column, 25 per page, unknown sort falls back on 7-day actives" do
        log_signup(1, at: Date.new(2026, 3, 5), school_id: @plateau.id)
        2.times { |i| log_signup(10 + i, at: Date.new(2026, 3, 5), school_id: @cocody.id) }
        log_active_day(1, on: Date.new(2026, 3, 30), school_id: @plateau.id)

        assert_equal [ @cocody.id, @plateau.id ], @query.schools(**RANGE, sort: :signups)[:rows].map { it[:school_id] }
        assert_equal [ @plateau.id, @cocody.id ], @query.schools(**RANGE, sort: :bogus)[:rows].map { it[:school_id] }
        assert_empty @query.schools(**RANGE, page: 2)[:rows]
        assert_equal 2, @query.schools(**RANGE, page: 2)[:total]
      end

      test "the teacher population counts teacher signups" do
        log_signup(1, at: Date.new(2026, 3, 5), school_id: @plateau.id, role: "teacher")
        log_signup(2, at: Date.new(2026, 3, 5), school_id: @plateau.id)

        assert_equal 1, @query.schools(**RANGE, population: :teachers)[:rows].first[:signups]
      end

      test "a period without data gives no row" do
        assert_equal({ rows: [], total: 0 }, @query.schools(**RANGE))
      end
    end
  end
end
