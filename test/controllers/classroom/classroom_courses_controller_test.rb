require "test_helper"

# CL-11, UDR-0028, UDR-0139 : the teacher opens a lesson from their classroom and sees its two sections, « Fiche de révision » and
# « Prépare interros », with the assignment toggles of THIS classroom only (CA-06, CA-07, CA-10).
class Classroom::ClassroomCoursesControllerTest < ActionDispatch::IntegrationTest
  setup do
    @course = create_course(name: "Génétique et évolution", material: create_material(name: "SVT", category: "science"),
                            subtitle: "Leçon 3 · Progression DPFC 2026-2027")
    @classroom = create_classroom(name: "Tle D 1", school: create_school(name: "Lycée Classique"), level: @course.level,
                                  series: @course.series)
    @teacher = create_teacher(classrooms: [ @classroom ])
    @meiose = create_essential(course: @course, name: "La méiose", position: 1)
    @mitose = create_essential(course: @course, name: "La mitose", position: 2)
    @ex_meiose = create_exercise(essential: @meiose, title: "Exercice méiose")
    @ex_mitose = create_exercise(essential: @mitose, title: "Exercice mitose")
    @ex_wide = create_lesson_wide_exercise(course: @course, title: "Exercice de toute la leçon")
  end

  def tl(key, **) = I18n.t("classroom.classroom_courses.show.#{key}", **)
  def toggle(key) = I18n.t("classroom.assignments.toggle.#{key}")
  def including(text) = /#{Regexp.escape(text)}/
  def toggle_id(classroom, exercise) = "assignment_#{classroom.public_id}_Exercise_#{exercise.public_id}"
  def no_toggle = assert_select("[id^=assignment_], form[action*=assignments]", 0)

  def sheet_href(dom_id) = classroom_course_sheet_path(@classroom.public_id, @course.slug, dom_id)

  # sujet-avant-de-commencer, Lot B : la page ne porte que des cases, chacune vers la feuille dans cette classe.
  test "the teacher sees the header and both sections, a card per sheet towards the sheet in her classroom" do
    sign_in_as @teacher

    get classroom_course_path(@classroom.public_id, @course.slug)

    assert_response :success
    assert_select "h1", text: "Génétique et évolution"
    assert_select "#inner_back[href=?]", classroom_path(@classroom.public_id)
    assert_select "#inner_subtitle", text: "Leçon 3 · SVT · Tle D 1"
    assert_no_match(/DPFC/, response.body)
    assert_select "#teacher_lesson_class", 0
    assert_select "#prepare-interros h2", text: "Prépare interros"
    assert_select "#notion-#{@meiose.slug} a[href=?]", sheet_href("notion-#{@meiose.slug}"), text: including("Interro 1 · La méiose")
    assert_select "#notion-#{@mitose.slug} a[href=?]", sheet_href("notion-#{@mitose.slug}")
    assert_select "#toute-la-lecon a[href=?]", sheet_href("toute-la-lecon"), text: including(tl("lesson_wide_title"))
    assert_select ".ps-sheet, turbo-frame[id^=sheet-exercise-], .ps-input, [data-ps-choice]", 0
    # CA-05 : aucun ancien intitulé.
    assert_no_match(/Révisions de la leçon|Fiche de cours/, response.body)
  end

  test "the list counts assignments in this classroom and folds the fourth sheet" do
    other = create_classroom(level: @course.level, series: @course.series, school: @classroom.school)
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom: other)
    create_assignment(classroom: @classroom, assignable: @ex_meiose, by: @teacher)
    create_assignment(classroom: other, assignable: @ex_mitose, by: @teacher)
    create_exercise(essential: create_essential(course: @course, position: 3))
    sign_in_as @teacher

    get classroom_course_path(@classroom.public_id, @course.slug)

    assert_response :success
    assert_select "#notion-#{@meiose.slug} a", text: including("1/1 assigné")
    assert_select "#notion-#{@mitose.slug} a", text: /\A(?!.*assigné)/m
    assert_select "#prepare-interros li[hidden]", 1
    assert_select "#prepare-interros button", text: "Voir plus (1)"
  end

  # UDR-0139 §3.4 : « Assigner » pour cette classe seulement, jamais pour une autre classe de l'enseignant ; ces bascules sont sur la page de la feuille.
  test "the sheet offers one choice or the existing assignment of this classroom" do
    other = create_classroom(name: "Tle D 2", level: @course.level, series: @course.series, school: @classroom.school)
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom: other)
    assignment = create_assignment(classroom: @classroom, assignable: @ex_mitose, by: @teacher, due_on: Date.current + 2)
    sign_in_as @teacher

    get classroom_course_path(@classroom.public_id, @course.slug)
    no_toggle

    get sheet_href("notion-#{@meiose.slug}")
    assert_select "##{toggle_id(@classroom, @ex_meiose)}", text: including("Choisir")
    assert_select "[id^='assignment_#{other.public_id}']", 0
    assert_select "##{toggle_id(@classroom, @ex_meiose)} [data-batch-choice]", 1
    assert_select "form[action=?]", classroom_assignments_path(@classroom.public_id), count: 0

    get sheet_href("notion-#{@mitose.slug}")
    assert_select "##{toggle_id(@classroom, @ex_mitose)}", text: including(toggle("assigned"))
    assert_select "form[action='#{archive_assignment_path(assignment.public_id)}']"

    get sheet_href("toute-la-lecon")
    assert_select "##{toggle_id(@classroom, @ex_wide)}"
  end

  # UDR-0013 : une leçon d'un autre niveau que la classe, atteinte par l'URL, n'existe pas sur la page de la classe.
  test "a lesson of another level than the classroom is a 404" do
    classroom = create_classroom(name: "6ème 1")
    sign_in_as create_teacher(classrooms: [ classroom ])

    get classroom_course_path(classroom.public_id, @course.slug)

    assert_response :not_found
  end

  # CA-10 : une leçon sans exercice.
  test "a lesson without exercise shows the empty state and no toggle" do
    course = create_course(level: @course.level, series: @course.series)
    sign_in_as @teacher

    get classroom_course_path(@classroom.public_id, course.slug)

    assert_response :success
    assert_select "#prepare-interros, #prepare-devoirs", 0
    no_toggle
  end

  test "an unpublished exercise is not listed" do
    create_exercise(essential: @meiose, title: "Brouillon", status: "draft")
    sign_in_as @teacher

    get classroom_course_path(@classroom.public_id, @course.slug)

    assert_no_match "Brouillon", response.body
  end

  # vie-de-la-classe, Lot C (Q8) : une classe archivée n'a plus de page, même pour son enseignant.
  test "an archived classroom: 404 for its teacher" do
    archived = create_classroom(status: "archived")
    teacher = create_teacher(classrooms: [ archived ])
    sign_in_as teacher

    get classroom_course_path(archived.public_id, @course.slug)

    assert_response :not_found
    assert_no_match "Génétique et évolution", response.body
  end

  test "the team reads the page: cards, without any toggle" do
    sign_in_as create_team_member

    get classroom_course_path(@classroom.public_id, @course.slug)

    assert_response :success
    assert_select "#prepare-interros a.ps-card", 3
    assert_select "turbo-frame[id^=sheet-exercise-]", 0
    no_toggle
  end

  test "another teacher or a student of the classroom receives 403, without the course" do
    [ create_teacher, create_student(classroom: @classroom) ].each do |user|
      sign_in_as user

      get classroom_course_path(@classroom.public_id, @course.slug)

      assert_response :forbidden
      assert_no_match "Génétique et évolution", response.body
      sign_out
    end
  end

  test "an unknown classroom, an unknown or unpublished course: 404" do
    draft = create_course(status: "draft")
    sign_in_as @teacher

    get classroom_course_path("inconnue", @course.slug)
    assert_response :not_found
    [ "inconnu", draft.slug ].each do |slug|
      get classroom_course_path(@classroom.public_id, slug)
      assert_response :not_found
    end
  end
  # suivi-classe-lecon, Lot 0 (ADR lecture-de-la-classe-par-la-direction, CA-13) : la direction lit, sans agir.
  test "the school admin of the same school reads the lesson without any toggle" do
    sign_in_as create_school_admin(school: @classroom.school)

    get classroom_course_path(@classroom.public_id, @course.slug)

    assert_response :success
    assert_select "h1", text: "Génétique et évolution"
    no_toggle
    assert_no_match(/Assigner/, response.body)
  end

  test "the school admin of the same school reads a sheet, without « Choisir » nor toggle" do
    sign_in_as create_school_admin(school: @classroom.school)

    get sheet_href("notion-#{@meiose.slug}")

    assert_response :success
    no_toggle
    assert_select "[data-batch-choice], .ps-btn--choose", 0
  end

  test "the school admin of another school receives 404" do
    sign_in_as create_school_admin(school: create_school(name: "Autre lycée"))

    get classroom_course_path(@classroom.public_id, @course.slug)
    assert_response :not_found
    get sheet_href("notion-#{@meiose.slug}")
    assert_response :not_found
  end

  test "the school admin cannot assign" do
    sign_in_as create_school_admin(school: @classroom.school)

    assert_no_difference -> { Orm::ClassroomAssignment.count } do
      post classroom_assignments_path(@classroom.public_id),
           params: { assignment: { assignable_type: "Exercise", assignable_key: @ex_meiose.public_id } }
    end
    assert_response :forbidden
  end
end
