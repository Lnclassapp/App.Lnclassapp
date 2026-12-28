# L'historique des élèves : joué par les vraies requêtes, à des dates passées (copies, notes, médailles, lacunes, événements).
class ReferenceSeed
  def learning
    thales, poids, cellule = [ :thales, :poids, :cellule ].map { exercises_of(ref(it)).select { |exercise| exercise.status == "published" } }
    # Awa : une lacune ouverte, une lacune comblée, des médailles, une copie recommencée, deux copies en cours.
    play(:awa, thales[0], "2026-11-02 17:00", right: 1)
    play(:awa, thales[0], "2026-11-04 17:00", right: 5, restart: true)
    play(:awa, poids[0], "2026-11-09 18:00", right: 4)
    play(:awa, poids[1], "2026-11-16 18:30", right: 2)
    play(:awa, thales[1], "2026-12-05 09:00", right: 2)
    play(:awa, poids[3], "2026-12-15 19:00", right: 3)
    start(:awa, poids[4], "2026-12-16 07:10")
    start(:awa, thales[2], "2026-11-20 07:10")
    # Sa classe : le devoir passé, des notes étalées, et celui en cours.
    @camarades.first(6).each_with_index do |student, index|
      play(student, thales[0], "2026-12-0#{4 + (index % 4)} 1#{index}:00", right: index)
      play(student, thales[1], "2026-12-15 1#{index}:30", right: 5 - index) if index < 3
    end
    play(:aminata, cellule[0], "2026-12-08 16:00", right: 4)
    play(:aminata, cellule[1], "2026-12-09 16:00", right: 3)
    play(:aminata, cellule[2], "2026-12-15 20:00", right: 3)
    play(@camarades[7], cellule[0], "2026-12-15 21:00", right: 2)
    play(:jean, exercises_of(ref(:barycentre))[0], "2026-12-11 16:00", right: 4)
    start(:jean, exercises_of(ref(:barycentre))[3], "2026-12-16 08:00")
    play(:flore, poids[0], "2026-12-15 16:00", right: 5)
    reads
  end

  def start(student, exercise, time, restart: false)
    student = ref(student) if student.is_a?(Symbol)
    at(time) { request_as(student, :post, "/exercises/#{exercise.public_id}/sessions", restart ? { restart: "true" } : {}) }
    Orm::ExerciseSession.find_by!(student:, exercise:, status: "started")
  end

  # right : nombre de questions justes, les premières ; les autres sont fausses, et la dernière fausse reste vide.
  def play(student, exercise, time, right:, restart: false)
    session = start(student, exercise, time, restart:)
    questions = exercise.questions.order(:position).to_a
    answers = questions.each_with_index.to_h do |question, index|
      blank = index >= right && question == questions.last
      [ question.id.to_s, blank ? {} : response(session, question, index < right) ]
    end
    at("#{time[0, 14]}#{(time[14, 2].to_i + 12).to_s.rjust(2, "0")}") { request_as(session.student, :post, "/sessions/#{session.public_id}/copy", { copy: { answers: } }) }
    raise "copie non rendue #{exercise.title}" unless session.reload.status == "completed"
  end

  # Ce que le formulaire posterait : indices d'affichage pour les choix, l'ordre et relier ; textes ailleurs.
  def response(session, question, correct)
    answers = question.answers.to_a
    ids = answers.map(&:id)
    shown = Entities::Assessment::AnswerShuffle.for(session_id: session.id, question_id: question.id, ids:, avoid: (ids if %w[ordering matching].include?(question.question_type)))
    cases = Entities::Assessment::QuestionKinds::Blanks.cases(answers)
    case question.question_type
    when "single_choice", "true_false", "multiple_correct_2", "multiple_correct_3"
      good, bad = answers.partition(&:correct)
      picked = correct ? good : (bad + good).first(good.size)
      { display_order: picked.map { shown.index(it.id) } }
    when "ordering", "matching" then { display_order: (correct ? ids : ids.rotate).map { shown.index(it) } }
    when "select" then { blanks: cases.each_with_index.to_h { |options, blank| [ blank, shown.index(options.find { it.correct == correct }.id).to_s ] } }
    when "written" then { response_text: "Le noyau garde l'information génétique et commande la cellule." }
    when "notebook" then {}
    else
      texts = cases.map { correct ? it.first.content : "7" }
      texts.size > 1 ? { blanks: texts.each_with_index.to_h { |text, blank| [ blank, text ] } } : { response_text: texts.first }
    end
  end

  def reads
    [ [ :awa, :thales, "2026-11-01 17:00" ], [ :awa, :poids, "2026-12-15 18:50" ], [ :aminata, :cellule, "2026-12-07 16:00" ] ].each do |student, course, time|
      at(time) do
        Orm::Essential.where(course_id: ref(course).id, status: "published").order(:position).first(2).each { create_essential_read(student: ref(student), essential: it) }
        request_as(ref(student), :get, "/courses/#{ref(course).slug}")
      end
    end
    Orm::User.where(id: [ ref(:awa).id, ref(:aminata).id ]).update_all(app_opened_at: NOW - 3.days)
    ref(:awa).update_columns(origin_source: "affiche", origin_campaign: "rentree", origin_visitor_id: "0c0a80f0-0000-4000-8000-000000000001", origin_seen_at: NOW - 72.days)
    Orm::OfflinePackDelivery.create!(student: ref(:awa), exercise: exercises_of(ref(:poids))[4], first_delivered_at: NOW - 2.days, last_delivered_at: NOW - 1.day)
  end
end
