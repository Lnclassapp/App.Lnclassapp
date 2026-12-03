require "test_helper"

# Chantier dashboard-aarrr, Lot G (UDR-XXXX tableau de bord AARRR) : l'écran de l'équipe à /teams/dashboard, lu par le port
# AarrrReadPort ; l'équipe seule (tout autre compte reçoit 404) ; /teams/growth redirige avec la période.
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
      assert_select "h1", text: tl("show.title")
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

  test "the figures read 30 % and « 3 sur 10 » on the retention tile for a cohort of ten with three active on day 7" do
    cohort_day = today - 20
    10.times do |index|
      student = create_student(classroom: @classroom)
      log_signup(student.id, at: cohort_day, school_id: @school.id, classroom_id: @classroom.id)
      log_active_day(student.id, on: cohort_day + 7, school_id: @school.id, classroom_id: @classroom.id) if index < 3
    end
    sign_in_as @member

    get team_dashboard_path(period: "90d")

    assert_response :success
    tile = css_select("#tile_retention").text.squish
    assert_includes tile, "30 %"
    assert_includes tile, "3 sur 10"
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

  test "the figures: five tiles, the funnel with « Actifs de J8 à J14 », the table of schools, the sources" do
    seed_activity
    sign_in_as @member

    get team_dashboard_path

    assert_response :success
    assert_select "turbo-frame#aarrr_content[aria-live=polite][aria-busy=false]"
    assert_select "form#aarrr_filters[data-turbo-frame=aarrr_content]"
    %w[acquisition activation retention referral revenue].each { assert_select "#tile_#{it}" }
    assert_select "#tile_acquisition", text: /3/
    assert_select "#tile_acquisition", text: /#{I18n.t("analytics.shared.sources.ecole")} 2/
    assert_select "#tile_activation", text: /3 sur 3/
    assert_select "#funnel ol li", 6
    assert_select "#funnel ol li", text: /Actifs de J8 à J14/
    assert_select "#funnel meter", 6
    assert_select "#funnel li a[href*='step=signups'][data-turbo-frame=funnel_by_class]"
    assert_select "turbo-frame#cohorts_frame[loading=lazy][src*='#{team_dashboard_cohorts_path}']"
    assert_select "#schools table caption.sr-only"
    assert_select "#schools", text: /#{Regexp.escape(tl("schools.note"))}/
  end

  test "a design check: no style attribute, no literal colour, no green, amber or red" do
    seed_activity
    sign_in_as @member

    get team_dashboard_path
    markup = css_select("turbo-frame#aarrr_content").to_s

    assert_no_match(/\sstyle=/, markup)
    assert_no_match(/#[0-9a-fA-F]{3,8}\b/, markup)
    assert_no_match(/(?:bg|text|border|ring|from|to)-(?:green|emerald|lime|amber|yellow|orange|red|rose|error|success|warning)/, markup)
  end

  test "a period without data says so: dashes in the tiles, the empty sentence instead of the funnel" do
    sign_in_as @member

    get team_dashboard_path(period: "7d")

    assert_response :success
    assert_select "#tile_acquisition", text: /#{Regexp.escape(I18n.t("analytics.shared.no_data"))}/
    assert_select "#tile_acquisition", text: /—/
    assert_select "#funnel ol", 0
    assert_select "#funnel", text: /#{Regexp.escape(I18n.t("analytics.shared.no_data"))}/
  end

  test "the filters: period, population, school and classroom are read from the address; unknown values fall back" do
    seed_activity
    sign_in_as @member

    get team_dashboard_path(period: "90d", population: "teachers", school: @school.public_id, classroom: @classroom.public_id)

    assert_response :success
    assert_select "select[name=period] option[selected][value='90d']"
    assert_select "select[name=population] option[selected][value=teachers]"
    assert_select "select[name=school] option[selected][value='#{@school.public_id}']"
    assert_select "select[name=classroom]:not([disabled]) option[selected][value='#{@classroom.public_id}']"
    assert_select "#tile_activation", text: /14/

    get team_dashboard_path(period: %w[x], population: { a: 1 }, school: "nope", classroom: @classroom.public_id)

    assert_response :success
    assert_select "select[name=period] option[selected][value='30d']"
    assert_select "select[name=population] option[selected][value=students]"
    assert_select "select[name=classroom][disabled]"
  end

  test "a step of the funnel fills the frame funnel_by_class with the classes" do
    seed_activity
    sign_in_as @member

    get team_dashboard_path(step: "signups"), headers: { "Turbo-Frame" => "funnel_by_class" }

    assert_response :success
    assert_select "turbo-frame#funnel_by_class table tbody tr", text: /Tle D 1/
    assert_select "turbo-frame#funnel_by_class table caption.sr-only"
  end

  test "a step of the funnel filtered by school and classroom keeps the classes of that classroom" do
    seed_activity
    sign_in_as @member

    get team_dashboard_path(step: "signups", school: @school.public_id, classroom: @classroom.public_id),
        headers: { "Turbo-Frame" => "funnel_by_class" }

    assert_response :success
    assert_select "turbo-frame#funnel_by_class table tbody tr", text: /Tle D 1/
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

  test "a read that fails shows the error with a retry link, the page stays usable" do
    sign_in_as @member
    broken = Object.new
    def broken.method_missing(*) = raise(ActiveRecord::StatementInvalid, "boom")
    def broken.respond_to_missing?(*) = true

    repository = Repositories::Analytics::AarrrReadRepository
    repository.singleton_class.send(:define_method, :new) { |*| broken }
    begin
      get team_dashboard_path
    ensure
      repository.singleton_class.send(:remove_method, :new)
    end

    assert_response :internal_server_error
    assert_select "h1", text: tl("show.title")
    assert_select "turbo-frame#aarrr_content [role=alert]", text: /#{Regexp.escape(tl("error.message"))}/
    assert_select "turbo-frame#aarrr_content a", text: tl("error.retry")
    assert_select "form#aarrr_filters"
  end
end
