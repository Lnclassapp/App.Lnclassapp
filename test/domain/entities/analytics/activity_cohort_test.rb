require "test_helper"

# Cockpit « Activité », Lot 0 : la cohorte de rétention se lit toujours ; J+n n'est atteint que sur des jours agrégés.
class Entities::Analytics::ActivityCohortTest < ActiveSupport::TestCase
  TODAY = Date.new(2026, 12, 10)
  ROLLED = Date.new(2026, 12, 9)

  def build(from: nil, to: nil, rolled_through: ROLLED)
    Entities::Analytics::ActivityCohort.from_params(from:, to:, today: TODAY, rolled_through:)
  end

  test "the default is the 7 days ending 30 days before the last rolled day" do
    cohort = build

    assert_equal ROLLED - 30, cohort.to
    assert_equal ROLLED - 36, cohort.from
    assert cohort.defaulted?
  end

  test "without any rolled day the default hangs on yesterday" do
    cohort = build(rolled_through: nil)

    assert_equal TODAY - 1 - 30, cohort.to
    assert_equal 7, (cohort.to - cohort.from).to_i + 1
  end

  test "readable dates are kept" do
    cohort = build(from: "2026-10-01", to: "2026-10-10")

    assert_equal [ Date.new(2026, 10, 1), Date.new(2026, 10, 10) ], [ cohort.from, cohort.to ]
    assert_not cohort.defaulted?
  end

  test "a missing, unreadable, non-text or future date gives the default" do
    [ { from: "2026-10-01" }, { to: "2026-10-01" }, { from: "x", to: "2026-10-10" }, { from: [ "2026-10-01" ], to: "2026-10-10" },
      { from: "2026-10-01", to: "2027-01-01" }, { from: "2027-01-01", to: "2027-02-01" } ].each do |dates|
      cohort = build(**dates)

      assert_equal ROLLED - 30, cohort.to, dates.inspect
      assert cohort.defaulted?
    end
  end

  test "inverted dates are put back in order" do
    cohort = build(from: "2026-10-10", to: "2026-10-01")

    assert_equal [ Date.new(2026, 10, 1), Date.new(2026, 10, 10) ], [ cohort.from, cohort.to ]
  end

  test "a cohort over 31 days is brought back to 31 days ending at its last day" do
    cohort = build(from: "2026-01-01", to: "2026-10-10")

    assert_equal Date.new(2026, 10, 10), cohort.to
    assert_equal Date.new(2026, 10, 10) - 30, cohort.from
  end

  test "J+n is reached when the end of the cohort plus n is a rolled day" do
    cohort = build(from: "2026-11-01", to: "2026-11-09")

    assert cohort.reached?(30, rolled_through: Date.new(2026, 12, 9))
    assert_not cohort.reached?(31, rolled_through: Date.new(2026, 12, 9))
    assert cohort.reached?(1, rolled_through: Date.new(2026, 11, 10))
    assert_not cohort.reached?(1, rolled_through: nil)
  end
end
