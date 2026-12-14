require "test_helper"

# Cockpit « Activité », Lot 0 (PRD §3, chemins alternatifs) : la période se lit toujours, même avec des paramètres hostiles.
class Entities::Analytics::ActivityPeriodTest < ActiveSupport::TestCase
  TODAY = Date.new(2026, 12, 10)
  FIRST_DAY = Date.new(2026, 10, 1)

  def build(period: nil, from: nil, to: nil, first_day: FIRST_DAY)
    Entities::Analytics::ActivityPeriod.from_params(period:, from:, to:, today: TODAY, first_day:)
  end

  test "the default is the 30 days ending today" do
    period = build

    assert_equal "30d", period.preset
    assert_equal Date.new(2026, 11, 11), period.from
    assert_equal TODAY, period.to
    assert period.includes_today?
  end

  test "presets count today as the last day" do
    assert_equal [ TODAY, TODAY ], build(period: "today").then { [ it.from, it.to ] }
    assert_equal [ TODAY - 1, TODAY - 1 ], build(period: "yesterday").then { [ it.from, it.to ] }
    assert_equal [ TODAY - 6, TODAY ], build(period: "7d").then { [ it.from, it.to ] }
    assert_equal [ TODAY - 29, TODAY ], build(period: "30d").then { [ it.from, it.to ] }
    assert_equal [ TODAY - 89, TODAY ], build(period: "90d", first_day: nil).then { [ it.from, it.to ] }
    assert_not build(period: "yesterday").includes_today?
  end

  test "an unknown, array or hash period falls back to 30 days" do
    [ "nonsense", [ "7d" ], { "a" => "b" }, 7, "" ].each do |value|
      assert_equal "30d", build(period: value).preset, value.inspect
    end
  end

  test "a custom range keeps its dates" do
    period = build(period: "custom", from: "2026-11-01", to: "2026-11-15")

    assert_equal "custom", period.preset
    assert_equal [ Date.new(2026, 11, 1), Date.new(2026, 11, 15) ], [ period.from, period.to ]
    assert_not period.includes_today?
  end

  test "a custom range with a missing, unreadable or non-text date falls back to 30 days" do
    [ { from: "2026-11-01" }, { to: "2026-11-01" }, { from: "pasune", to: "2026-11-15" }, { from: "2026-02-31", to: "2026-11-15" },
      { from: [ "2026-11-01" ], to: "2026-11-15" }, { from: { "a" => 1 }, to: "2026-11-15" } ].each do |dates|
      period = build(period: "custom", **dates)

      assert_equal "30d", period.preset, dates.inspect
      assert_equal TODAY - 29, period.from
    end
  end

  test "inverted dates are put back in order" do
    period = build(period: "custom", from: "2026-11-15", to: "2026-11-01")

    assert_equal [ Date.new(2026, 11, 1), Date.new(2026, 11, 15) ], [ period.from, period.to ]
  end

  test "a range over 366 days keeps the last 366" do
    period = build(period: "custom", from: "2024-01-01", to: "2026-12-01", first_day: nil)

    assert_equal Date.new(2026, 12, 1), period.to
    assert_equal Date.new(2026, 12, 1) - 365, period.from
  end

  test "a future end is brought back to today" do
    period = build(period: "custom", from: "2026-12-01", to: "2027-03-01")

    assert_equal TODAY, period.to
    assert_equal Date.new(2026, 12, 1), period.from
  end

  test "a range wholly in the future ends up on today only" do
    period = build(period: "custom", from: "2027-01-01", to: "2027-03-01")

    assert_equal [ TODAY, TODAY ], [ period.from, period.to ]
  end

  test "a start before the first rolled day is bounded and says so" do
    period = build(period: "custom", from: "2026-01-01", to: "2026-11-01")

    assert_equal FIRST_DAY, period.from
    assert period.clamped?
    assert_equal FIRST_DAY, period.clamped_from
  end

  test "a preset starting before the first rolled day is bounded too" do
    period = build(period: "90d", first_day: Date.new(2026, 12, 1))

    assert_equal Date.new(2026, 12, 1), period.from
    assert_equal Date.new(2026, 12, 1), period.clamped_from
  end

  test "nothing is bounded when the range starts after the first rolled day or none is rolled yet" do
    assert_not build(period: "7d").clamped?
    assert_nil build(period: "7d").clamped_from
    assert_not build(period: "90d", first_day: nil).clamped?
  end

  test "the label key names the preset and the days are listed oldest first" do
    period = build(period: "7d")

    assert_equal "periods.7d", period.label_key
    assert_equal 7, period.days.size
    assert_equal period.from, period.days.first
    assert_equal TODAY, period.days.last
  end
end
