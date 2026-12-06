require "application_system_test_case"

# ux-compte-enseignant, Lot C — écran intérieur du suivi d'un devoir (maquette devoir.html). Une colonne : à 390 px comme à 1280 px,
# « Voir l'exercice » reste sous le titre, puis les sections se suivent dans l'ordre de la maquette ; rien ne déborde de l'écran.
class Classroom::AssignmentFollowUpDesktopTest < ApplicationSystemTestCase
  PHONE = [ 390, 800 ].freeze
  DESKTOP = [ 1280, 900 ].freeze

  setup do
    school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school:, level: create_level(name: "Tle"), series: create_series(name: "D"), name: "Tle D 1")
    exercise = create_exercise(title: "Phases de la mitose", questions: 2)
    @teacher = create_teacher(school:, material: exercise.course.material, classrooms: [ @classroom ])
    @assignment = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher)
    student = create_student(classroom: @classroom, first_name: "Aya", last_name: "Konan")
    create_student(classroom: @classroom, first_name: "Ben", last_name: "Zadi")
    session = create_exercise_session(student:, exercise:, status: "completed", score_percent: 60,
                                      classroom_assignment: @assignment, completed_at: 1.day.ago)
    exercise.questions.order(:position).each { |question| create_attempt(session:, question:, correct: false) }
  end

  [ [ :phone, PHONE ], [ :desktop, DESKTOP ] ].each do |name, size|
    test "sur #{name}, les sections se suivent dans l'ordre de la maquette et rien ne déborde" do
      sign_in_as @teacher
      with_mobile_viewport(size) do
        visit classroom_assignment_path(@classroom.public_id, @assignment.public_id)

        assert_selector "#comprehension_questions"
        order = %w[h1 #follow_up_progress #comprehension_questions #comprehension_students].map { rect(it)[:top] }
        assert_equal order.sort, order
        assert_operator rect("a", text: "Voir l'exercice")[:top], :>, rect("h1")[:top]
        assert_operator page.evaluate_script("document.documentElement.scrollWidth"), :<=, size.first
      end
    end
  end

  private

  def rect(selector, **filters)
    element = find(selector, **filters)
    page.evaluate_script(
      "(() => { const r = arguments[0].getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, width: r.width } })()", element
    ).symbolize_keys
  end
end
