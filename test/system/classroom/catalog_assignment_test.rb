require "application_system_test_case"

# RE-21, RE-23 (UDR-0069 §3.8) : depuis une fiche du catalogue, l'enseignant assigne un exercice à l'une de ses classes du
# niveau et de la série du cours. La bascule, la modale des jours (la première fois) et les streams sont ceux de la classe
# (UDR-0062 §3.4) : tout change en place, sans rechargement. Lot L (UDR enseignant §3.13) : un seul « Assigner » plein, plus de
# « Plus tard » (sans jour, 422 avec l'erreur), « Prochaine séance : … », puis « Modifier les jours de la … » qui les remplace. La page d'un exercice (RE-22) porte les mêmes bascules : elle
# est prouvée au niveau contrôleur (budget de la suite système, ADR-0069 §9). Horloge : lundi 5 octobre 2026.
class Classroom::CatalogAssignmentTest < ApplicationSystemTestCase
  DAYS_MODAL = "turbo-frame#modal dialog[open]".freeze

  setup do
    travel_to Time.zone.local(2026, 10, 5, 10)
    tle = create_level(name: "Tle")
    @course = create_course(name: "Génétique", level: tle, series: create_series(name: "D"),
                            material: create_material(name: "SVT", category: "science"))
    @meiose = create_essential(course: @course, name: "Méiose")
    @phases = create_exercise(essential: @meiose, title: "Les phases")
    @bilan = create_exercise(essential: @meiose, title: "Le bilan")
    school = create_school
    @tle_d1, @tle_d2 = [ "Tle D 1", "Tle D 2" ].map { |name| create_classroom(school:, level: tle, series: @course.series, name:) }
    @tle_c1 = create_classroom(school:, level: tle, series: create_series(name: "C"), name: "Tle C 1")
    @teacher = create_teacher(school:, material: @course.material, classrooms: [ @tle_d1, @tle_d2, @tle_c1 ])
    sign_in_as @teacher
    assert_current_path teacher_home_path
  end

  # sujet-avant-de-commencer : les bascules sont sur la page de lecture de la feuille de la notion, plus sur la leçon.
  def sheet_page = course_sheet_path(@course.slug, "notion-#{@meiose.slug}")
  def toggle(classroom, exercise) = "#assignment_#{classroom.public_id}_Exercise_#{exercise.public_id}"

  test "outside a class, the first press lists only the matching classes, a press on one assigns for its next session" do
    Repositories::Classroom::SessionDaysRepository.new.replace(teacher_id: @teacher.id, classroom_id: @tle_d1.id, weekdays: [ 1, 4 ], at: Time.current)
    visit sheet_page
    assert_selector "h1.ps-paper-heading", text: /\AÉPREUVE DE /
    assert_no_selector "[data-batch-choice], #sheet-batch-bar"

    within("#sheet-exercise-#{@phases.public_id}") do
      find("summary", text: "Assigner").click
      assert_no_text "Tle C 1"
      assert_text "Tle D 2"
      click_button "Tle D 1"
    end

    assert_toast "Assigné à la Tle D 1 · pour jeu. 8 oct."
    within(toggle(@tle_d1, @phases)) { assert_text "pour jeu. 8 oct." }
    assert_no_selector toggle(@tle_d2, @phases)
    assert_equal [ Date.new(2026, 10, 8) ], Orm::ClassroomAssignment.where(classroom_id: @tle_d1.id).pluck(:due_on)
  end

  # À 390 px, la pilule « Assigné » + ✕ tient dans la carte, sans défilement de côté ; ses cibles font au moins 44 px.
  test "on a phone, the assigned pill and its removal fit in the card, and the page does not scroll sideways" do
    create_assignment(classroom: @tle_d1, assignable: @phases, by: @teacher, due_on: Date.new(2026, 10, 8))
    with_mobile_viewport([ 390, 844 ]) do
      visit sheet_page

      card = find("#sheet-exercise-#{@phases.public_id}")
      assigned = card.find("[role=status]", text: "pour jeu. 8 oct.").rect
      assert_operator assigned.x + assigned.width, :<=, card.rect.x + card.rect.width, "la pilule déborde de la carte"
      cross = card.find("button[aria-label='Retirer « Les phases » de Tle D 1']").rect
      assert_operator cross.x + cross.width, :<=, card.rect.x + card.rect.width, "« Retirer » déborde de la carte"
      assert_operator cross.height, :>=, 44
      assert_equal page.evaluate_script("document.documentElement.clientWidth"),
                   page.evaluate_script("document.documentElement.scrollWidth"), "la page défile en largeur"
    end
  end
end
