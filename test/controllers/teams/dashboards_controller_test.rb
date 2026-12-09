require "test_helper"

# Pilotage produit, Lot A puis vague 2 Lot 0 : l'accès à /teams/dashboard (le Cockpit, voir test/controllers/teams/cockpit/cockpit_test.rb) ;
# l'équipe seule (tout autre compte reçoit 404) ; /teams/growth redirige avec la période ; les cadres de l'ancien tableau AARRR n'existent plus.
class Teams::DashboardsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @member = create_team_member
  end

  test "a teacher, a student and a school admin receive 404; a visitor goes to the sign-in" do
    [ create_teacher, create_student, create_user(role: "school_admin") ].each do |user|
      sign_in_as user

      get team_dashboard_path
      assert_response :not_found
      get teams_growth_path
      assert_response :not_found
      sign_out
    end

    get team_dashboard_path

    assert_redirected_to new_session_path
  end

  test "every team sub-role reads the dashboard, marked current in the navigation" do
    %w[admin content field].each do |team_role|
      sign_in_as create_team_member(team_role:)

      get team_dashboard_path

      assert_response :success
      assert_select "h1", text: I18n.t("teams.cockpit.cockpit.show.title")
      assert_select "aside nav a[aria-current=page][href='#{team_dashboard_path}']", text: I18n.t("shared.navigation.dashboard")
      sign_out
    end
  end

  test "a team account deactivated after its sign-in is refused the dashboard" do
    sign_in_as @member
    Orm::User.find(@member.id).update!(anonymized_at: Time.current)

    get team_dashboard_path

    assert_not_equal 200, response.status
    assert_no_match(/id="aarrr_content"/, response.body)
  end

  test "a team member whose second factor is not verified is sent to the second factor" do
    post session_path, params: { session: { contact: @member.contact, pin: "2468" } }

    get team_dashboard_path

    assert_redirected_to new_identity_second_factor_path
  end

  test "/teams/growth redirects to the dashboard and keeps the period" do
    sign_in_as @member

    get teams_growth_path
    assert_redirected_to team_dashboard_path

    { "7" => "7d", "30" => "30d", "90" => "90d" }.each do |old, key|
      get teams_growth_path(period: old)
      assert_redirected_to team_dashboard_path(period: key)
    end
    get teams_growth_path(period: "1; DROP")
    assert_redirected_to team_dashboard_path
  end

  test "the frames of the old AARRR screen are gone: cohorts and schools no longer exist, for the team as for anyone" do
    sign_in_as @member

    %w[cohorts schools].each do |frame|
      assert_raises(ActionController::RoutingError, frame) { Rails.application.routes.recognize_path("/teams/dashboard/#{frame}") }
    end
  end
end
