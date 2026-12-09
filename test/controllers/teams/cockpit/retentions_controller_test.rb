require "test_helper"

# Pilotage produit, Lot B (PRD §4 « Rétention », « Droits ») : cohortes hebdomadaires d'inscription, élèves ou enseignants, découpées
# par niveau, source ou établissement ; cellule non atteinte vide, vacances « vac. », courbe de la dernière cohorte complète.
class Teams::Cockpit::RetentionsControllerTest < ActionDispatch::IntegrationTest
  TODAY = Time.zone.local(2026, 12, 9, 10) # la dernière semaine close est celle du 30 nov.
  COHORT = Date.new(2026, 11, 2)

  setup do
    @member = create_team_member
    travel_to TODAY
  end

  def add_student(id, on:, school_id: nil, classroom_id: nil)
    Orm::AnalyticsStudentFact.create!(user_id: id, school_id:, classroom_id:, signed_up_on: on, signed_up_at: on.to_time(:utc) + 8.hours)
  end

  def active(user_id, monday, role: "student") = Orm::AnalyticsWeeklyActive.create!(week_start: monday, user_id:, role:)

  def table = "table[aria-describedby]"

  test "a cohort that has not reached S+6 leaves that cell empty, not 0 percent" do
    add_student(1, on: COHORT)
    add_student(2, on: COHORT)
    active(1, COHORT + 7)
    sign_in_as @member

    get team_dashboard_retention_path

    assert_response :success
    assert_select "tbody tr", 1
    assert_select "tbody tr th[scope=row]", text: "2 nov."
    assert_select "tbody tr td:nth-of-type(2)", text: "50 %" # taille, puis S+1
    assert_select "tbody tr td:nth-of-type(7)", text: ""     # S+6 : 2 nov. + 6 semaines = 14 déc., pas atteinte
    assert_select "tbody tr td:nth-of-type(7)", text: /0\s*%/, count: 0
  end

  test "a holiday week reads « vac. » in the cell" do
    Orm::SchoolHoliday.create!(starts_on: Date.new(2026, 11, 9), ends_on: Date.new(2026, 11, 15), label: "Fictives")
    add_student(1, on: COHORT)
    active(1, COHORT + 7)
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "tbody tr td:nth-of-type(2)", text: "vac."
  end

  test "the Enseignants population counts a teacher active from the weekly aggregate and says since when follow-ups are measured" do
    log_signup(10, at: COHORT + 1, role: "teacher")
    log_signup(11, at: COHORT + 1, role: "teacher")
    active(10, COHORT + 7, role: "teacher")
    sign_in_as @member

    get team_dashboard_retention_path(population: "teachers")

    assert_select "a[aria-current=true]", text: "Enseignants"
    assert_select "tbody tr td:nth-of-type(1)", text: "2"
    assert_select "tbody tr td:nth-of-type(2)", text: "50 %"
    assert_select "main", text: /Suivi et relance mesurés depuis le 9 déc\. 2026/
    assert_select "main", text: /devoir donné, suivi consulté ou relance envoyée/
  end

  test "the Élèves population does not show the teacher measurement note" do
    add_student(1, on: COHORT)
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "a[aria-current=true]", text: "Élèves"
    assert_select "main", text: /Suivi et relance mesurés/, count: 0
  end

  test "the curve shows the last complete cohort, labelled for screen readers" do
    add_student(1, on: Date.new(2026, 10, 12))
    active(1, Date.new(2026, 10, 12) + 42)
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "svg[role=img][aria-label*='12 oct.'] polyline", 1
    assert_select "svg[role=img][aria-label*='100 %']"
  end

  test "without a complete cohort there is no curve" do
    add_student(1, on: COHORT)
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "svg polyline", 0
  end

  test "the split by school gives one table per school, named" do
    school = create_school(name: "Lycée Savane")
    add_student(1, on: COHORT, school_id: school.id)
    add_student(2, on: COHORT)
    sign_in_as @member

    get team_dashboard_retention_path(split: "school")

    assert_select "section h3", text: "Lycée Savane"
    assert_select "section h3", text: "Non renseigné"
    assert_select "tbody tr", 2
  end

  test "only the 6 biggest segments are shown, and the others are counted" do
    8.times { |i| add_student(i + 1, on: COHORT, school_id: create_school(name: "École #{i}").id) }
    sign_in_as @member

    get team_dashboard_retention_path(split: "school")

    assert_select "section h3", 6
    assert_select "main", text: /2 autres découpes ne sont pas affichées/
  end

  test "unknown or malformed parameters fall back to students, all" do
    add_student(1, on: COHORT)
    sign_in_as @member

    [ { population: "nope", split: "nope" }, { population: [ "teachers" ], split: { a: "b" } } ].each do |params|
      get team_dashboard_retention_path(**params)

      assert_response :success
      assert_select "a[aria-current=true]", text: "Élèves"
      assert_select "select#retention_split option[selected][value=all]"
      assert_select "tbody tr", 1
    end
  end

  test "the week picker keeps the population and the split, and the tabs keep the week alone" do
    add_student(1, on: COHORT)
    sign_in_as @member

    get team_dashboard_retention_path(population: "teachers", split: "school", week: "2026-11-23")

    assert_select "form select#cockpit_week option[selected][value='2026-11-23']"
    assert_select "form input[type=hidden][name=population][value=teachers]", 2 # le sélecteur de semaine et celui de découpe
    assert_select "form input[type=hidden][name=split][value=school]", 1
    assert_select "nav[aria-label] a[href*='population']", 0
    assert_select "nav[aria-label] a[href*='split']", 0
    assert_select "nav[aria-label] a[href*='week=2026-11-23']", 4
  end

  test "a population or a split outside the list is not carried by the week picker" do
    add_student(1, on: COHORT)
    sign_in_as @member

    get team_dashboard_retention_path(population: "<script>", split: [ "school" ])

    assert_select "form input[type=hidden][name=population][value=students]", 2
    assert_select "form input[type=hidden][name=split][value=all]", 1
    assert_no_match(/<script>/, response.body)
  end

  test "no signup at all shows the empty state" do
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "main", text: /Pas encore de données sur cette semaine/
    assert_select "table", 0
  end

  test "a school admin and a teacher receive a 404" do
    [ create_school_admin, create_teacher ].each do |user|
      sign_in_as user
      get team_dashboard_retention_path

      assert_response :not_found
      sign_out
    end
  end
end
