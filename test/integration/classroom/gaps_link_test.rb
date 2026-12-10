require "test_helper"

# CA-25, ADR-0113 §4, UDR-0138 §3.7, UDR-0139: every « Notion à revoir » leads to the lesson page, on the anchor of the
# notion in « Prépare interros », where its exercise is. Nothing leads to a notion page any more.
class Classroom::GapsLinkTest < ActionDispatch::IntegrationTest
  setup do
    @maths = create_material(name: "Mathématiques")
    @level = create_level(name: "3ème")
    @classroom = create_classroom(level: @level, name: "3ème 1")
    @teacher = create_teacher(school: @classroom.school, classrooms: [ @classroom ], material: @maths)
    @course = create_course(name: "Géométrie", level: @level, material: @maths)
    @notion = create_essential(course: @course, name: "Théorème de Thalès")
    @exercise = create_exercise(essential: @notion, questions: 1)
    @student = create_student(classroom: @classroom)
    create_gap(student: @student, essential: @notion)
  end

  def anchor = "notion-#{@notion.slug}"

  test "the student home shows the notion to review only as the card of the next step (UDR-0173 §3, UDR accueil-eleve §3.2), never as a list" do
    sign_in_as @student

    get student_home_path

    assert_select "#student_home a[href=?]", course_path(@course.slug, anchor:), 1
    assert_select "#student_next_step[data-state=review] a[href=?]", course_path(@course.slug, anchor:), 1
  end

  test "the « Notions à revoir » of the student classroom lead to the lesson, on the notion" do
    sign_in_as @student

    get student_classroom_path

    # suivi-classe-lecon CA-9 : la fiche n'a qu'un exercice publié, le raté : c'est lui qui est proposé, dans la feuille de la notion.
    sheet = course_sheet_path(@course.slug, anchor, anchor: "sheet-exercise-#{@exercise.public_id}")
    assert_select "#student_classroom_gaps a[href=?]", sheet, text: /Théorème de Thalès/
    assert_select "#student_classroom_gaps a[href*='/essentials/']", 0
  end

  test "CA-25: the teacher's class names the notion, and its link leads to the lesson in the classroom, on the notion" do
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "#classroom_gaps li a[href=?]", classroom_course_path(@classroom.public_id, @course.slug, anchor:),
                  text: /Théorème de Thalès.*1 élève n'a pas encore levé cette fiche/m
    assert_select "#classroom_gaps a[href*='/essentials/']", 0
  end

  test "the anchor exists on the lesson page, on the card of the notion, which leads to its sheet" do
    sign_in_as @student

    get course_path(@course.slug)

    assert_select "li##{anchor} a[href=?]", course_sheet_path(@course.slug, anchor)
    exercise = Orm::Exercise.find_by!(essential: @notion)
    get fill_course_sheet_path(@course.slug, anchor)
    assert_select ".ps-sheet##{anchor} turbo-frame#sheet-exercise-#{exercise.public_id}"
  end
end
