require "test_helper"

module Entities
  module Analytics
    # PRD « Rétention » : une cellule pas encore atteinte est vide (nil), jamais 0 %.
    class CohortRetentionTest < ActiveSupport::TestCase
      def week(date) = SchoolWeek.containing(Date.parse(date))
      def cohort(actives = {}, size: 10) = CohortRetention.new(monday: Date.new(2026, 11, 2), size:, actives:)

      test "a cell the cohort has not reached yet is nil, not 0 percent" do
        as_of = week("2026-11-30")

        assert_nil cohort.rate(6, as_of:), "2 nov. + 6 semaines = 14 déc."
        assert_nil cohort.rate(5, as_of:)
        assert_equal 0.0, cohort.rate(4, as_of:), "S+4 (30 nov.) est atteinte : aucun actif vaut 0 %"
      end

      test "the rate is the share of the cohort active that week, one decimal" do
        assert_equal 30.0, cohort({ 1 => 3 }).rate(1, as_of: week("2026-11-30"))
      end

      test "combining segments adds sizes and actives of the same signup week" do
        monday = Date.new(2026, 11, 2)
        combined = CohortRetention.combine([ CohortRetention.new(monday:, size: 4, actives: { 1 => 1 }),
                                             CohortRetention.new(monday:, size: 6, actives: { 1 => 2, 2 => 1 }),
                                             CohortRetention.new(monday: monday + 7, size: 1, actives: {}) ])

        assert_equal [ monday, monday + 7 ], combined.map(&:monday)
        assert_equal [ 10, { 1 => 3, 2 => 1 } ], [ combined.first.size, combined.first.actives ]
      end

      test "complete means every step up to the last one is reached" do
        assert cohort.complete?(6, as_of: week("2026-12-14"))
        assert_not cohort.complete?(6, as_of: week("2026-12-07"))
      end
    end
  end
end
