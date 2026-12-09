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

  test "the page, filtered or fully expanded, is refused to a school admin, a teacher and a student (404) and to a visitor (sign-in)" do
    sign_out
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_in_as user

      [ team_dashboard_school_health_path, team_dashboard_school_health_path(filter: "down", more: 1) ].each do |path|
        get path

        assert_response :not_found, "#{user.role} #{path}"
      end
      sign_out
    end
    get team_dashboard_school_health_path

    assert_redirected_to new_session_path
  end

  test "« Voir plus » never lists more than the ceiling, and the page says so" do
    stub_ceiling(3) do
      5.times { |i| seed(create_school(name: "Ecole #{i}"), 10, 10) } # 7 établissements au total

      get team_dashboard_school_health_path(more: 1)

      assert_select "main table tbody tr", 3
      assert_select "main", text: /Les 3 premiers établissements sur 7/
      assert_select "a", text: /Voir plus/, count: 0
    end
  end

  test "under the ceiling nothing is said about it" do
    get team_dashboard_school_health_path(more: 1)

    assert_select "main", text: /premiers établissements/, count: 0
  end

  def stub_ceiling(value)
    controller = Teams::Cockpit::SchoolHealthsController
    original = controller::MAX_ROWS
    controller.send(:remove_const, :MAX_ROWS)
    controller.const_set(:MAX_ROWS, value)
    yield
  ensure
    controller.send(:remove_const, :MAX_ROWS)
    controller.const_set(:MAX_ROWS, original)
  end
end
