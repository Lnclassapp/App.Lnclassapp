require "application_system_test_case"

# Pilotage produit, vague 2 Lot F (UDR « cockpit de l'équipe » § Fonctionnalités) : l'équipe ouvre l'onglet, lit une fonctionnalité, passe aux
# enseignants (lien, la semaine suit) ; à 390 px la page ne défile pas de côté, seul le tableau défile dans sa carte.
class Teams::CockpitFeaturesTest < ApplicationSystemTestCase
  setup do
    @week = Entities::Analytics::SchoolWeek.last_closed(Date.current)
    Orm::AnalyticsWeeklyActive.insert_all!(Array.new(40) { { week_start: @week.monday, user_id: 900 + it, role: "student" } })
    Orm::AnalyticsWeeklyActive.insert_all!(Array.new(4) { { week_start: @week.monday, user_id: 5000 + it, role: "teacher" } })
    20.times { log_event("exercise_started", at: @week.monday, user_id: 900 + it) }
    log_event("assignment_created", at: @week.monday, user_id: 5000, role: "teacher")
    @member = create_team_member
  end

  test "the team opens the tab, reads the adoption of a feature, then the teachers, the week following" do
    sign_in_as @member
    visit team_dashboard_path(week: @week.to_param)
    click_link I18n.t("teams.cockpit.tabs.features")

    assert_selector "h1", text: "Fonctionnalités"
    assert_selector "tbody tr", count: Entities::Analytics::Feature::ALL.size
    assert_selector "tr", text: /S'entraîner.*50/m
    assert_selector "[data-doors] li", count: 4

    click_link I18n.t("teams.cockpit.features.show.population.teachers")

    assert_selector "tr", text: /Devoirs et suivi.*25/m
    assert_match(/population=teachers/, current_url)
    assert_match(/week=#{@week.to_param}/, current_url)
  end

  test "at 390 px the page never scrolls sideways, only the table scrolls in its card" do
    sign_in_as @member

    with_mobile_viewport do
      visit team_dashboard_features_path

      assert_selector "table"
      assert_operator evaluate_script("document.documentElement.scrollWidth"), :<=, evaluate_script("document.documentElement.clientWidth")
      assert_operator evaluate_script("document.querySelector('table').parentElement.scrollWidth"), :>, evaluate_script("document.querySelector('table').parentElement.clientWidth")
    end
  end
end
