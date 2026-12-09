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

    # Une hauteur en unités du graphique (BAR_AREA + LABEL_AREA) devient un pour cent de sa hauteur.
    def units(count) = "#{(count * 100.0 / (CockpitHelper::BAR_AREA + CockpitHelper::LABEL_AREA)).round(3)}%"

    test "bars are scaled to the highest week, the chosen week and the holidays are marked, a zero stays visible" do
      weeks = Entities::Analytics::SchoolWeek.recent(3, today: Date.new(2026, 12, 9))
      calendar = Entities::Analytics::HolidayCalendar.new([ Period.new(Date.new(2026, 11, 23), Date.new(2026, 11, 29)) ])
      series = { Date.new(2026, 11, 16) => 50, Date.new(2026, 11, 23) => 0, Date.new(2026, 11, 30) => 100 }

      bars = cockpit_bars(series:, weeks:, calendar:, selected: weeks.last)

      assert_equal [ 50, 0, 100 ], bars.pluck(:value)
      assert_equal [ false, true, false ], bars.pluck(:holiday)
      assert_equal [ false, false, true ], bars.pluck(:selected)
      assert_equal units(CockpitHelper::BAR_AREA), bars.last[:height]
      assert_equal units(CockpitHelper::BAR_AREA / 2), bars.first[:height]
      assert_equal units(CockpitHelper::MIN_BAR), bars[1][:height]
      assert_equal bars.map { it[:x] }.uniq.size, bars.size
      assert_equal [ "4.167%", "37.5%", "70.833%" ], bars.pluck(:x) # 3 semaines : un tiers chacune, la barre au centre, 75 % du pas
      assert_equal [ "25.0%" ] * 3, bars.pluck(:width)
      assert_equal "50.0%", bars[1][:label_x]
    end

    test "bars of an empty series have the minimum height" do
      weeks = Entities::Analytics::SchoolWeek.recent(2, today: Date.new(2026, 12, 9))

      bars = cockpit_bars(series: {}, weeks:, calendar: Entities::Analytics::HolidayCalendar.new([]), selected: weeks.last)

      assert_equal [ nil, nil ], bars.pluck(:value)
      assert_equal [ units(CockpitHelper::MIN_BAR) ] * 2, bars.pluck(:height)
    end

    test "the chart says its series in plain words" do
      assert_equal "12 semaines, de 1#{NBSP}980 à 2#{NBSP}418", cockpit_bars_label([ 1980, 2100, 2418 ], 12)
      assert_equal "Pas encore de données", cockpit_bars_label([], 12)
    end
  end
end
