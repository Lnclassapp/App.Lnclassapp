require "test_helper"

# Cockpit « Activité », Lot 0 : l'onglet est réservé à l'équipe (404 sinon) et se montre courant dans la barre.
class Teams::Cockpit::ActivitiesControllerTest < ActionDispatch::IntegrationTest
  test "a school admin, a teacher and a student receive a 404, a visitor is sent to log in" do
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_in_as user
      get team_dashboard_activity_path

      assert_response :not_found, user.role
      sign_out
    end
    get team_dashboard_activity_path

    assert_redirected_to new_session_path
  end

  test "a team member sees the title and the tab Activité as the current one" do
    sign_in_as create_team_member

    get team_dashboard_activity_path

    assert_response :success
    assert_equal "/teams/dashboard/activity", team_dashboard_activity_path
    assert_select "main h1", "Activité"
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page]", 1
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page][href='#{team_dashboard_activity_path}']", text: "Activité"
  end
end
