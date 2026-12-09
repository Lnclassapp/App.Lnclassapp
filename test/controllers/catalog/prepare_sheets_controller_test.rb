require "test_helper"

# sujet-avant-de-commencer, Lot A (UDR feuilles-en-cases-lues-avant-de-commencer §3) : la page d'une feuille de la leçon, en lecture
# (le sujet complet, champs désactivés) puis à remplir (la feuille d'aujourd'hui), avec les mêmes autorisations que la leçon.
class Catalog::PrepareSheetsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @course = create_course(name: "Thalès")
    @notion = create_essential(course: @course, name: "Réciproque", position: 1, sheet: { "remember" => "Retiens." })
    @ex = create_exercise(essential: @notion, title: "Exercice notion", hint: "Relis l'énoncé.")
    @subject = create_subject(course: @course, title: "Sujet 1 · Démontrer", notions: "Thalès")
    @devoirs = Array.new(2) { |index| create_exercise(subject: @subject, course: @course, title: "Devoir #{index + 1}", position: 40 + index) }
    @classroom = create_classroom(level: @course.level, series: @course.series)
    @student = create_student(classroom: @classroom)
    @teacher = create_teacher(material: @course.material, classrooms: [ @classroom ])
    @notion_sheet = "notion-#{@notion.slug}"
    @devoir_sheet = "sujet-#{@subject.position}"
  end

  def including(text) = /#{Regexp.escape(text)}/
  def frame(exercise) = "turbo-frame#sheet-exercise-#{exercise.public_id}"
  # sujet-comme-une-epreuve : en lecture, l'exercice est une section de l'épreuve ; le cadre n'existe que sur la feuille à remplir.
  def paper(exercise) = "section.ps-paper-exercise#sheet-exercise-#{exercise.public_id}"

  test "the teacher can still read a sheet if assignment targets are no longer available" do
    sign_in_as @teacher

    stub_any_instance(Queries::Classroom::CatalogAssignmentTargetsQuery, :call, ->(**) { nil }) do
      get course_sheet_path(@course.slug, @notion_sheet)
    end

    assert_response :success
    assert_select paper(@ex)
    assert_select "#sheet-batch-bar", 0
  end

  test "a student reads the whole subject: every exercise, disabled fields, and neither check button, hint, status nor script" do
    sign_in_as @student

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_response :success
    assert_select "h1.ps-paper-heading", text: /\AÉPREUVE DE /
    assert_select ".ps-paper-name", text: including("Prépare devoirs n°1")
    assert_select ".ps-paper .ps-paper-exercise", 2
    @devoirs.each { |exercise| assert_select %w[input select textarea fieldset button:not(.ps-xcard-toggle)].map { "#{paper(exercise)} #{it}" }.join(", "), 0 }
    assert_select ".ps-sheet button.ps-btn--primary", 0
    assert_select ".ps-sheet button.ps-btn--hint", 0
    assert_select ".ps-hint", 0
    assert_select ".ps-sheet .ps-footer button", 0
    assert_select ".ps-sheet .ps-status:not([hidden])", 0
    assert_select ".ps-verdict", 0
    assert_select ".ps-sheet [data-controller~=prepare-sheet]", 0
    assert_select ".ps-sheet [data-prepare-sheet-target]", 0
    assert_select ".ps-sheet form", 0
    assert_select ".ps-remember", 0
    assert_no_match "Notions mobilisées", response.body

    # La feuille à remplir garde ses « Notions mobilisées ».
    get fill_course_sheet_path(@course.slug, @devoir_sheet)
    assert_select ".ps-remember", text: "Notions mobilisées : Thalès"
  end

  test "the QCM propositions are readable in the table, without any field" do
    sign_in_as @student

    get course_sheet_path(@course.slug, @notion_sheet)

    assert_select "#{paper(@ex)} table.ps-paper-table--mcq tbody td:nth-child(n + 3)", 8
    assert_select "#{paper(@ex)} table.ps-paper-table--mcq tbody td:nth-child(3)", text: "Proposition 1", minimum: 1
    assert_select %w[input select textarea fieldset button:not(.ps-xcard-toggle) [role=radio] [role=checkbox] [aria-checked]].map { "#{paper(@ex)} #{it}" }.join(", "), 0
    # @ex porte un indice : la lecture ne le montre pas, ni son bouton.
    assert_select "#{paper(@ex)} button.ps-btn--hint", 0
    assert_select "#{paper(@ex)} .ps-hint", 0
    assert_no_match "Relis l", response.body
  end

  test "the page offers « Commencer » towards the sheet to fill, and a link back to the lesson at the sheet's card" do
    sign_in_as @student

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "a.ps-xcard-go[href^=?]", fill_course_sheet_path(@course.slug, @devoir_sheet), text: /Commencer/
    assert_select "a[href=?]", course_path(@course.slug, anchor: @devoir_sheet), text: including("Thalès")
  end

  test "the page has no single « Commencer l'exercice » at the bottom, even once an exercise of the sheet has a finished copy" do
    create_exercise_session(student: @student, exercise: @devoirs.first, status: "completed", score_percent: 100)
    sign_in_as @student

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "a.ps-start", 0
    assert_select "#sheet-progress-#{@devoir_sheet}", 0

    # La progression se lit sur la feuille à remplir.
    get fill_course_sheet_path(@course.slug, @devoir_sheet)
    assert_select "#sheet-progress-#{@devoir_sheet}", text: "1 / 2 exercice réussi"
  end

  test "the interros sheet offers « Commencer » on each card" do
    sign_in_as @student

    get course_sheet_path(@course.slug, @notion_sheet)

    assert_select "h1.ps-paper-heading"
    assert_select ".ps-paper-name", text: including("Prépare interros n°1")
    assert_select "#{card(@ex)} a.ps-xcard-go", text: /Commencer/
    assert_select "a.ps-start", 0
  end

  test "the sheet to fill is today's sheet: active fields, the check button, and the sheet posted with the check" do
    sign_in_as @student

    get fill_course_sheet_path(@course.slug, @devoir_sheet)

    assert_response :success
    assert_select "[data-controller=prepare-sheet]", 1
    assert_select "fieldset[disabled]", 0
    assert_select "#{frame(@devoirs.first)} button.ps-btn--primary", text: "Vérifier ma réponse"
    assert_select "#{frame(@devoirs.first)} form[action=?]", exercise_sheet_check_path(@devoirs.first.public_id) do
      assert_select "input[type=hidden][name=sheet][value=?]", @devoir_sheet
      assert_select "input[type=hidden][name=return_to][value=sheet]"
    end
    assert_select "a[href=?]", course_sheet_path(@course.slug, @devoir_sheet), text: including("Lire le sujet")
    assert_select "a.ps-start", 0
  end

  # refaire-ou-continuer (UDR §3) : `redo` ne compte que s'il désigne un exercice de la feuille.
  test "the sheet to fill carries the exercise to redo when it belongs to the sheet, and ignores any other value" do
    sign_in_as @student

    get fill_course_sheet_path(@course.slug, @devoir_sheet, redo: @devoirs.first.public_id)

    assert_select "[data-controller=prepare-sheet][data-prepare-sheet-redo-value=?]", @devoirs.first.public_id

    [ @ex.public_id, "inconnu", "" ].each do |value|
      get fill_course_sheet_path(@course.slug, @devoir_sheet, redo: value)

      assert_response :success
      assert_select "[data-prepare-sheet-redo-value]", 0
    end
    get fill_course_sheet_path(@course.slug, @devoir_sheet, redo: [ @devoirs.first.public_id ])
    assert_select "[data-prepare-sheet-redo-value]", 0
  end

  test "an unknown or withdrawn sheet sends back to the lesson with a message, never a 500" do
    sign_in_as @student

    [ course_sheet_path(@course.slug, "sujet-9"), fill_course_sheet_path(@course.slug, "sujet-9"),
      course_sheet_path(@course.slug, "n-importe-quoi") ].each do |path|
      get path

      assert_redirected_to course_path(@course.slug)
      assert_equal 303, response.status
      assert_equal "Cette feuille n'existe plus.", flash[:alert]
    end
  end

  test "an unknown course answers 404" do
    sign_in_as @student

    get course_sheet_path("introuvable", "toute-la-lecon")

    assert_response :not_found
  end

  test "a draft lesson answers 404 to a student, a lesson of another level too" do
    draft = create_course(name: "Brouillon", level: @course.level, series: @course.series, status: "draft")
    create_lesson_wide_exercise(course: draft, title: "Dans un brouillon")
    other = create_course(name: "Autre niveau", level: create_level(name: "Autre", position: 20))
    create_lesson_wide_exercise(course: other, title: "Hors niveau")
    sign_in_as @student

    get course_sheet_path(draft.slug, "toute-la-lecon")
    assert_response :not_found

    get fill_course_sheet_path(other.slug, "toute-la-lecon")
    assert_response :not_found
  end

  test "a teacher reads the subject with her one-press « Assigner » and no send bar, but never « Commencer »" do
    sign_in_as @teacher

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_response :success
    assert_select "a.ps-start", 0
    assert_select "#{paper(@devoirs.first)} #assignment_#{@classroom.public_id}_Exercise_#{@devoirs.first.public_id}"
    assert_select "#{paper(@devoirs.first)} #assignment_#{@classroom.public_id}_Exercise_#{@devoirs.first.public_id}", text: /Assigner/
    assert_select "button[role=checkbox], #sheet-batch-bar", 0
    assert_select "button.ps-btn--primary", text: "Vérifier ma réponse", count: 0
  end

  # ux-assignation-enseignant, lot C : la carte est celle de l'enseignant ; hors classe, aucune statistique ; l'élève ne change pas.
  test "outside a class the teacher reads the card, with « Voir plus » and her toggle, but no statistic" do
    sign_in_as @teacher

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "section.ps-xcard#sheet-exercise-#{@devoirs.first.public_id}" do
      assert_select ".ps-xcard-badge", text: "1"
      assert_select "button.ps-xcard-toggle", text: "Voir plus"
      assert_select ".ps-xcard-bar #assignment_#{@classroom.public_id}_Exercise_#{@devoirs.first.public_id}"
    end
    assert_select ".ps-xcard-stat", 0
    assert_select "[data-medal]", 0
  end

  test "the student reads the sheet to fill, without any card" do
    sign_in_as @student

    get fill_course_sheet_path(@course.slug, @devoir_sheet)

    assert_response :success
    assert_select ".ps-xcard", 0
    assert_select ".ps-xcard-toggle", 0
  end

  # ux-assignation-enseignant, lot E : la carte de l'élève ; sa barre porte « Commencer » (à l'ancre de l'exercice), sa médaille et sa note.
  def treated(student, exercise, score, **attributes)
    session = create_exercise_session(student:, exercise:, status: "completed", score_percent: score, **attributes)
    create_attempt(session:)
    session
  end

  def card(exercise) = "section.ps-xcard#sheet-exercise-#{exercise.public_id}"

  test "the student reads each exercise as a card; « Commencer » opens the sheet to fill at that exercise, not done yet" do
    sign_in_as @student

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select card(@devoirs.first) do
      assert_select ".ps-xcard-badge", text: "1"
      assert_select "button.ps-xcard-toggle", text: "Voir plus"
      assert_select ".ps-xcard-bar a.ps-xcard-go[href=?]", "#{fill_course_sheet_path(@course.slug, @devoir_sheet)}#sheet-exercise-#{@devoirs.first.public_id}", text: /Commencer/
      assert_select ".ps-xcard-bar .ps-xcard-none", text: "Pas encore fait"
      assert_select "[data-medal]", 0
    end
    assert_select card(@devoirs.last) do
      assert_select "a.ps-xcard-go[href$=?]", "#sheet-exercise-#{@devoirs.last.public_id}"
    end
    assert_select "a.ps-start", 0
    assert_select ".ps-xcard-assign, .ps-xcard-up", 0
  end

  test "the student sees their own medal and grade, with « Voir ma correction » towards their best copy; a classmate's medal stays unseen" do
    treated(@student, @devoirs.first, 60)
    best = treated(@student, @devoirs.first, 75)
    treated(@student, @devoirs.first, 70)
    treated(create_student(classroom: @classroom), @devoirs.first, 100)
    sign_in_as @student

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select card(@devoirs.first) do
      assert_select ".ps-xcard-bar a", text: /Commencer/, count: 0
      assert_select ".ps-xcard-bar a.ps-xcard-correction[href*=?]", "/#{best.public_id}", text: "Voir ma correction"
      assert_select ".ps-xcard-mine [data-medal=silver]"
      assert_select ".ps-xcard-mine", text: /15\/20/
      assert_select "[data-medal=gold]", 0
    end
    assert_select card(@devoirs.last) do
      assert_select ".ps-xcard-none", text: "Pas encore fait"
    end
  end

  test "a perfect copy counts as gold, and a blank copy is not done" do
    treated(@student, @devoirs.first, 100)
    create_exercise_session(student: @student, exercise: @devoirs.last, status: "completed", score_percent: 0)
    sign_in_as @student

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "#{card(@devoirs.first)} .ps-xcard-mine [data-medal=gold]"
    assert_select "#{card(@devoirs.first)} .ps-xcard-mine", text: /20\/20/
    assert_select "#{card(@devoirs.last)} .ps-xcard-none", text: "Pas encore fait"
  end

  test "a class assignment not handed in yet reads « À rendre … » and « Devoir de la classe »" do
    create_assignment(classroom: @classroom, assignable: @devoirs.first, due_on: Date.current + 3)
    sign_in_as @student

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select card(@devoirs.first) do
      assert_select ".ps-xcard-tag--due", text: /À rendre/
      assert_select ".ps-xcard-bar .ps-xcard-none", text: "Devoir de la classe"
      assert_select "a.ps-xcard-go"
    end
    assert_select "#{card(@devoirs.last)} .ps-xcard-tag--due", 0
  end

  test "the teacher is unchanged by the student card: no student bar" do
    sign_in_as @teacher

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "a.ps-xcard-go, .ps-xcard-mine, a.ps-xcard-correction", 0
  end

  # Audit B-046 : la feuille suit la matière de l'enseignant comme la leçon.
  test "B-046: a teacher of another subject gets 404 on the sheet" do
    sign_in_as create_teacher(material: create_material(name: "Matière étrangère"), classrooms: [ @classroom ])

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_response :not_found
  end

  test "a teacher without any classroom of this level is told so on the reading page" do
    sign_in_as create_teacher(material: @course.material, classrooms: [ create_classroom(name: "6ème 1") ])

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "#assign_targets_none", text: /Aucune de vos classes n'est en/
    sign_in_as @teacher
    get course_sheet_path(@course.slug, @devoir_sheet)
    assert_select "#assign_targets_none", 0
  end

  test "a teacher on the sheet to fill is redirected to the reading page" do
    sign_in_as @teacher

    get fill_course_sheet_path(@course.slug, @devoir_sheet)

    assert_redirected_to course_sheet_path(@course.slug, @devoir_sheet)
  end

  test "the team reads the sheet, drafts included, and is redirected from the page to fill" do
    draft = create_exercise(subject: @subject, course: @course, title: "Brouillon", status: "draft", position: 50)
    sign_in_as create_team_member

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_response :success
    assert_select "a.ps-start", 0
    assert_select paper(draft), 1
    assert_select ".ps-paper .ps-paper-exercise", 3
    assert_select "[id^=assignment_]", 0

    get fill_course_sheet_path(@course.slug, @devoir_sheet)

    assert_redirected_to course_sheet_path(@course.slug, @devoir_sheet)
  end

  # ux-assignation-enseignant, lot F : la carte de l'équipe, son statut éditorial et le nombre d'élèves qui l'ont fait.
  test "lot F: the team reads each exercise as a card with its status and its assignment command" do
    draft = create_exercise(subject: @subject, course: @course, title: "Brouillon", status: "draft", position: 50)
    sign_in_as create_team_member

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select ".ps-paper--cards"
    assert_select "#{paper(@devoirs.first)}.ps-xcard" do
      assert_select ".ps-xcard-head #content_status_exercise_#{@devoirs.first.public_id}", text: /Publié/
      assert_select ".ps-xcard-bar .ps-xcard-assign"
    end
    assert_select "#{paper(draft)}.ps-xcard" do
      assert_select ".ps-xcard-head #content_status_exercise_#{draft.public_id}", text: /Brouillon/
      assert_select ".ps-xcard-assign", 0
      assert_select ".ps-xcard-bar", text: /#{Regexp.escape(I18n.t("catalog.courses.sheets.paper.card.draft"))}/
    end
  end

  test "lot F: the team sees how many distinct students did the exercise, copies finished only" do
    done = @devoirs.first
    student = create_student(classroom: create_classroom)
    [ 40, 90 ].each { |score| create_attempt(session: create_exercise_session(student:, exercise: done, status: "completed", score_percent: score)) }
    create_attempt(session: create_exercise_session(student: create_student(classroom: create_classroom), exercise: done, status: "started"))
    create_attempt(session: create_exercise_session(student: create_student(classroom: create_classroom), exercise: @devoirs.last, status: "completed", score_percent: 70))
    create_attempt(session: create_exercise_session(student: create_student(classroom: create_classroom), exercise: @devoirs.last, status: "completed", score_percent: 70))
    sign_in_as create_team_member

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_select "#{paper(done)} .ps-xcard-done", text: I18n.t("catalog.courses.sheets.paper.card.students_done", count: 1)
    assert_select "#{paper(@devoirs.last)} .ps-xcard-done", text: I18n.t("catalog.courses.sheets.paper.card.students_done", count: 2)
    assert_equal "1 élève l'a fait", I18n.t("catalog.courses.sheets.paper.card.students_done", count: 1)
    assert_equal "Personne ne l'a encore fait", I18n.t("catalog.courses.sheets.paper.card.students_done", count: 0)
  end

  test "lot F: the direction keeps the paper, without the card, the status or the count" do
    sign_in_as create_school_admin

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_response :success
    assert_select ".ps-xcard", 0
    assert_select ".ps-xcard-done", 0
    assert_select "[id^=content_status_exercise_]", 0
  end

  test "lot F: nobody did it says so; the count is read for the team only" do
    sign_in_as create_team_member
    get course_sheet_path(@course.slug, @devoir_sheet)
    assert_select "#{paper(@devoirs.first)} .ps-xcard-done", text: "Personne ne l'a encore fait"

    [ @teacher, create_student(classroom: create_classroom) ].each do |actor|
      sign_in_as actor
      stub_any_instance(Queries::Assessment::ExerciseStudentsDoneQuery, :call, ->(**) { flunk "the count is read for the team only" }) do
        get course_sheet_path(@course.slug, @devoir_sheet)
      end
      assert_select ".ps-xcard-done", 0
    end
  end

  # edition-lecon-equipe : l'exercice se lit dans la feuille (ADR-0121) ; son statut et ses transitions (ADR-0035, UDR-0021) y
  # sont, pour l'équipe seulement.
  test "edition-lecon-equipe: each exercise of the sheet carries its status and its ⋮ menu for the team, not for the teacher" do
    draft = create_exercise(subject: @subject, course: @course, title: "Brouillon", status: "draft", position: 50)
    sign_in_as create_team_member

    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_response :success
    assert_select paper(@devoirs.first) do
      assert_select "#content_status_exercise_#{@devoirs.first.public_id}"
      # edition-texte-lecon : « Modifier le texte » ouvre la modale de correction, hors du conteneur que les streams remplacent.
      assert_select "a[role=menuitem][data-turbo-frame=modal][href='#{text_teams_exercise_path(@devoirs.first.public_id)}']",
                    text: I18n.t("catalog.content_status.actions.edit_text")
      assert_select "#content_transitions_exercise_#{@devoirs.first.public_id} a[role=menuitem][data-turbo-method=patch]" \
                    "[href='#{archive_teams_exercise_path(@devoirs.first.public_id)}']"
    end
    assert_select "#{paper(draft)} #content_transitions_exercise_#{draft.public_id}" do
      assert_select "a[href='#{publish_teams_exercise_path(draft.public_id)}']"
      assert_select "a[href='#{archive_teams_exercise_path(draft.public_id)}']", 0 # un brouillon ne s'archive pas (ContentStatus::TRANSITIONS)
    end

    sign_in_as @teacher
    get course_sheet_path(@course.slug, @devoir_sheet)
    assert_select "[id^=content_transitions_exercise_]", 0
  end

  test "the sheet page needs a session" do
    get course_sheet_path(@course.slug, @devoir_sheet)

    assert_redirected_to new_session_path
  end

  test "the window « Ton premier exercice » never opens on the pages where the student answers" do
    sign_in_as @student

    # Chantier premier-exercice-ux : la fenêtre ne vit plus que sur l'accueil.
    get student_home_path
    assert_select "turbo-frame#student_first_exercise_prompt[src]"

    [ course_path(@course.slug), course_sheet_path(@course.slug, @devoir_sheet), fill_course_sheet_path(@course.slug, @devoir_sheet),
      course_sheet_path(@course.slug, @notion_sheet), fill_course_sheet_path(@course.slug, @notion_sheet) ].each do |path|
      get path
      assert_response :success
      assert_select "turbo-frame#student_first_exercise_prompt", 0, path
    end
  end
end
