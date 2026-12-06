require "application_system_test_case"

# Lot K de mvp-teacher-student — CA-I4, CA-I5, UDR enseignant §3.8, ADR-0079. Dans un navigateur réel, l'enseignant ouvre le
# rapport d'un exercice, lit « 10 / 13 faits » et les cinq cases par badge, touche « Bronze » : la liste des élèves se filtre
# dans le Turbo Frame (« 1. énoncé · 3 / 4 justes », élèves du meilleur score au plus faible, note sur 20). Le badge vit dans
# l'adresse et survit au rechargement ; les élèves pas encore faits ferment la liste, sans filtre. Un élève qui force l'adresse : 403.
class Classroom::ComprehensionTest < ApplicationSystemTestCase
  setup do
    school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school:, level: create_level(name: "Tle"), series: create_series(name: "D"), name: "Tle D 1")
    @exercise = create_exercise(title: "Phases de la mitose", questions: 3)
    @teacher = create_teacher(school:, material: @exercise.course.material, classrooms: [ @classroom ])
    @questions = @exercise.questions.order(:position).to_a
    @assignment = create_assignment(classroom: @classroom, assignable: @exercise, by: @teacher)
    @clock = 3.days.ago

    # Bronze (meilleur score de 50 à 69) : un élève par signe, nommés pour que l'ordre alphabétique contredise celui des signes.
    # Questions au meilleur essai : Q1 juste, Q2 juste, Q3 fausse pour les quatre → 4 / 4, 4 / 4, 0 / 4 justes. Les trois 60 de
    # Sylla : le plus récent compte (ADR-0079 §4.5) ; si c'était le premier, Q3 serait juste pour elle.
    done "Paul", "Zadi", [ 65, [ true, true, false ] ], [ 50, [ true, false, false ] ]                  # en baisse
    done "Fanta", "Sylla", [ 60, [ true, false, true ] ], [ 60, [ true, false, true ] ], [ 60, [ true, true, false ] ] # stagne
    done "Aya", "Konan", [ 67, [ true, true, false ] ]                                                 # 1 session
    done "Bakary", "Adou", [ 50, [ true, false, false ] ], [ 60, [ true, true, false ] ]                # en progrès
    # Argent, Or, Diamant (dominante, 5 élèves), avec les séries du PRD : 30-60-90, 100-100, 80-90-81.
    done "Mariam", "Bamba", [ 30 ], [ 60 ], [ 90 ]
    done "Koffi", "Yao", [ 100 ], [ 100 ]
    done "Ange", "Kouadio", [ 80 ], [ 90 ], [ 81 ]
    done "Salif", "Traoré", [ 75 ]
    done "Rokia", "Cissé", [ 85 ]
    # Pas encore : une copie rendue vide (aucune réponse) ne donne aucune médaille.
    done "Yves", "Gnagne", [ 40, :blank ]
    # Pas encore faits : deux élèves sans session, un élève à session seulement commencée.
    create_student(classroom: @classroom, first_name: "Zoé", last_name: "Abo")
    create_student(classroom: @classroom, first_name: "Marc", last_name: "Touré")
    started = create_student(classroom: @classroom, first_name: "Ibrahim", last_name: "Diallo")
    create_exercise_session(student: started, exercise: @exercise, status: "started", classroom_assignment: @assignment)
  end

  test "l'enseignant lit 10 faits + 3 pas encore faits = 13 élèves, filtre sur Bronze, recharge, et revoit qui n'a pas encore fait" do
    sign_in_as @teacher
    visit classroom_assignment_path(@classroom.public_id, @assignment.public_id)

    within "#follow_up_progress" do
      assert_equal %w[10 3 13], all("dd").map(&:text)
      assert_no_selector "nav"
    end
    # « Pas encore faits » s'ouvre d'abord : les trois élèves qui n'ont pas rendu, sans date limite, sans « En retard ».
    within "#comprehension_students" do
      assert_equal [ "Zoé Abo", "Ibrahim Diallo", "Marc Touré" ], all("li a .min-w-0 > span:first-child").map(&:text)
      assert_selector "li", text: "Pas encore fait", count: 3
      assert_no_text "En retard"
    end
    { "Pas encore faits" => 3, "Faits" => 10, "Or" => 3, "Bronze" => 4, "Argent" => 1, "Diamant" => 1 }.each do |label, count|
      assert_selector "nav[aria-label='Filtrer les élèves'] a", text: "#{label} #{count}"
    end

    find("nav a", text: "Bronze 4").click

    assert_selector "nav a[aria-current=true]", count: 1, text: "Bronze 4"
    assert_bronze_panel
    assert_current_path classroom_assignment_path(@classroom.public_id, @assignment.public_id, filter: "bronze")

    page.driver.browser.navigate.refresh

    assert_current_path classroom_assignment_path(@classroom.public_id, @assignment.public_id, filter: "bronze")
    assert_selector "nav a[aria-current=true]", count: 1, text: "Bronze 4"
    assert_bronze_panel

    # Les questions de la classe entière ne changent pas avec le filtre : « les moins réussies » d'abord.
    within("#comprehension_questions") { assert_selector "li:first-child", text: /Question 3/ }
    assert_no_text(/En difficulté|Fragile|Acquis/)
    # UDR-0109 §3.1 : un nom de la liste ouvre la fiche en page entière, hors du cadre des filtres.
    within("#comprehension_students") { click_on "Paul Zadi" }
    paul = Orm::User.find_by!(first_name: "Paul", last_name: "Zadi")
    assert_current_path classroom_student_path(@classroom.public_id, paul.public_id)
    assert_selector "h1", text: "Paul Zadi"
    assert_no_selector "turbo-frame#comprehension_frame"
  end

  test "un élève de la classe qui force l'adresse du suivi est refusé (403)" do
    student = Orm::User.find_by!(first_name: "Paul", last_name: "Zadi")
    sign_in_as student
    url = classroom_assignment_path(@classroom.public_id, @assignment.public_id, filter: "bronze")

    # Le navigateur ne montre pas le statut : il le lit par un fetch de même origine, avec le cookie de l'élève.
    assert_equal 403, page.evaluate_async_script("fetch(arguments[0]).then(r => arguments[1](r.status))", url)
    visit url
    assert_text I18n.t("errors.forbidden.title")
    assert_no_selector "#comprehension"
    assert_no_text "Fanta Sylla"
    assert_no_text "Zoé Abo"
  end

  private

  # Un élève présent de la classe et ses sessions faites de l'assignation, dans l'ordre ; chaque session : [score, réponses].
  def done(first_name, last_name, *sessions)
    student = create_student(classroom: @classroom, first_name:, last_name:)
    sessions.each do |score_percent, answers|
      @clock += 1.minute
      session = create_exercise_session(student:, exercise: @exercise, status: "completed", score_percent:,
                                        classroom_assignment: @assignment, completed_at: @clock)
      next if answers == :blank # a blank copy: no answer, no medal

      Array(answers).each_with_index { |correct, index| create_attempt(session:, question: @questions[index], correct:) }
      record_medal(session) # the medal closing records: Bronze at least once the copy is treated
    end
  end

  def assert_bronze_panel
    within "#comprehension_students" do
      click_on "Voir plus (1)" # 3 lignes, puis « Voir plus (n) »
      # rapports-de-classe, Lot C (UDR-0109 §3.1) : chaque nom est le lien vers la fiche de l'élève ; ordre alphabétique, jamais un classement par score.
      assert_equal [ "Bakary Adou", "Aya Konan", "Fanta Sylla", "Paul Zadi" ], all("li a .min-w-0 > span:first-child").map(&:text)
      assert_selector "li", text: /Aya Konan\s+Fait le \d+ \p{L}+\.\s+.*Bronze/m
      assert_no_text(%r{/20})
      assert_no_text(/En baisse|1 session|%|Pas encore fait/)
    end
  end
end
