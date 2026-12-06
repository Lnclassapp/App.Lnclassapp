require "application_system_test_case"

# L'enseignant choisit les exercices d'une feuille de sa classe, règle les jours, puis peut retirer et réassigner.
class Classroom::AssignmentToggleTest < ApplicationSystemTestCase
  DAYS_MODAL = "#sheet-batch-bar dialog[open]".freeze

  setup do
    travel_to Time.zone.local(2026, 10, 5, 10)
    @course = create_course(name: "Génétique", material: create_material(name: "SVT", category: "science"))
    # UDR-0013, amendement du 2026-10-01 : un contenu ne s'assigne qu'à une classe de son niveau.
    @classroom = create_classroom(name: "6ème 1", level: @course.level)
    @teacher = create_teacher(classrooms: [ @classroom ])
    @meiose = create_essential(course: @course, name: "Méiose")
    create_essential(course: @course, name: "Mitose")
    @phases = create_exercise(essential: @meiose, title: "Les phases")
    @bilan = create_exercise(essential: @meiose, title: "Le bilan")
  end

  def toggle(type, key) = "#assignment_#{@classroom.public_id}_#{type}_#{key}"
  # sujet-avant-de-commencer, Lot B : la page de la leçon dans la classe ne porte que des cases ; les bascules de la classe se manient sur
  # la page de la feuille dans cette classe.
  def lesson_path = classroom_course_sheet_path(@classroom.public_id, @course.slug, "notion-#{@meiose.slug}")
  def withdraw_button = "button[aria-label^='Retirer']"

  def sign_in_teacher
    sign_in_as @teacher
    assert_current_path teacher_home_path
  end

  # UDR-0139 §3.4 : la page de la leçon dans la classe liste « Prépare interros », avec les bascules de cette classe seulement.
  test "the course page of the classroom lists the exercises, each with the toggle of this classroom only" do
    sign_in_teacher
    visit lesson_path
    assert_selector "h1.ps-paper-heading", text: /\AÉPREUVE DE /
    assert_selector ".ps-sheet section.ps-paper-exercise[id^=sheet-exercise-]", count: 2
    assert_selector "#assignment_#{@classroom.public_id}_Exercise_#{@phases.public_id}"
    assert_no_selector "#assignment_#{@classroom.public_id}_Essential_#{@meiose.slug}"
  end

  def open_batch(exercise)
    within(toggle("Exercise", exercise.public_id)) { click_on "Choisir" }
    click_on "Assigner à 6ème 1"
  end

  test "a teacher saves days, withdraws an exercise, then assigns it again" do
    sign_in_teacher
    visit lesson_path

    assert_no_page_reload do
      open_batch(@phases)
      within DAYS_MODAL do
        assert_text "Quels jours voyez-vous la 6ème 1 ?"
        assert_equal [ "Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam." ], all("fieldset label span[aria-hidden]").map(&:text)
        find("label", text: "Lun.").click
        find("label", text: "Jeu.").click
        assert_text "jeudi 8 oct."
        click_on "Assigner 1 exercice"
      end
      assert_toast "C’est fait — 1 exercice assigné à 6ème 1, à rendre jeudi 8 oct."
      assert_no_selector DAYS_MODAL
      # Le rafraîchissement suivant l'envoi garde les jours enregistrés et ferme leur choix.
      assert_selector "#sheet-batch-bar [data-batch-days][hidden]", visible: :all
      within(toggle("Exercise", @phases.public_id)) do
        assert_text "Assigné"
        assert_text "pour jeu. 8 oct."
        find(withdraw_button).click
      end
      assert_toast "Les phases retiré de 6ème 1."
      open_batch(@phases)
      within DAYS_MODAL do
        assert_no_text "Quels jours voyez-vous"
        assert_text "jeudi 8 oct."
        click_on "Assigner 1 exercice"
      end
      within(toggle("Exercise", @phases.public_id)) { assert_selector withdraw_button }
    end

    assert_equal [ 1, 4 ], Orm::ClassroomSessionDay.where(teacher_id: @teacher.id).order(:weekday).pluck(:weekday)
    rows = Orm::ClassroomAssignment.where(assignable_type: "Exercise", assignable_id: @phases.id).order(:id)
    assert_equal [ "archived", "active" ], rows.pluck(:status)
    assert_equal [ Date.new(2026, 10, 8) ], rows.pluck(:due_on).uniq
    assert_equal [ @teacher.id ], rows.pluck(:assigned_by_id).uniq
  end

  test "without a day the batch dialog disables sending and writes nothing" do
    sign_in_teacher
    visit lesson_path
    open_batch(@phases)

    within DAYS_MODAL do
      assert_text "Quels jours voyez-vous la 6ème 1 ?"
      assert_button "Assigner 1 exercice", disabled: true
      assert_no_text "À rendre"
    end
    assert_equal 0, Orm::ClassroomAssignment.count
  end

  test "on a phone, the days panel fits and confirms the chosen exercise" do
    sign_in_teacher
    with_mobile_viewport([ 390, 844 ]) do
      visit lesson_path

      assert_no_page_reload do
        open_batch(@phases)
        within DAYS_MODAL do
          find("label", text: "Mer.").click
          click_on "Assigner 1 exercice"
        end
        assert_toast "C’est fait — 1 exercice assigné à 6ème 1, à rendre mercredi 7 oct."
      end
      assert_equal page.evaluate_script("document.documentElement.clientWidth"),
                   page.evaluate_script("document.documentElement.scrollWidth"), "la page défile en largeur"
    end
  end
end
