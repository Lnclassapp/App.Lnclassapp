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
    assert_select "[data-bar-labels] span", text: "vac.", count: 1
    assert_select "[style]", 0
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

  test "tabs without a week keep clean addresses" do
    render partial: "teams/cockpit/tabs", locals: { current: :cockpit }

    assert_select "a[href='/teams/dashboard/retention']"
  end
end
