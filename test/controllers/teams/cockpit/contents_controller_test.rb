require "test_helper"

# Pilotage produit, vague 2 Lot G (PRD §4 bis « Contenus ») : exercices à corriger (20 séances au moins, moins de 30 % de bonnes réponses
# ou plus de 30 % d'abandon, triés par séances perdues, « Ouvrir » vers l'édition du catalogue, « Voir plus (n) » plafonné à 200),
# trois indicateurs avec la variation en points, couverture « x / y » du programme. Refus et onglets : voir tabs_test.rb.
class Teams::Cockpit::ContentsControllerTest < ActionDispatch::IntegrationTest
  INSIDE = Time.zone.local(2026, 11, 20, 10)    # dans les 30 jours qui finissent le dimanche 6 déc.
  BEFORE = Time.zone.local(2026, 10, 20, 10)    # dans les 30 jours d'avant (8 oct. – 6 nov.)

  setup do
    travel_to Time.zone.local(2026, 12, 9, 10)
    @member = create_team_member
    @student = create_student
  end

  def sessions(exercise, completed: 0, abandoned: 0, at: INSIDE, score: 80, answered: 10, correct: 8)
    completed.times do
      Orm::ExerciseSession.create!(student: @student, exercise:, status: "completed", question_count: 10, answered_count: answered, correct_count: correct,
                                   progress_percent: 100, score_percent: score, started_at: at, completed_at: at)
    end
    abandoned.times { Orm::ExerciseSession.create!(student: @student, exercise:, status: "abandoned", question_count: 10, started_at: at) }
  end

  def stub_ceiling(value)
    controller = Teams::Cockpit::ContentsController
    original = controller::MAX_ROWS
    controller.send(:remove_const, :MAX_ROWS)
    controller.const_set(:MAX_ROWS, value)
    yield
  ensure
    controller.send(:remove_const, :MAX_ROWS)
    controller.const_set(:MAX_ROWS, original)
  end

  test "the controller is a child of the Cockpit tabs controller" do
    assert_equal Teams::Cockpit::BaseController, Teams::Cockpit::ContentsController.superclass
  end

  test "the team opens the tab: title, current tab, empty state while no session was closed" do
    sign_in_as @member

    get team_dashboard_contents_path

    assert_response :success
    assert_select "main h1", "Contenus"
    assert_select "title", /Contenus/
    assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page]", text: "Contenus"
    assert_select "main", text: /Pas encore de données sur cette semaine/
    assert_select "[data-kpi]", count: 0
  end

  test "a direction, a teacher and a student receive a 404, a visitor is sent to log in" do
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_in_as user
      get team_dashboard_contents_path

      assert_response :not_found, user.role
      sign_out
    end
    get team_dashboard_contents_path

    assert_redirected_to new_session_path
  end

  test "an exercise done 19 times is absent from « À corriger », done 20 times it is listed with an « Ouvrir » to its edition" do
    few = create_exercise(title: "Dix-neuf séances")
    enough = create_exercise(title: "Vingt séances")
    sessions(few, abandoned: 19)
    sessions(enough, abandoned: 20)
    sign_in_as @member

    get team_dashboard_contents_path

    assert_response :success
    assert_select "section[aria-labelledby=weak_title] li", count: 1
    assert_select "section[aria-labelledby=weak_title] li", text: /Vingt séances/
    assert_select "section[aria-labelledby=weak_title] li", text: /100\s%\sd'abandon sur 20 séances\s·\s20 séances perdues/
    assert_select "section[aria-labelledby=weak_title] a[href='#{text_teams_exercise_path(enough.public_id)}'][data-turbo-frame=modal]", text: "Ouvrir"
    assert_select "section[aria-labelledby=weak_title] li", text: /Dix-neuf/, count: 0
  end

  test "exactly 30 percent of abandonment or of correct answers is not listed" do
    border = create_exercise(title: "Pile 30 pour cent")
    sessions(border, completed: 14, abandoned: 6, answered: 10, correct: 3)
    sign_in_as @member

    get team_dashboard_contents_path

    assert_select "section[aria-labelledby=weak_title] li", count: 0
    assert_select "section[aria-labelledby=weak_title]", text: /Aucun exercice à corriger/
  end

  test "rows are sorted by lost sessions; three are shown then « Voir plus (n) » lists them all" do
    [ [ "A", 20 ], [ "B", 25 ], [ "C", 22 ], [ "D", 21 ], [ "E", 24 ] ].each { |title, lost| sessions(create_exercise(title:), abandoned: lost) }
    sign_in_as @member

    get team_dashboard_contents_path

    assert_select "section[aria-labelledby=weak_title] li", count: 3
    assert_equal %w[B E C], css_select("section[aria-labelledby=weak_title] li p.text-ink").map { it.text.strip }
    assert_select "a[href='#{team_dashboard_contents_path(week: '2026-11-30', more: 1)}']", text: "Voir plus (2)"

    get team_dashboard_contents_path(week: "2026-11-30", more: 1)

    assert_select "section[aria-labelledby=weak_title] li", count: 5
    assert_select "a", text: /Voir plus/, count: 0
  end

  test "« Voir plus » stops at the ceiling and says it" do
    3.times { |index| sessions(create_exercise(title: "Exercice #{index}"), abandoned: 20) }
    sign_in_as @member

    stub_ceiling(2) { get team_dashboard_contents_path(more: 1) }

    assert_select "section[aria-labelledby=weak_title] li", count: 2
    assert_select "section[aria-labelledby=weak_title]", text: /Les 2 premiers exercices sur 3/
  end

  test "no « Les 200 premiers » note when everything fits under the ceiling" do
    sessions(create_exercise, abandoned: 20)
    sign_in_as @member

    get team_dashboard_contents_path(more: 1)

    assert_select "section[aria-labelledby=weak_title]", text: /premiers exercices/, count: 0
  end

  test "the three indicators and the variation in points against the previous 30 days" do
    done = create_exercise
    sessions(done, completed: 16, abandoned: 4) # 20 % d'abandon sur 20 séances
    sessions(done, completed: 18, abandoned: 2, at: BEFORE) # 10 % d'abandon avant
    create_course # une leçon publiée sans aucun exercice fait
    sign_in_as @member

    get team_dashboard_contents_path

    assert_select "[data-kpi=enough] [data-value]", text: "1"
    assert_select "[data-kpi=abandonment] [data-value]", text: "20 %"
    assert_select "[data-kpi=abandonment]", text: /↑ \+10 pts vs 30 j précédents/
    assert_select "[data-kpi=lessons] [data-value]", text: "1"
  end

  test "the variation is a dash when the previous 30 days have no closed session" do
    sessions(create_exercise, completed: 20)
    sign_in_as @member

    get team_dashboard_contents_path

    assert_select "[data-kpi=abandonment] [data-value]", text: "0 %"
    assert_select "[data-kpi=abandonment]", text: /—/
  end

  test "the coverage table lists levels and materials, « x / y » and a dash for an absent material" do
    level = create_level(name: "3ème", position: 3)
    other = create_level(name: "Tle", position: 4)
    maths = create_material(name: "Mathématiques", shortname: "Maths")
    svt = create_material(name: "SVT", shortname: "SVT")
    practised = create_course(level:, material: maths)
    create_course(level:, material: maths)
    create_course(level:, material: svt)
    create_course(level: other, material: maths)
    sessions(create_exercise(course: practised, lesson_wide: true), completed: 2)
    sign_in_as @member

    get team_dashboard_contents_path

    assert_select "section[aria-labelledby=coverage_title] table caption.sr-only"
    assert_select "section[aria-labelledby=coverage_title] thead th", text: "Maths"
    assert_select "section[aria-labelledby=coverage_title] tbody tr:nth-of-type(1) th[scope=row]", text: "3ème"
    assert_select "section[aria-labelledby=coverage_title] tbody tr:nth-of-type(1) td", text: "1 / 2"
    assert_select "section[aria-labelledby=coverage_title] tbody tr:nth-of-type(1) td", text: "0 / 1"
    assert_select "section[aria-labelledby=coverage_title] tbody tr:nth-of-type(2) td", text: "—"
  end

  test "the period of the tab follows the chosen week" do
    sessions(create_exercise, abandoned: 20, at: Time.zone.local(2026, 10, 20, 10))
    sign_in_as @member

    get team_dashboard_contents_path(week: "2026-11-02") # 30 jours jusqu'au 8 nov. : du 10 oct. au 8 nov.

    assert_select "main", text: /30 derniers jours, du 10 oct\. au 8 nov\./
    assert_select "section[aria-labelledby=weak_title] li", count: 1
  end

  test "each page reads the data in a bounded number of queries" do
    5.times { sessions(create_exercise, abandoned: 20) }
    sign_in_as @member
    get team_dashboard_contents_path # chauffe la session

    queries = []
    counter = ->(*, payload) { queries << payload[:sql] unless payload[:name] == "SCHEMA" || payload[:cached] }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get team_dashboard_contents_path }
    stats = queries.grep(/exercise_sessions/)

    assert_operator stats.size, :<=, 6, stats.join("\n")
  end
end
