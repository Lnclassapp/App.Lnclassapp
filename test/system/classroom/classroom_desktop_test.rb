require "application_system_test_case"

# Écrans Classe et fiche élève à 1280 px (lots B et E) : une colonne centrée, « Classes » actif dans la barre latérale.
class Classroom::ClassroomDesktopTest < ApplicationSystemTestCase
  DESKTOP = [ 1280, 900 ].freeze

  setup do
    school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school:, level: create_level(name: "Tle"), series: create_series(name: "D"), name: "Tle D 1")
    exercise = create_exercise(title: "Phases de la mitose", questions: 2)
    @teacher = create_teacher(school:, material: exercise.course.material, classrooms: [ @classroom ])
    create_assignment(classroom: @classroom, assignable: exercise, by: @teacher)
    @student = create_student(classroom: @classroom, first_name: "Aya", last_name: "Konan")
    create_exercise_session(student: @student, exercise: create_exercise(title: "Seule"), status: "completed", score_percent: 70, completed_at: 1.day.ago)
    sign_in_as @teacher
  end

  test "à 1280 px, la page de classe a une colonne centrée, « Classes » actif dans la barre latérale" do
    with_mobile_viewport(DESKTOP) do
      visit classroom_path(@classroom.public_id)

      assert_selector "#classroom_roster"
      assert_selector "nav [aria-current='page']", text: "Classes"
      # Écran Wave : une seule colonne centrée (UDR classe-enseignant-wave), les élèves sous les devoirs.
      roster = rect("#classroom_roster")
      assert_operator roster[:width], :<=, 912 + 1
      assert page.evaluate_script("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
    end
  end

  test "à 1280 px, la fiche suit l’ordre de lecture dans une seule colonne" do
    with_mobile_viewport(DESKTOP) do
      visit classroom_student_path(@classroom.public_id, @student.public_id)

      assert_selector "nav [aria-current='page']", text: "Classes"
      blocks = %w[summary assignments self_practice manage].map { rect("#student_file_#{it}") }
      assert_equal blocks.map { it[:top] }.sort, blocks.map { it[:top] }
      blocks.each do |block|
        assert_in_delta blocks.first[:left], block[:left], 1
        assert_in_delta blocks.first[:width], block[:width], 1
      end
      assert page.evaluate_script("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
    end
  end

  private

  def rect(selector)
    element = find(selector)
    page.evaluate_script(
      "(() => { const r = arguments[0].getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, width: r.width } })()", element
    ).symbolize_keys
  end
end
