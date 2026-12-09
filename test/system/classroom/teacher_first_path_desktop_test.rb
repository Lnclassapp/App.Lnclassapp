require "application_system_test_case"

# CA-L5, CA-L6, CA-L7 (UDR enseignant §3.13, « Sur ordinateur ») : à 1280 px, les niveaux sur une colonne avec « Terminer » à
# droite et « Mes classes » actif ; la colonne « Exercices » de la fiche reste visible au défilement ; « Assigner » sans jours
# de séance ouvre une modale centrée qu'Échap ferme sans rien écrire, le focus revenant sur « Assigner » (couvert, depuis le lot D
# ux-assignation-enseignant, par assignment_toggle_test : la confirmation par lot a quitté la feuille).
class Classroom::TeacherFirstPathDesktopTest < ApplicationSystemTestCase
  setup { page.current_window.resize_to(1280, 900) }
  teardown { page.current_window.resize_to(1400, 1400) }

  def rect(selector) = page.evaluate_script("(() => { const r = document.querySelector(#{selector.to_json}).getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, width: r.width } })()")

  test "declaring: levels in one column, « Terminer » 15 rem on the right, « Classes » active" do
    school = create_school
    levels = [ create_level(name: "6ème", position: 1, cycle: "first"), create_level(name: "5ème", position: 2, cycle: "first") ]
    levels.each { |level| create_classroom(school:, level:, name: "#{level.name} 1") }
    sign_in_as create_teacher(school:, onboarded: false)
    # Depuis le lot G, l'enseignant arrive toujours sur l'accueil : « Quelles classes enseignez-vous ? » s'ouvre par son lien.
    visit teacher_classrooms_path

    assert_selector "h1", text: I18n.t("classroom.teaching_selections.index.title")
    assert_selector "nav [aria-current='page']", text: "Classes"
    cards = all("main section").select { |section| section.has_selector?("h2", wait: 0) }
    assert_equal 2, cards.size
    assert_in_delta cards.first.rect.x, cards.last.rect.x, 1
    assert_in_delta cards.first.rect.width, cards.last.rect.width, 1
    assert_operator cards.last.rect.y, :>, cards.first.rect.y
    finish = rect("#teacher-onboarding-form button")
    assert_in_delta 240, finish["width"], 1
    assert_in_delta rect("#teacher-onboarding-form")["right"], finish["right"], 1
  end
end
