require "test_helper"

# UDR « cockpit de l'équipe » : chiffres en texte, « — » pour l'absence de données (jamais 0 %), semaine et vacances en clair.
module Teams
  class CockpitHelperTest < ActionView::TestCase
    NBSP = CockpitHelper::NBSP
    MINUS = CockpitHelper::MINUS
    Period = Data.define(:starts_on, :ends_on)

    test "a number is grouped by thousands, an absent one is a dash" do
      assert_equal "2#{NBSP}450", cockpit_number(2450)
      assert_equal "0", cockpit_number(0)
      assert_equal "—", cockpit_number(nil)
    end

    test "a delta against the previous week is signed with one decimal, a comma and the week" do
      assert_equal "+10,0#{NBSP}% vs S-1", cockpit_delta(110, 100)
      assert_equal "#{MINUS}30,0#{NBSP}% vs S-1", cockpit_delta(70, 100)
      assert_equal "+6,2#{NBSP}% vs S-1", cockpit_delta(2418, 2277)
      assert_equal "0,0#{NBSP}% vs S-1", cockpit_delta(100, 100)
    end

    test "a delta without a base to compare to is a dash, never 0 %" do
      assert_equal "—", cockpit_delta(nil, 100)
      assert_equal "—", cockpit_delta(100, nil)
      assert_equal "—", cockpit_delta(100, 0)
    end

    test "the week label adds « vacances » for a holiday week" do
      calendar = Entities::Analytics::HolidayCalendar.new([ Period.new(Date.new(2026, 12, 21), Date.new(2027, 1, 3)) ])

      assert_equal "Semaine du 30 nov.", cockpit_week_label(Entities::Analytics::SchoolWeek.containing(Date.new(2026, 12, 2)), calendar)
      assert_equal "Semaine du 21 déc. · vacances", cockpit_week_label(Entities::Analytics::SchoolWeek.containing(Date.new(2026, 12, 23)), calendar)
    end

    test "bars are scaled to the highest week, the chosen week and the holidays are marked, a zero stays visible" do
      weeks = Entities::Analytics::SchoolWeek.recent(3, today: Date.new(2026, 12, 9))
      calendar = Entities::Analytics::HolidayCalendar.new([ Period.new(Date.new(2026, 11, 23), Date.new(2026, 11, 29)) ])
      series = { Date.new(2026, 11, 16) => 50, Date.new(2026, 11, 23) => 0, Date.new(2026, 11, 30) => 100 }

      bars = cockpit_bars(series:, weeks:, calendar:, selected: weeks.last)

      assert_equal [ 50, 0, 100 ], bars.pluck(:value)
      assert_equal [ false, true, false ], bars.pluck(:holiday)
      assert_equal [ false, false, true ], bars.pluck(:selected)
      assert_equal CockpitHelper::BAR_AREA, bars.last[:height]
      assert_equal CockpitHelper::BAR_AREA / 2, bars.first[:height]
      assert_equal CockpitHelper::MIN_BAR, bars[1][:height]
      assert_equal bars.map { it[:x] }.uniq.size, bars.size
    end

    test "bars of an empty series have the minimum height" do
      weeks = Entities::Analytics::SchoolWeek.recent(2, today: Date.new(2026, 12, 9))

      bars = cockpit_bars(series: {}, weeks:, calendar: Entities::Analytics::HolidayCalendar.new([]), selected: weeks.last)

      assert_equal [ nil, nil ], bars.pluck(:value)
      assert_equal [ CockpitHelper::MIN_BAR ] * 2, bars.pluck(:height)
    end

    test "bars without any week are an empty list, never a division by zero, with or without a series" do
      calendar = Entities::Analytics::HolidayCalendar.new([])

      assert_empty cockpit_bars(series: {}, weeks: [], calendar:, selected: nil)
      assert_empty cockpit_bars(series: { Date.new(2026, 11, 30) => 100 }, weeks: [], calendar:, selected: nil)
    end

    test "bars of a series that only holds zeros or gaps stay at the minimum height, whatever the weeks" do
      weeks = Entities::Analytics::SchoolWeek.recent(2, today: Date.new(2026, 12, 9))
      series = { weeks.first.monday => 0, weeks.last.monday => nil }

      bars = cockpit_bars(series:, weeks:, calendar: Entities::Analytics::HolidayCalendar.new([]), selected: weeks.last)

      assert_equal [ CockpitHelper::MIN_BAR ] * 2, bars.pluck(:height)
    end

    test "the stamp of the figures reads day, month, year, hour and minute" do
      assert_equal "09/12/2026 00:00", cockpit_stamp(Time.utc(2026, 12, 9))
      assert_equal "09/12/2026 14:05", cockpit_stamp(Time.utc(2026, 12, 9, 14, 5, 59))
    end

    test "a source of the closed list is translated, any other label reads « Autre »" do
      assert_equal "WhatsApp", cockpit_source_label("whatsapp")
      assert_equal "Accès direct", cockpit_source_label("direct")
      assert_equal "Autre", cockpit_source_label("unknown")
      assert_equal "Autre", cockpit_source_label("newsletter")
      assert_equal "Autre", cockpit_source_label(nil)
    end

    test "a source that is the path of another translation is not translated, it reads « Autre »" do
      I18n.backend.store_translations(:fr, analytics: { shared: { sources: { secret: { x: "fuite" } } } })

      assert_equal "Autre", cockpit_source_label("secret.x")
      assert_equal "Autre", cockpit_source_label("secret")
      assert_equal "Autre", cockpit_source_label([ "whatsapp" ])
    ensure
      I18n.backend.reload!
    end

    test "the chart says its series in plain words" do
      assert_equal "12 semaines, de 1#{NBSP}980 à 2#{NBSP}418", cockpit_bars_label([ 1980, 2100, 2418 ], 12)
      assert_equal "Pas encore de données", cockpit_bars_label([], 12)
    end
  end
end
