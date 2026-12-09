require "test_helper"

# Chantier dashboard-aarrr, Lot G (UDR-XXXX tableau de bord AARRR) puis pilotage-produit, Lot A : l'accès à /teams/dashboard (le Cockpit, voir
# test/controllers/teams/cockpit/cockpit_test.rb) et les cadres paresseux cohorts et schools lus par le port AarrrReadPort ; l'équipe seule (tout autre compte reçoit 404) ; /teams/growth redirige avec la période.
class Teams::DashboardsControllerTest < ActionDispatch::IntegrationTest
  setup do
    Rails.cache.clear # les lectures sont gardées 10 minutes par filtre : chaque test lit la base à nouveau
    @member = create_team_member
    @school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school: @school, name: "Tle D 1")
  end

  def tl(key, **) = I18n.t("analytics.dashboard.#{key}", **)
  def today = Date.current

  def seed_activity
    3.times do |index|
      student = create_student(classroom: @classroom)
      log_signup(student.id, at: today - 3, school_id: @school.id, classroom_id: @classroom.id,
                             properties: { source: index.zero? ? "whatsapp" : "ecole" })
      log_event("exercise_completed", at: today - 2, user_id: student.id, school_id: @school.id, classroom_id: @classroom.id,
                                      dedup_key: "ex:#{student.id}")
      log_active_day(student.id, on: today - 1, school_id: @school.id, classroom_id: @classroom.id) if index.zero?
    end
  end

  test "a teacher, a student and a school admin receive 404; a visitor goes to the sign-in" do
    [ create_teacher, create_student, create_user(role: "school_admin") ].each do |user|
      sign_in_as user

      get team_dashboard_path
      assert_response :not_found
      get team_dashboard_cohorts_path
      assert_response :not_found
      get team_dashboard_schools_path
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

  test "the cohorts frame reads a valid Jn step and the schools frame a valid sort" do
    seed_activity
    sign_in_as @member

    get team_dashboard_cohorts_path(grain: "nth", n: "2"), headers: { "Turbo-Frame" => "cohorts_frame" }
    assert_response :success

    get team_dashboard_schools_path(sort: "signups"), headers: { "Turbo-Frame" => "schools_more" }
    assert_response :success
    assert_select "turbo-frame#schools_more table tbody tr", text: /Lycée Classique d'Abidjan/
  end

  test "a frame whose read fails is replaced by the error of that frame alone" do
    sign_in_as @member
    broken = Object.new
    def broken.method_missing(*) = raise(ActiveRecord::StatementInvalid, "boom")
    def broken.respond_to_missing?(*) = true

    repository = Repositories::Analytics::AarrrReadRepository
    repository.singleton_class.send(:define_method, :new) { |*| broken }
    begin
      get team_dashboard_cohorts_path(grain: "day"), headers: { "Turbo-Frame" => "cohorts_frame" }
    ensure
      repository.singleton_class.send(:remove_method, :new)
    end

    assert_response :internal_server_error
    assert_select "turbo-frame#cohorts_frame [role=alert]", text: /#{Regexp.escape(tl("error.message"))}/
    assert_select "form#aarrr_filters", 0
  end

  test "the cohorts frame reads the grain and ignores an invalid step" do
    seed_activity
    sign_in_as @member

    get team_dashboard_cohorts_path(grain: "day", period: "30d"), headers: { "Turbo-Frame" => "cohorts_frame" }

    assert_response :success
    assert_select "turbo-frame#cohorts_frame:not([src]) table th[scope=col]", minimum: 3
    assert_select "turbo-frame#cohorts_frame a[aria-current=true]", 1
    assert_select "td[aria-label='#{tl("cohorts.not_yet")}']", minimum: 1

    get team_dashboard_cohorts_path(grain: "nth", n: "9999")
    assert_response :success
    assert_select "td", minimum: 1

    get team_dashboard_cohorts_path(grain: %w[x])
    assert_response :success
  end

  test "the schools frame adds pages and sorts" do
    seed_activity
    sign_in_as @member

    get team_dashboard_schools_path(period: "30d", page: "1"), headers: { "Turbo-Frame" => "schools_more" }

    assert_response :success
    assert_select "turbo-frame#schools_more table tbody tr", text: /Lycée Classique d'Abidjan/
    assert_select "turbo-frame#schools_more th a[href*='sort=']"

    get team_dashboard_schools_path(page: "-4", sort: "drop table")
    assert_response :success
  end

  # Couverture (ADR-0024) : les valeurs hors liste valent le défaut, la période « year », l'école et la classe choisies ou inconnues.
  test "the cohorts frame reads the teachers population, the school year, a known school and class, and ignores unknown ones" do
    seed_activity
    sign_in_as @member
    frame = { "Turbo-Frame" => "cohorts_frame" }

    get team_dashboard_cohorts_path(population: "teachers", period: "year", school: @school.public_id, classroom: @classroom.public_id), headers: frame
    assert_response :success

    get team_dashboard_cohorts_path(population: "everyone", period: "century", school: "unknown", classroom: @classroom.public_id), headers: frame
    assert_response :success

    get team_dashboard_cohorts_path(school: @school.public_id, classroom: "unknown", population: %w[teachers]), headers: frame
    assert_response :success
  end
end
