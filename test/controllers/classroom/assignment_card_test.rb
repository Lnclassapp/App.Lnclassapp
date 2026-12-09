require "test_helper"

# ux-assignation-enseignant, lot D : sur la carte de l'exercice, l'enseignant assigne en un appui, à la date de la prochaine séance
# écrite sous le bouton avant l'appui ; le toast « Annuler » retire l'assignation tout juste créée ; sans jours, le panneau des jours ;
# hors classe, la liste des classes. Création et retrait sont ceux de `classroom/assignments` (aucune route nouvelle).
class Classroom::AssignmentCardTest < ActionDispatch::IntegrationTest
  setup do
    travel_to Time.zone.local(2026, 10, 5, 10) # un lundi
    @course = create_course(name: "Thalès")
    @notion = create_essential(course: @course, name: "Réciproque", position: 1)
    @exercise = create_exercise(essential: @notion, title: "Exercice notion")
    @classroom = create_classroom(name: "3e 1", level: @course.level, series: @course.series)
    @teacher = create_teacher(material: @course.material, classrooms: [ @classroom ])
    @sheet = "notion-#{@notion.slug}"
    @subject = create_subject(course: @course, title: "Sujet 1", notions: "Thalès")
    @devoir = create_exercise(subject: @subject, course: @course, title: "Devoir 1", position: 40)
    @devoir_sheet = "sujet-#{@subject.position}"
  end

  def unit(classroom = @classroom, exercise = @exercise) = "#assignment_#{classroom.public_id}_Exercise_#{exercise.public_id}"
  def create_path(classroom = @classroom) = classroom_assignments_path(classroom.public_id)
  def assignment(exercise = @exercise) = Orm::ClassroomAssignment.find_by(assignable_type: "Exercise", assignable_id: exercise.id)

  def know_days(classroom = @classroom, weekdays: [ 1, 4 ])
    Repositories::Classroom::SessionDaysRepository.new.replace(teacher_id: @teacher.id, classroom_id: classroom.id, weekdays:, at: Time.current)
  end

  def toast = css_select("turbo-stream[action=append][target=toasts] template").last

  test "in a class, one press assigns for the date written under the button before the press, no confirmation" do
    know_days
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select "#{unit} form[action=?]", create_path do
      assert_select "button", text: /Assigner/
      assert_select "small", text: "pour jeu. 8 oct."
    end
    assert_select "[data-batch-choice], #sheet-batch-bar, .ps-btn--choose", 0

    post create_path, params: { assignment: { assignable_type: "Exercise", assignable_key: @exercise.public_id }, card: "1" }, as: :turbo_stream

    assert_response :success
    assert_equal Date.new(2026, 10, 8), assignment.due_on
    assert_select "turbo-stream[action=refresh]"
    assert_includes toast.text.squish, "Assigné à la 3e 1 · pour jeu. 8 oct."
    assert_includes toast.to_s, archive_assignment_path(assignment.public_id)
  end

  test "once assigned the pill is full with the saved date and the existing removal" do
    know_days
    create_assignment(classroom: @classroom, assignable: @exercise, by: @teacher, due_on: Date.new(2026, 10, 8))
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select "#{unit} .ps-xcard-up--on", text: /Assigné/ do
      assert_select "small", text: "pour jeu. 8 oct."
    end
    assert_select "#{unit} form[action=?] button[aria-label]", archive_assignment_path(assignment.public_id)
    assert_select "#{unit} form[action=?]", create_path, 0
  end

  test "« Annuler » withdraws the assignment just created" do
    know_days
    sign_in_as @teacher
    post create_path, params: { assignment: { assignable_type: "Exercise", assignable_key: @exercise.public_id }, card: "1" }, as: :turbo_stream
    href = css_select("turbo-stream[action=append][target=toasts] form").last["action"]

    patch href, as: :turbo_stream

    assert_response :success
    assert_equal "archived", Orm::ClassroomAssignment.find_by!(assignable_id: @exercise.id).status
    assert_select "turbo-stream[action=refresh]"
  end

  test "a second press on « Assigner » is refused with an error toast, nothing refreshed" do
    know_days
    sign_in_as @teacher
    params = { assignment: { assignable_type: "Exercise", assignable_key: @exercise.public_id }, card: "1" }
    post create_path, params:, as: :turbo_stream

    post create_path, params:, as: :turbo_stream

    assert_response :unprocessable_content
    assert toast, "un toast d'erreur"
    assert_select "turbo-stream[action=refresh]", 0
    assert_equal 1, Orm::ClassroomAssignment.where(assignable_id: @exercise.id).count
  end

  test "a second « Annuler » is refused with an error toast, nothing refreshed" do
    know_days
    sign_in_as @teacher
    post create_path, params: { assignment: { assignable_type: "Exercise", assignable_key: @exercise.public_id }, card: "1" }, as: :turbo_stream
    href = css_select("turbo-stream[action=append][target=toasts] form").last["action"]
    patch href, as: :turbo_stream

    patch href, as: :turbo_stream

    assert_response :unprocessable_content
    assert toast, "un toast d'erreur"
    assert_select "turbo-stream[action=refresh]", 0
  end

  test "the date displayed is the one recorded, whatever the day of the week" do
    know_days(weekdays: [ 2, 5 ])
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)
    shown = css_select("#{unit} small").first.text
    post create_path, params: { assignment: { assignable_type: "Exercise", assignable_key: @exercise.public_id }, card: "1" }, as: :turbo_stream

    assert_equal Date.new(2026, 10, 6), assignment.due_on
    assert_equal I18n.t("classroom.assignments.card.due", date: I18n.l(assignment.due_on, format: :due_short)), shown
  end

  test "a class without session days opens the days panel, then assigns" do
    sign_in_as @teacher

    get classroom_course_sheet_path(@classroom.public_id, @course.slug, @sheet)

    assert_select "#{unit} a[href=?][data-turbo-frame=modal]", new_classroom_assignment_path(@classroom.public_id, assignable_key: @exercise.public_id, card: "1")
    assert_select "#{unit} form[action=?]", create_path, 0

    get new_classroom_assignment_path(@classroom.public_id, assignable_key: @exercise.public_id, card: "1")
    assert_select "input[name=card][value='1']"

    post create_path, params: { assignment: { assignable_type: "Exercise", assignable_key: @exercise.public_id, weekdays: [ "", "1", "4" ] }, card: "1" },
                      as: :turbo_stream

    assert_equal Date.new(2026, 10, 8), assignment.due_on
    assert_includes toast.text.squish, "pour jeu. 8 oct."
  end

  test "outside a class with several classes the first press lists the classes, a press on one assigns" do
    other = create_classroom(name: "3e 2", level: @course.level, series: @course.series, school: @classroom.school)
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom: other)
    know_days
    know_days(other, weekdays: [ 2 ])
    sign_in_as @teacher

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "details.ps-xcard-pick" do
      assert_select "summary", text: /Assigner/
      assert_select "form[action=?] button", create_path, text: /3e 1.*jeu\. 8 oct\./m
      assert_select "form[action=?] button", create_path(other), text: /3e 2.*mar\. 6 oct\./m
    end

    post create_path(other), params: { assignment: { assignable_type: "Exercise", assignable_key: @devoir.public_id }, card: "1" }, as: :turbo_stream

    assert_equal [ other.id, Date.new(2026, 10, 6) ], [ assignment(@devoir).classroom_id, assignment(@devoir).due_on ]
  end

  test "outside a class with a single class, one press assigns" do
    know_days
    sign_in_as @teacher

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "details.ps-xcard-pick", 0
    assert_select "#{unit(@classroom, @devoir)} form[action=?]", create_path
  end

  test "refusals are unchanged: school admin, student and a teacher of another class cannot assign" do
    know_days
    params = { assignment: { assignable_type: "Exercise", assignable_key: @devoir.public_id }, card: "1" }
    [ create_school_admin(school: @classroom.school), create_student(classroom: @classroom), create_teacher ].each do |user|
      sign_in_as user

      post create_path, params:, as: :turbo_stream

      assert_includes [ 403, 404, 422 ], response.status
      assert_nil assignment
      sign_out
    end
  end
end
