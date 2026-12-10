require "application_system_test_case"

# Pilotage produit, vague 4 Lot L2 (ADR-0155, UDR « cockpit de l'équipe ») : l'équipe ouvre « Support et santé » depuis les onglets du Cockpit, lit les
# tuiles et l'écran le plus lent, suit le lien vers Mission Control ; à 390 px la page ne défile pas de côté.
class Teams::HealthOverviewTest < ApplicationSystemTestCase
  setup do
    hour = Time.current.utc.beginning_of_hour - 3.hours
    Orm::HealthSample.create!(hour:, kind: "request", key: "classroom/student_homes#show", count: 100, failures: 1, le_1000: 30, le_2000: 70)
    Orm::HealthSample.create!(hour:, kind: "request", key: "catalog/courses#show", count: 100, le_100: 100)
    @member = create_team_member
  end

  test "the team opens the tab from the Cockpit, reads the tiles and the slowest screen, and sees the way to Mission Control" do
    sign_in_as @member
    visit team_dashboard_path
    click_link I18n.t("teams.cockpit.tabs.health")

    assert_selector "h1", text: "Support et santé"
    assert_selector "[data-tile=screens] [data-value]", text: /50/
    assert_selector "[data-slowest] li", count: 2
    assert_selector "[data-slowest] li:first-child", text: /Accueil de l'élève.*À optimiser/m
    assert_selector "[data-to-treat]", text: "Rien à traiter"

    # Mission Control ne tourne pas sur l'adaptateur de test : le lien est lu, pas suivi.
    assert_selector "[data-tile=jobs] a[href='/teams/jobs']", text: I18n.t("teams.health.overviews.show.tiles.jobs.open")
  end

  test "at 390 px the page never scrolls sideways" do
    sign_in_as @member

    with_mobile_viewport do
      visit team_dashboard_health_path

      assert_selector "[data-tile]", count: 5
      assert_operator evaluate_script("document.documentElement.scrollWidth"), :<=, evaluate_script("document.documentElement.clientWidth")
    end
  end
end
