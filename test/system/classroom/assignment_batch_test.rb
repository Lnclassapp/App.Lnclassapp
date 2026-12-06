require "application_system_test_case"

# prepare-interros-cahier, Lot E (CA-12, CA-15), UDR feuilles-prepare-interros-et-devoirs §3 (Devoir composé par l'enseignant) : l'enseignant coche
# des exercices dans les feuilles de deux leçons, sa sélection le suit d'une leçon à l'autre, « Assigner à 3e 1 » crée un envoi sans quitter la page.
class Classroom::AssignmentBatchTest < ApplicationSystemTestCase
  setup do
    @thales = create_course(name: "Thalès")
    @pythagore = create_course(name: "Pythagore", level: @thales.level, material: @thales.material)
    # sujet-avant-de-commencer : les exercices d'une leçon sont sur la page de leur feuille ; une seule notion par leçon ici.
    @thales_notion = create_essential(course: @thales)
    @pythagore_notion = create_essential(course: @pythagore)
    @thales_exercises = Array.new(3) { |n| create_exercise(essential: @thales_notion, title: "Thalès #{n + 1}") }
    @pythagore_exercises = Array.new(3) { |n| create_exercise(essential: @pythagore_notion, title: "Pythagore #{n + 1}") }
    @classroom = create_classroom(name: "3e 1", level: @thales.level)
    @teacher = create_teacher(material: @thales.material, classrooms: [ @classroom ])
    Repositories::Classroom::SessionDaysRepository.new.replace(teacher_id: @teacher.id, classroom_id: @classroom.id, weekdays: [ 1, 4 ],
                                                                at: Time.current)
  end

  def frame(exercise) = "#sheet-exercise-#{exercise.public_id}"
  def box(exercise) = find("#{frame(exercise)} [role=checkbox]")
  def choose(*exercises) = exercises.each { box(it).click }
  def bar = find("#sheet-batch-bar")
  def storage_key = "lnclass-batch-#{@teacher.id}"

  # CA-12 et CA-15, en un seul parcours (un test système coûte cher : budget du chantier, ADR-0069 §9) : 4 exercices choisis dans deux leçons,
  # un cinquième déjà assigné à la classe.
  test "the teacher ticks exercises in two lessons, the selection follows, « Assigner à 3e 1 » confirms the titles and date, then assigns only the chosen exercises" do
    already = @pythagore_exercises.last
    create_assignment(classroom: @classroom, assignable: already, by: @teacher)
    sign_in_as @teacher
    visit course_sheet_path(@thales.slug, "notion-#{@thales_notion.slug}")
    assert_no_selector "#sheet-batch-bar", visible: :visible

    choose(*@thales_exercises.first(2))
    assert_selector "[role=checkbox][aria-checked=true]", count: 2
    within(bar) do
      assert_text "2 exercices choisis"
      assert_button "Vider"
      assert_button "Assigner à 3e 1"
    end

    visit course_sheet_path(@pythagore.slug, "notion-#{@pythagore_notion.slug}")
    assert_selector "#sheet-batch-bar", text: "2 exercices choisis"
    assert_selector "[role=checkbox][aria-checked=true]", count: 0
    assert_no_selector "#{frame(already)} [data-batch-choice]"
    choose(*@pythagore_exercises.first(2))
    assert_selector "#sheet-batch-bar", text: "4 exercices choisis"
    page.execute_script("window.lnclassNotReloaded = true")

    within(bar) { click_button "Assigner à 3e 1" }

    within "dialog[open]" do
      %w[Thalès Pythagore].each { |lesson| assert_text "#{lesson} 1" }
      assert_text "À rendre"
      click_button "Assigner 4 exercices"
    end
    assert_toast "C’est fait — 4 exercices assignés à 3e 1, à rendre"
    assert page.evaluate_script("window.lnclassNotReloaded")
    sent = @thales_exercises.first(2) + @pythagore_exercises.first(2)
    batch = Orm::ClassroomAssignment.where(classroom_id: @classroom.id, status: "active").where.not(batch_public_id: nil)
    assert_equal sent.map(&:id).sort, batch.pluck(:assignable_id).sort
    assert_equal 1, batch.pluck(:batch_public_id).uniq.size
    assert_equal [ Entities::Classroom::SessionDays.new(weekdays: [ 1, 4 ]).next_after(Time.zone.today) ], batch.pluck(:due_on).uniq
    # La sélection est vidée, dans la page et dans le navigateur ; les exercices envoyés passent à « Assigné ».
    assert_selector "[role=checkbox][aria-checked=true]", count: 0
    assert_no_text "exercices choisis"
    assert_no_button "Assigner à 3e 1"
    assert_nil page.evaluate_script("localStorage.getItem('#{storage_key}')")
    sent.last(2).each { within(frame(it)) { assert_selector "[role=status]", text: "Assigné" } }
    page.refresh
    within(frame(sent.last)) { assert_selector "[role=status]", text: "0/0 faits" }
  end

  test "a changed deadline is announced inside the confirmation without losing older selections" do
    exercise = @thales_exercises.first
    sign_in_as @teacher
    visit course_sheet_path(@pythagore.slug, "notion-#{@pythagore_notion.slug}")
    page.execute_script("localStorage.setItem(arguments[0], JSON.stringify([arguments[1]]))", storage_key, exercise.public_id)
    page.refresh
    assert_text "1 exercice choisi"
    click_button "Assigner à 3e 1"
    within("dialog[open]") { assert_text "Exercice choisi sur une autre feuille" }
    visit course_sheet_path(@thales.slug, "notion-#{@thales_notion.slug}")
    assert_equal "true", box(exercise)["aria-checked"]
    assert_text "1 exercice choisi"
    click_button "Assigner à 3e 1"
    within "dialog[open]" do
      assert_text exercise.title
      page.execute_script("document.querySelector('dialog[open] [name=expected_due_on]').value = arguments[0]", (Time.zone.today + 8).iso8601)
      click_button "Assigner 1 exercice"
      assert_selector "[role=alert]", text: I18n.t("classroom.assignments.batch.due_changed")
      assert_text exercise.title
      assert_equal 0, Orm::ClassroomAssignment.count
      click_button "Changer"
      find("label", text: "Sam.").click
      find("label", text: "Lun.").click
      click_button "Assigner 1 exercice"
    end
    assert_toast "C’est fait — 1 exercice assigné à 3e 1"
  end

  test "a 390 px teacher sets the missing days in the confirmation and sees the saved due date" do
    Orm::ClassroomSessionDay.where(teacher_id: @teacher.id, classroom_id: @classroom.id).delete_all
    sign_in_as @teacher
    with_mobile_viewport([ 390, 844 ]) do
      visit classroom_course_sheet_path(@classroom.public_id, @thales.slug, "notion-#{@thales_notion.slug}")
      exercise = @thales_exercises.first
      assert_selector "#{frame(exercise)} [data-batch-choice]", count: 1
      choose(exercise)
      assert_text "Choisi"
      click_button "Assigner à 3e 1"
      expected = nil
      within "dialog[open]" do
        assert_text "Quels jours voyez-vous la 3e 1 ?"
        assert_button "Assigner 1 exercice", disabled: true
        find("label", text: "Jeu.").click
        assert_text "À rendre"
        expected = find("input[name=expected_due_on]", visible: :all).value
        click_button "Assigner 1 exercice"
      end
      assert_toast "C’est fait — 1 exercice assigné à 3e 1, à rendre"
      assignment = Orm::ClassroomAssignment.find_by!(assignable_id: exercise.id)
      assert_equal Date.iso8601(expected), assignment.due_on
      assert_equal [ 4 ], Orm::ClassroomSessionDay.where(teacher_id: @teacher.id, classroom_id: @classroom.id).pluck(:weekday)
      within(frame(exercise)) { find_button("Retirer", exact: false).click }
      within(frame(exercise)) { assert_button "Choisir" }
      assert_equal "archived", assignment.reload.status
    end
  end
end
