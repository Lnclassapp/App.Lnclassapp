require "test_helper"

# Pilotage produit, Lot D (UDR « cockpit de l'équipe » §3, Établissements) : tableau trié par risque, « Prochain geste » vers la fiche CRM.
class Teams::Cockpit::SchoolHealthsControllerTest < ActionDispatch::IntegrationTest
  WEEK = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30))

  setup do
    travel_to Time.zone.local(2026, 12, 9, 10)
    @risk = create_school(name: "Collège Palmiers")
    @growing = create_school(name: "Lycée Horizon")
    seed(@risk, 100, 70)
    seed(@growing, 100, 120)
    sign_in_as create_team_member
  end

  def seed(school, before, now)
    before.times { |i| Orm::AnalyticsWeeklyActive.create!(week_start: WEEK.shift(-4).monday, user_id: (school.id * 1000) + i, role: "student", school_id: school.id) }
    now.times { |i| Orm::AnalyticsWeeklyActive.create!(week_start: WEEK.monday, user_id: (school.id * 1000) + i, role: "student", school_id: school.id) }
    log_event("assignment_created", at: WEEK.sunday, user_id: 1, role: "teacher", school_id: school.id)
  end

  test "100 to 70 learners reads « À risque » and « −30 % », the counters count each status" do
    get team_dashboard_school_health_path

    assert_response :success
    assert_select "main table tbody tr:first-child", text: /Collège Palmiers/
    assert_select "main table tbody tr:first-child", text: /À risque/
    assert_select "main table tbody tr:first-child", text: /−30\s?%/
    assert_select "main table tbody tr:last-child", text: /\+20\s?%/
    assert_select "[data-status-count=at_risk]", text: "1"
    assert_select "[data-status-count=growing]", text: "1"
    assert_select "[data-status-count=stable]", text: "0"
  end

  test "the next step links to the CRM file of the school" do
    get team_dashboard_school_health_path

    assert_select "a[href='#{teams_school_follow_up_path(@risk.public_id)}']", text: "Appeler la direction"
    assert_select "a[href='#{teams_school_follow_up_path(@growing.public_id)}']", text: "Demander un témoignage"
  end

  test "the « En baisse » filter keeps declining schools; the table has a caption and column headers" do
    get team_dashboard_school_health_path(filter: "down")

    assert_select "main table tbody tr", 1
    assert_select "main table caption.sr-only"
    assert_select "main table th[scope=col]"
    assert_select "a[aria-current=true]", text: "En baisse"
  end

  test "an unknown filter shows every school" do
    get team_dashboard_school_health_path(filter: "zzz")

    assert_select "main table tbody tr", 2
  end

  test "ten rows then « Voir plus (n) »" do
    10.times { |i| seed(create_school(name: "Ecole #{i}"), 10, 10) }

    get team_dashboard_school_health_path

    assert_select "main table tbody tr", 10
    assert_select "a", text: "Voir plus (2)"
    get team_dashboard_school_health_path(more: 1)

    assert_select "main table tbody tr", 12
  end

  test "a week without data shows the empty state" do
    get team_dashboard_school_health_path(week: "2026-09-14")

    assert_select "main", text: /Pas encore de données sur cette semaine/
    assert_select "main table", 0
  end

  test "a school admin, a teacher and a student get a 404, a visitor is sent to log in" do
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_out
      sign_in_as user

      get team_dashboard_school_health_path

      assert_response :not_found, user.role
      get team_dashboard_school_health_path(more: 1, filter: "down")

      assert_response :not_found, user.role
    end
    sign_out
    get team_dashboard_school_health_path

    assert_redirected_to new_session_path
  end

  test "« Voir plus » stops at 200 rows and says so" do
    drena = create_drena
    205.times do |index|
      school = create_school(drena:, name: "Ecole #{index}")
      Orm::AnalyticsWeeklyActive.create!(week_start: WEEK.monday, user_id: 900_000 + index, role: "student", school_id: school.id)
    end

    get team_dashboard_school_health_path(more: 1)

    assert_response :success
    assert_equal 200, Teams::Cockpit::SchoolHealthsController::MAX_ROWS
    assert_select "main table tbody tr", 200
    assert_select "main", text: /200 premiers établissements/
    assert_select "main a", text: /Voir plus/, count: 0
  end
end
