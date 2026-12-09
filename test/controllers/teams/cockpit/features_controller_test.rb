require "test_helper"

# Pilotage produit, vague 2 Lot 0 : l'onglet « Fonctionnalités » existe, hérite du parent des onglets (équipe seule, 404 sinon) et dit
# « Pas encore de données » tant que le Lot F ne l'a pas rempli. Refus et onglets : voir tabs_test.rb.
class Teams::Cockpit::FeaturesControllerTest < ActionDispatch::IntegrationTest
  setup do
    travel_to Time.zone.local(2026, 12, 9, 10)
    @member = create_team_member
  end

  test "the controller is a child of the Cockpit tabs controller" do
    assert_equal Teams::Cockpit::BaseController, Teams::Cockpit::FeaturesController.superclass
  end

  test "the team opens the tab: title, current tab, empty state" do
    sign_in_as @member

    get team_dashboard_features_path

    assert_response :success
    assert_select "main h1", "Fonctionnalités"
    assert_select "title", /Fonctionnalités/
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page]", text: "Fonctionnalités"
    assert_select "main", text: /Pas encore de données sur cette semaine/
  end

  test "a direction, a teacher and a student receive a 404, a visitor is sent to log in" do
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_in_as user
      get team_dashboard_features_path

      assert_response :not_found, user.role
      sign_out
    end
    get team_dashboard_features_path

    assert_redirected_to new_session_path
  end
end
