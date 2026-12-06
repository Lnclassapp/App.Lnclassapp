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

  test "a catalogue sheet offers only matching classes and Changing days updates the next assignment" do
    visit sheet_page
    assert_selector "h1.ps-paper-heading", text: /\AÉPREUVE DE /
    assert_selector ".ps-sheet [data-batch-choice]", count: 2
    find("#sheet-exercise-#{@phases.public_id} [data-batch-choice]").click
    assert_no_button "Assigner à Tle C 1"
    assert_button "Assigner à Tle D 2"
    click_button "Assigner à Tle D 1"

    within "dialog[open]" do
      assert_text "Quels jours voyez-vous la Tle D 1 ?"
      find("label", text: "Jeu.").click
      assert_text "jeudi 8 oct."
      click_on "Assigner 1 exercice"
    end
    assert_toast "C’est fait — 1 exercice assigné à Tle D 1, à rendre jeudi 8 oct."
    within(toggle(@tle_d1, @phases)) { assert_text "pour jeu. 8 oct." }
    assert_no_selector toggle(@tle_d2, @phases)
    dismiss_toasts

    find("#sheet-exercise-#{@bilan.public_id} [data-batch-choice]").click
    click_button "Assigner à Tle D 1"
    within "dialog[open]" do
      assert_text "jeudi 8 oct."
      click_on "Changer"
      find("label", text: "Mar.").click
      assert_text "mardi 6 oct."
      click_on "Assigner 1 exercice"
    end
    assert_toast "C’est fait — 1 exercice assigné à Tle D 1, à rendre mardi 6 oct."
    assert_equal [ Date.new(2026, 10, 8), Date.new(2026, 10, 6) ],
                 Orm::ClassroomAssignment.where(classroom_id: @tle_d1.id).order(:id).pluck(:due_on)
  end

  # CA-7 : à 375 px, la bascule d'une classe tient dans la feuille, sous le titre de l'exercice, sans défilement de côté ;
  # ses boutons font au moins 44 px de haut (UDR feuilles-prepare-interros-et-devoirs, Accessibilité).
  test "on a phone, the assigned row and the choice fit under the exercise title, and the page does not scroll sideways" do
    create_assignment(classroom: @tle_d1, assignable: @phases, by: @teacher, due_on: Date.new(2026, 10, 8))
    with_mobile_viewport do
      visit sheet_page

      frame = find("#sheet-exercise-#{@phases.public_id}")
      title = frame.find(".ps-paper-exercise-title")
      assigned = frame.find("[role=status]", text: "pour jeu. 8 oct.").rect
      assert_operator assigned.y, :>, title.rect.y
      assert_operator assigned.x + assigned.width, :<=, frame.rect.x + frame.rect.width, "la bascule déborde de la feuille"
      cross = frame.find("button[aria-label='Retirer « Les phases » de Tle D 1']").rect
      assert_operator cross.x + cross.width, :<=, frame.rect.x + frame.rect.width, "« Retirer » déborde de la feuille"
      assert_operator cross.height, :>=, 44
      assert_operator frame.find("[data-batch-choice]").rect.height, :>=, 44
      assert_equal page.evaluate_script("document.documentElement.clientWidth"),
                   page.evaluate_script("document.documentElement.scrollWidth"), "la page défile en largeur"
    end
  end
end
