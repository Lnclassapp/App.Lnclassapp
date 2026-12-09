require "test_helper"

# UDR accueil direction (§3.1 à §3.5) : l'accueil de la direction lit l'adoption de ses enseignants, trois chiffres, des lignes
# de niveau et des alertes de classe, sur les 7 derniers jours glissants. Ses effectifs reprennent les définitions de
# « Travail des élèves » (ADR-0065) et de la page « Enseignants » ; le nombre de requêtes est fixe.
class Queries::School::DirectionHomeQueryTest < ActiveSupport::TestCase
  Query = Queries::School::DirectionHomeQuery
  Alert = Entities::School::DirectionAlerts::Alert
  NOON = Time.zone.local(2026, 12, 9, 12)

  setup do
    travel_to(NOON)
    @today = NOON.to_date
    @school = create_school(name: "Lycée Moderne de Cocody", school_type: "private")
    @sixth = create_level(name: "6ème", position: 1)
    @fifth = create_level(name: "5ème", position: 2)
    @third = create_level(name: "3ème", position: 4)
    @final = create_level(name: "Tle", position: 7)
    @teacher = create_teacher(school: @school, first_name: "Yao", last_name: "Kouassi")
    @exercise = create_exercise
  end

  # Les définitions se lisent en direct ; le cache de 5 minutes a ses propres tests, plus bas.
  def home(school: @school, cache: ActiveSupport::Cache::NullStore.new, **) = Query.new(cache:).call(school_id: school.id, **)

  def classroom(name, level: @third, school: @school, taught: true, **)
    create_classroom(school:, level:, name:, **).tap do |klass|
      Orm::TeacherClassroom.create!(teacher: @teacher, classroom: klass) if taught
    end
  end

  # Un devoir donné il y a `days_ago` jours, sur le compte de l'enseignant (l'événement du journal en fait l'adoption).
  def assignment(klass, days_ago = 0, by: @teacher)
    create_assignment(classroom: klass, by:, assigned_at: NOON - days_ago.days)
  end

  def give(teacher, days_ago, school: @school)
    log_event("assignment_created", at: NOON - days_ago.days, user_id: teacher.id, role: "teacher", school_id: school.id)
  end

  def submit(student, assignment, completed_days_ago: 0)
    create_exercise_session(student:, exercise: @exercise, status: "completed", score_percent: 50, classroom_assignment_id: assignment.id,
                            completed_at: NOON - completed_days_ago.days)
  end

  # Students of a classroom, each handing in the first `handed` assignments given this week.
  def fill(klass, students:, assignments:, handed: [])
    given = Array.new(assignments) { assignment(klass) }
    Array.new(students) { |index| create_student(classroom: klass).tap { |student| given.first(handed.fetch(index, 0)).each { submit(student, it) } } }
  end

  test "the card names the school, its type and year, and the window of the 7 last days" do
    found = home

    assert_equal [ "Lycée Moderne de Cocody", "private", true, Entities::Classroom::SchoolYear.current(Date.current) ],
                 found.to_h.values_at(:school_name, :school_type, :school_active, :school_year)
    assert_equal [ Date.new(2026, 12, 3), Date.new(2026, 12, 9) ], [ found.window.current.from, found.window.current.to ]
  end

  test "classrooms count the active ones of the year; elsewhere, other years, archived, another school never count" do
    classroom("3ème 1")
    classroom("6ème 1", level: @sixth)
    classroom("3ème 9", status: "archived")
    classroom("3ème 8", school_year: "2020-2021")
    classroom("Tle D 1", level: @final, school: create_school)

    assert_equal 2, home.figures.classrooms
  end

  # --- Adoption (§3.2)

  test "adoption counts the teachers of the « Enseignants » page who gave an assignment in the 7 days: N out of M" do
    give(@teacher, 0)
    given_long_ago = create_teacher(school: @school, first_name: "Awa", last_name: "Koné")
    give(given_long_ago, 8)
    create_teacher(school: @school, first_name: "Koffi", last_name: "Zadi")
    create_teacher(school: @school, last_name: "Anonyme").update!(anonymized_at: Time.current)
    create_teacher(school: create_school, last_name: "Ailleurs")

    adoption = home.adoption

    assert_equal [ 1, 3 ], [ adoption.adopted, adoption.total ]
    assert_equal Queries::School::SchoolTeachersQuery.new.call(school_id: @school.id).teachers.size, adoption.total
  end

  test "an assignment given on the first day of the window counts; one the day before does not" do
    first_day = create_teacher(school: @school, first_name: "Awa", classrooms: [ classroom("3ème 1", taught: false) ])
    before = create_teacher(school: @school, first_name: "Koffi", classrooms: [ classroom("3ème 2", taught: false) ])
    give(first_day, 6)
    give(before, 7)

    assert_equal 1, home.adoption.adopted
    assert_equal [ [ :inactive, "Koffi" ], [ :without_classroom, "Yao" ] ], home.adoption.nudges.map { [ it.kind, it.teacher.first_name ] }
  end

  test "an assignment of a teacher in another school, or recorded without this school, is not an adoption here" do
    shared = create_teacher(school: @school, first_name: "Awa")
    other = create_school
    Orm::TeacherSchool.create!(teacher: shared, school: other)
    give(shared, 1, school: other)
    log_event("assignment_created", at: NOON, user_id: shared.id, role: "teacher", school_id: nil)

    assert_equal 0, home.adoption.adopted
  end

  test "an idle teacher with a classroom of this school is nudged with the gap since the last assignment, the oldest first" do
    classroom("3ème 1")
    give(@teacher, 21)
    awa = create_teacher(school: @school, first_name: "Awa", last_name: "Koné", classrooms: [ classroom("3ème 2", taught: false) ])

    nudges = home.adoption.nudges

    assert_equal [ [ :inactive, "Awa", Entities::School::TeacherAdoption::Gap.new(unit: :never, count: nil) ],
                   [ :inactive, "Yao", Entities::School::TeacherAdoption::Gap.new(unit: :weeks, count: 3) ] ],
                 nudges.map { [ it.kind, it.teacher.first_name, it.gap ] }
    assert_equal [ awa.public_id, 1 ], [ nudges.first.teacher.public_id, nudges.first.teacher.classrooms_count ]
  end

  test "a teacher with no active classroom of the year in this school is « without classroom », even with an archived one" do
    awa = create_teacher(school: @school, first_name: "Awa", last_name: "Koné")
    Orm::TeacherClassroom.create!(teacher: awa, classroom: classroom("3ème 9", status: "archived", taught: false))

    nudge = home.adoption.nudges.find { it.teacher.first_name == "Awa" }

    assert_equal [ :without_classroom, "Awa", nil, 0 ], [ nudge.kind, nudge.teacher.first_name, nudge.gap, nudge.teacher.classrooms_count ]
  end

  test "a teacher shared with another school counts only the classrooms of this school" do
    mine = classroom("3ème 1")
    shared = create_teacher(school: @school, first_name: "Awa", classrooms: [ mine ])
    other = create_school
    Orm::TeacherSchool.create!(teacher: shared, school: other)
    Orm::TeacherClassroom.create!(teacher: shared, classroom: classroom("Tle D 1", level: @final, school: other, taught: false))

    teacher = home.adoption.nudges.find { it.teacher.first_name == "Awa" }.teacher

    assert_equal 1, teacher.classrooms_count
  end

  test "the nudge carries the material label and the day the teacher joined" do
    material = create_material(name: "Mathématiques")
    awa = create_teacher(school: @school, first_name: "Awa", material:)
    Orm::TeacherSchool.where(teacher: awa, school: @school).update_all(created_at: Time.zone.local(2026, 10, 2))

    teacher = home.adoption.nudges.find { it.teacher.first_name == "Awa" }.teacher

    assert_equal [ "Mathématiques", Date.new(2026, 10, 2) ], [ teacher.material, teacher.joined_on ]
  end

  test "a school without teacher has 0 on 0 and nothing to nudge" do
    Orm::TeacherSchool.where(school: @school).delete_all

    assert_equal [ 0, 0, [] ], home.adoption.to_h.values_at(:adopted, :total, :nudges)
  end

  # --- Trois chiffres (§3.3)

  test "students who worked: present students with a completed exercise in the window, out of the present students, once each" do
    first = classroom("3ème 1")
    second = classroom("3ème 2")
    both = create_student(classroom: first)
    Orm::ClassroomStudent.create!(joined_via: "standard", classroom: second, student: both, primary: false, joined_at: Time.current)
    worked = create_student(classroom: second)
    create_student(classroom: second)
    gone = create_student(classroom: second)
    Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)
    anonymous = create_student(classroom: second, anonymized_at: Time.current)
    [ both, both, worked, gone, anonymous ].each { create_exercise_session(student: it, exercise: @exercise, status: "completed", completed_at: NOON - 2.days) }
    create_exercise_session(student: create_student(classroom: second), exercise: @exercise, status: "completed", completed_at: NOON - 8.days)
    create_exercise_session(student: create_student(classroom: second), exercise: @exercise, status: "started")

    assert_equal Query::Ratio.new(done: 2, total: 5), home.figures.students_worked
  end

  test "a student enrolled in two schools who hands in an assignment of school B has not worked for school A" do
    other = create_school(name: "Lycée Classique d'Abidjan")
    mine = classroom("3ème 1")
    theirs = classroom("3ème B", school: other, taught: false)
    student = create_student(classroom: mine)
    Orm::ClassroomStudent.create!(joined_via: "standard", classroom: theirs, student:, primary: false, joined_at: Time.current)
    submit(student, create_assignment(classroom: theirs, by: create_teacher(school: other), assigned_at: NOON - 1.day), completed_days_ago: 1)

    assert_equal [ 0, 0 ], Queries::School::DirectionWindowQuery.new.students_worked(
      school_id: @school.id, school_year: Entities::Classroom::SchoolYear.current(Date.current), window: Entities::School::AdoptionWindow.ending(@today)
    )
    assert_equal Query::Ratio.new(done: 0, total: 1), home.figures.students_worked
    assert_equal Query::Ratio.new(done: 1, total: 1), home(school: other).figures.students_worked
  end

  test "the change in students who worked is in students, against the 7 days before; absent without anyone before" do
    klass = classroom("3ème 1")
    students = Array.new(5) { create_student(classroom: klass) }
    finish = ->(student, days_ago) { create_exercise_session(student:, exercise: @exercise, status: "completed", completed_at: NOON - days_ago.days) }
    students.first(4).each { finish.(it, 1) }
    assert_nil home.figures.worked_change, "nobody worked in the previous week"

    students.first(1).each { finish.(it, 10) }
    assert_equal 3, home.figures.worked_change

    students.drop(1).first(3).each { finish.(it, 9) }
    assert_equal 0, home.figures.worked_change

    finish.(students.last, 9)
    assert_equal(-1, home.figures.worked_change)
  end

  test "assignments of the window count what was handed in over what was expected: present students × assignments given" do
    fill(classroom("3ème 1"), students: 2, assignments: 2, handed: [ 2, 1 ])
    old = assignment(classroom("3ème 2"), 8)
    student = create_student(classroom: old.classroom)
    submit(student, old)
    gone = fill(classroom("6ème 1", level: @sixth), students: 2, assignments: 1, handed: [ 1, 1 ]).last
    Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)

    assert_equal Query::Ratio.new(done: 4, total: 5), home.figures.submitted
  end

  test "a hand-in counts once per (assignment, student), whatever the number of sessions" do
    klass = classroom("3ème 1")
    given = assignment(klass)
    student = create_student(classroom: klass)
    2.times { submit(student, given) }

    assert_equal Query::Ratio.new(done: 1, total: 1), home.figures.submitted
  end

  test "no assignment in the window gives a ratio of 0 out of 0, which the screen writes as a dash" do
    classroom("3ème 1")

    assert_equal Query::Ratio.new(done: 0, total: 0), home.figures.submitted
  end

  # --- Niveaux (§3.4)

  test "one line per level with an active classroom of the year, by level position, series together, with the week's work" do
    classroom("Tle D 1", level: @final, series: create_series(name: "D"))
    classroom("Tle C 1", level: @final, series: create_series(name: "C"))
    classroom("3ème 1")
    classroom("6ème 1", level: @sixth)
    classroom("5ème 1", level: @fifth, status: "archived")
    classroom("5ème 2", level: @fifth, school: create_school)

    assert_equal [ Query::LevelRow.new(slug: "6eme", name: "6ème", classrooms_count: 1, submitted: 0, expected: 0, weakest: false),
                   Query::LevelRow.new(slug: "3eme", name: "3ème", classrooms_count: 1, submitted: 0, expected: 0, weakest: false),
                   Query::LevelRow.new(slug: "tle", name: "Tle", classrooms_count: 2, submitted: 0, expected: 0, weakest: false) ],
                 home.levels
  end

  test "a level sums its classrooms: Σ handed in on Σ expected, not the mean of their rates" do
    fill(classroom("3ème 1"), students: 2, assignments: 2, handed: [ 2, 1 ])
    fill(classroom("3ème 2"), students: 2, assignments: 1, handed: [ 1 ])
    fill(classroom("3ème 3"), students: 0, assignments: 3)
    fill(classroom("3ème 4"), students: 4, assignments: 0)

    level = home.levels.sole

    assert_equal [ 4, 4, 6 ], [ level.classrooms_count, level.submitted, level.expected ]
  end

  test "only the weakest level, when two can be compared, is flagged for its detail" do
    fill(classroom("6ème 1", level: @sixth), students: 2, assignments: 1, handed: [ 1, 1 ])
    fill(classroom("3ème 1"), students: 2, assignments: 1, handed: [ 1 ])
    fill(classroom("Tle D 1", level: @final), students: 1, assignments: 0)

    assert_equal [ [ "6eme", false ], [ "3eme", true ], [ "tle", false ] ], home.levels.map { [ it.slug, it.weakest ] }
  end

  # --- Alertes (§3.5)

  test "the alerts read the classrooms in order (level, then name): without teacher, without students, idle" do
    fill(classroom("6ème 2", level: @sixth, taught: false), students: 1, assignments: 0)
    classroom("3ème 3")
    fill(classroom("3ème 2"), students: 3, assignments: 0)
    fill(classroom("3ème 1"), students: 3, assignments: 1)

    found = home.alerts

    assert_equal %i[without_teacher without_students idle_classrooms], found.map(&:kind)
    assert_equal [ [ "6ème 2" ], [ "3ème 3" ], [ "6ème 2", "3ème 2" ] ], found.map(&:names)
    assert_equal [ "6eme", "3eme", "6eme" ], found.map { it.lead.level_slug }
  end

  test "an assignment given 7 days ago still makes a classroom idle; 6 days ago, it does not" do
    fill(classroom("3ème 1"), students: 1, assignments: 0)
    assignment(classroom("3ème 2"), 7)
    create_student(classroom: Orm::Classroom.find_by!(name: "3ème 2"))
    fresh = classroom("3ème 3")
    assignment(fresh, 6)
    create_student(classroom: fresh)

    assert_equal [ "3ème 1", "3ème 2" ], home.alerts.find { it.kind == :idle_classrooms }.names
  end

  test "a classroom taught only by an anonymized teacher, or by a teacher of another classroom, has no teacher" do
    fill(classroom("3ème 1"), students: 1, assignments: 1)
    fill(classroom("3ème 2", taught: false), students: 1, assignments: 1)
    alone = classroom("3ème 3", taught: false)
    fill(alone, students: 1, assignments: 1)
    create_teacher(school: @school, classrooms: [ alone ]).update!(anonymized_at: Time.current)

    assert_equal [ "3ème 2", "3ème 3" ], home.alerts.find { it.kind == :without_teacher }.names
  end

  test "an inactive school, or one still in draft, alerts first; an active one does not" do
    { "inactive" => false, "draft" => false, "active" => true }.each do |status, active|
      @school.update!(status:)

      found = home

      assert_equal active, found.school_active, status
      assert_equal active, found.alerts.none? { it.kind == :inactive }, status
    end
  end

  test "another school's figures, adoption, alerts and levels never show" do
    other = create_school(name: "Lycée Classique d'Abidjan", status: "inactive")
    fill(classroom("Tle D 9", level: @final, school: other, taught: false), students: 2, assignments: 1)
    create_teacher(school: other)

    found = home

    assert_equal [ 0, [], [], 1 ], [ found.figures.classrooms, found.levels, found.alerts, found.adoption.total ]
    assert_equal "Lycée Classique d'Abidjan", home(school: other).school_name
  end

  test "by default the window ends today in Abidjan" do
    assert_equal Date.new(2026, 12, 9), Query.new(cache: ActiveSupport::Cache::NullStore.new).call(school_id: @school.id).window.current.to
  end

  test "the home does not read the medals" do
    queries = []
    callback = ->(*, payload) { queries << payload[:sql] }
    ActiveSupport::Notifications.subscribed(callback, "sql.active_record") { home }

    assert queries.none? { it.include?("exercise_badges") }
  end

  test "the number of queries does not follow the number of classrooms or teachers, and stays within 16" do
    build = lambda do |count|
      count.times do |index|
        klass = classroom("C#{factory_sequence}", level: index.even? ? @third : @sixth, taught: index.odd?)
        fill(klass, students: 2, assignments: 1, handed: [ 1 ])
        create_teacher(school: @school, classrooms: [ klass ])
      end
    end
    build.call(1)
    small = count_queries { home }
    build.call(3)

    assert_equal small, count_queries { home }
    assert_operator small, :<=, 16
  end

  # ADR-0065, amendement du 2026-10-04 : l'accueil garde ses chiffres 5 minutes par établissement et par année scolaire.
  test "the home gives the same figures cold, warm and without a cache" do
    fill(classroom("3ème 1"), students: 2, assignments: 1, handed: [ 1 ])
    cache = ActiveSupport::Cache::MemoryStore.new
    live = home

    assert_equal live, home(cache:), "cold entry"
    assert_equal live, home(cache:), "warm entry"
  end

  test "a second read within 5 minutes runs no query; the figures are late at 4 min 59 s, fresh at 5 min 01 s" do
    fill(classroom("3ème 1"), students: 2, assignments: 1, handed: [ 1 ])
    cache = ActiveSupport::Cache::MemoryStore.new
    # The cache counts its 5 minutes from the write: the clock is frozen at noon, and the key holds the day, so a run at 23:56
    # never crosses midnight (chantier tests-instables-cache-direction).
    home(cache:)

    assert_equal 0, count_queries { home(cache:) }

    fill(classroom("3ème 2"), students: 1, assignments: 0)
    travel_to(NOON + 4.minutes + 59.seconds) { assert_equal 1, home(cache:).figures.classrooms }
    travel_to(NOON + 5.minutes + 1.second) { assert_equal 2, home(cache:).figures.classrooms }
  end

  test "two schools never share an entry" do
    other = create_school(name: "Lycée Classique d'Abidjan")
    classroom("3ème 1")
    cache = ActiveSupport::Cache::MemoryStore.new

    assert_equal "Lycée Moderne de Cocody", home(cache:).school_name
    assert_equal [ "Lycée Classique d'Abidjan", 0 ], home(school: other, cache:).then { [ it.school_name, it.figures.classrooms ] }
  end

  test "by default, the home reads through Rails.cache" do
    classroom("3ème 1")
    Query.new.call(school_id: @school.id)

    assert_equal 0, count_queries { Query.new.call(school_id: @school.id) }
  end

  private

  def count_queries(&)
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
    count
  end
end
