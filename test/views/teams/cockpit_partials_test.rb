require "test_helper"

# Pilotage produit, Lot 0 : les partials partagés du Cockpit (UDR « cockpit de l'équipe ») que les lots A à D réutilisent.
class Teams::CockpitPartialsTest < ActionView::TestCase
  Period = Data.define(:starts_on, :ends_on)

  def weeks = Entities::Analytics::SchoolWeek.recent(12, today: Date.new(2026, 12, 9))

  test "bars: an svg with role img and a plain-words label, the chosen week in brand, a holiday week hatched in line with « vac. », no style attribute" do
    calendar = Entities::Analytics::HolidayCalendar.new([ Period.new(Date.new(2026, 11, 23), Date.new(2026, 11, 29)) ])
    series = weeks.each_with_index.to_h { |week, index| [ week.monday, 1980 + (index * 40) ] }

    render partial: "teams/cockpit/bars", locals: { series:, weeks:, holidays: calendar, selected: weeks.last }

    assert_select "svg[role=img][aria-label^='12 semaines, de 1']", 1
    assert_select "svg rect", 12
    assert_select "svg rect.fill-brand", 1
    assert_select "svg rect.fill-line", 1
    assert_select "svg rect.fill-mist", 10
    assert_select "svg text", text: "vac."
    assert_select "[style]", 0
  end

  test "bars: no fixed viewBox and every position in percent, so the chart fills its container at any width" do
    series = weeks.each_with_index.to_h { |week, index| [ week.monday, 1980 + (index * 40) ] }

    render partial: "teams/cockpit/bars", locals: { series:, weeks:, holidays: Entities::Analytics::HolidayCalendar.new([]), selected: weeks.last }

    assert_select "svg[viewBox]", 0
    assert_select "svg rect[x$='%'][width$='%'][y$='%'][height$='%']", 12
    xs = css_select("svg rect").map { it["x"].to_f }
    widths = css_select("svg rect").map { it["width"].to_f }

    assert_in_delta xs.first, 100 - (xs.last + widths.last), 0.01, "the same margin on the left and on the right"
    assert_operator xs.last + widths.last, :>, 97, "the last bar reaches the right edge"
  end

  test "bars without data say so in the label" do
    render partial: "teams/cockpit/bars", locals: { series: {}, weeks:, holidays: Entities::Analytics::HolidayCalendar.new([]), selected: weeks.last }

    assert_select "svg[aria-label='Pas encore de données']"
  end

  test "delta: an arrow and a sign in text, a dash without a base" do
    render partial: "teams/cockpit/delta", locals: { current: 110, previous: 100 }
    assert_select "span", text: /↑ \+10,0.% vs S-1/

    render partial: "teams/cockpit/delta", locals: { current: 70, previous: 100 }
    assert_select "span", text: /↓ −30,0.% vs S-1/

    render partial: "teams/cockpit/delta", locals: { current: nil, previous: 100 }
    assert_select "span", text: "—"
  end

  test "tabs: the current one carries aria-current and the chosen week follows the links" do
    controller.params[:week] = "2026-11-16"

    render partial: "teams/cockpit/tabs", locals: { current: :funnel }

    assert_select "a[aria-current=page]", 1
    assert_select "a[aria-current=page]", text: "Entonnoirs"
    assert_select "a[href='/teams/dashboard?week=2026-11-16']", text: "Cockpit"
  end

  test "tabs: the extra parameters follow the links with the week" do
    controller.params[:week] = "2026-11-16"

    render partial: "teams/cockpit/tabs", locals: { current: :retention, extra: { population: "teachers", split: "level" } }

    assert_select "a[href=?]", "/teams/dashboard/retention?population=teachers&split=level&week=2026-11-16"
    assert_select "a[href=?]", "/teams/dashboard?population=teachers&split=level&week=2026-11-16", text: "Cockpit"
  end

  test "week picker: the extra parameters travel as hidden fields, the chosen week stays the select" do
    render partial: "teams/cockpit/week_picker", locals: { url: "/teams/dashboard/retention", week: weeks.last, weeks:, holidays: Entities::Analytics::HolidayCalendar.new([]),
                                                          extra: { population: "teachers", split: "level" } }

    assert_select "form input[type=hidden][name=population][value=teachers]", 1
    assert_select "form input[type=hidden][name=split][value=level]", 1
    assert_select "form select[name=week]", 1
  end

  test "week picker without extra parameters has no hidden field" do
    render partial: "teams/cockpit/week_picker", locals: { url: "/teams/dashboard/funnel", week: weeks.last, weeks:, holidays: Entities::Analytics::HolidayCalendar.new([]) }

    assert_select "form input[type=hidden][name=population]", 0
  end

  test "tabs without a week keep clean addresses" do
    render partial: "teams/cockpit/tabs", locals: { current: :cockpit }

    assert_select "a[href='/teams/dashboard/retention']"
  end
end
