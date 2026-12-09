require "application_system_test_case"

# Pilotage produit, Lot A (UDR « cockpit de l'équipe » § Cockpit), qui remplace le tableau AARRR du Lot G de dashboard-aarrr : l'équipe ouvre le
# « Cockpit » depuis sa navigation, lit la North Star, change de semaine (le sélecteur s'applique seul, l'adresse la garde) ; à 390 px la page
# ne défile pas de côté.
class Teams::AarrrDashboardTest < ApplicationSystemTestCase
  setup do
    @last_closed = Entities::Analytics::SchoolWeek.last_closed(Date.current)
    Orm::AnalyticsWeeklyActive.insert_all!(Array.new(3) { |index| { week_start: @last_closed.monday, user_id: 900 + index, role: "student" } })
    Orm::AnalyticsWeeklyActive.insert_all!([ { week_start: @last_closed.previous.monday, user_id: 900, role: "student" } ])
    @member = create_team_member
  end

  test "the team opens the Cockpit from its navigation, reads the North Star and changes the week" do
    sign_in_as @member
    within("aside nav[aria-label='#{I18n.t('shared.navigation.sidebar.label')}']") { click_link I18n.t("shared.navigation.dashboard") }

    assert_selector "h1", text: "Cockpit"
    assert_selector "[data-north-star] [data-value]", text: "3"
    assert_selector "[data-lever]", count: 4

    select @last_closed.previous.label, from: "Semaine"
    assert_selector "[data-north-star] [data-value]", text: "1"
    assert_match(/week=#{@last_closed.previous.to_param}/, current_url)
  end

  test "at 390 px the page never scrolls sideways" do
    sign_in_as @member

    with_mobile_viewport do
      visit team_dashboard_path

      assert_selector "[data-north-star]"
      assert_operator evaluate_script("document.documentElement.scrollWidth"), :<=, evaluate_script("document.documentElement.clientWidth")
    end
  end
end
