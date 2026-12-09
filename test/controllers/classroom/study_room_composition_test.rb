require "test_helper"

# Lot D de la Salle de révision (ADR-0153) : figement du sujet, fenêtre serveur, écriture sous verrou, clôture idempotente.
class Classroom::StudyRoomCompositionTest < ActionDispatch::IntegrationTest
  JSON_HEADERS = { "Accept" => "application/json" }.freeze

  # Neutralise le rattrapage à la lecture pour prouver que la fenêtre seule refuse l'écriture, sans clôture déjà passée.
  SkipSettle = Module.new { def settle_session(session) = Thread.current[:skip_settle] ? session : super }
  Classroom::StudyRoomCopiesController.prepend(SkipSettle)

  # Simule la séance supprimée entre sa lecture et le figement du sujet (la course que le verrou doit encaisser).
  VanishSession = Module.new do
    def settle_session(session)
      Orm::StudyRoomSession.where(id: session.id).delete_all if Thread.current[:vanish_session]
      super
    end
  end
  Classroom::StudyRoomCopiesController.prepend(VanishSession)

  setup do
    @course = create_course
    @classroom = create_classroom(level: @course.level, series: @course.series, study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @peer = create_student(classroom: @classroom)
    @teacher = create_teacher(classrooms: [ @classroom ], material: @course.material)
    @starts = Time.zone.now.change(usec: 0) + 10.minutes
    @ends = @starts + 30.minutes
  end

  test "a write one second before the deadline is accepted and one at the exact deadline is refused before any closing ran" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @ends - 1 do
      write(session, revision: 1, answers: { q1: "dernière minute" })
      assert_response :ok
      assert_equal "saved", response.parsed_body["status"]
    end
    travel_to @ends do
      write(session, revision: 2, answers: { q1: "trop tard" })
      assert_response :conflict
      assert_equal "expired", response.parsed_body["status"]
    end
    assert_equal({ "q1" => "dernière minute" }, copy_of(session).answers)
  end

  test "a write at the deadline is refused even when nothing closed the session yet" do
    session = enroll(custom_session)
    sign_in_as @student
    Thread.current[:skip_settle] = true
    travel_to @ends do
      write(session, revision: 1, answers: { q1: "tardive" })
      assert_response :conflict
      assert_nil session.reload.closed_at
    end
    assert_equal 0, Orm::StudyRoomCopy.count
  ensure
    Thread.current[:skip_settle] = nil
  end

  test "a write before the start is refused and nothing is frozen yet" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @starts - 1 do
      write(session, revision: 1, answers: { q1: "avant" })
      assert_response :conflict
      assert_equal 0, Orm::StudyRoomCopy.count
      get study_room_copy_path("classe", @classroom, session)
      assert_redirected_to study_room_session_path("classe", @classroom, session)
    end
    assert_nil session.reload.subject
    travel_to @starts do
      write(session, revision: 1, answers: { q1: "à l'heure" })
      assert_response :ok
    end
  end

  test "an older revision never replaces a newer one and the same revision is idempotent" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @starts + 1.minute do
      write(session, revision: 3, answers: { q1: "récente" })
      write(session, revision: 2, answers: { q1: "ancienne" })
      assert_response :ok
      assert_not response.parsed_body["stored"]
      assert_equal 3, response.parsed_body["revision"]
      write(session, revision: 3, answers: { q1: "répétée" })
      assert_not response.parsed_body["stored"]
    end
    assert_equal [ 3, { "q1" => "récente" } ], copy_of(session).then { [ it.revision, it.answers ] }
  end

  test "each write takes the session lock so that a late write cannot slip in behind the closing" do
    session = enroll(custom_session)
    sign_in_as @student
    statements = []
    subscriber = ActiveSupport::Notifications.subscribe("sql.active_record") { |*, payload| statements << payload[:sql] }
    travel_to @starts + 1.minute do
      write(session, revision: 1, answers: { q1: "x" })
    end
    ActiveSupport::Notifications.unsubscribe(subscriber)
    assert(statements.any? { it.include?("study_room_sessions") && it.include?("FOR UPDATE") })
  end

  test "the closing job runs late and repeatedly, freezes the copies at the deadline and keeps the received version" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @ends - 1 do
      write(session, revision: 1, answers: { q1: "retenue" })
    end
    travel_to @ends + 3.hours do
      2.times { Classroom::CloseStudyRoomSessionJob.perform_now(session.id) }
      assert_in_delta @ends.to_f, session.reload.closed_at.to_f, 1
      assert_in_delta @ends.to_f, copy_of(session).frozen_at.to_f, 1
      write(session, revision: 2, answers: { q1: "modifiée après" })
      assert_response :conflict
    end
    assert_equal({ "q1" => "retenue" }, copy_of(session).answers)
  end

  test "the closing job refuses to run before the deadline" do
    session = enroll(custom_session)
    travel_to @ends - 1 do
      Classroom::CloseStudyRoomSessionJob.perform_now(session.id)
    end
    assert_nil session.reload.closed_at
  end

  test "reading the session after the deadline closes it even though the job never ran" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_session_path("classe", @classroom, session)
      assert_response :ok
      assert_not_nil session.reload.closed_at
    end
  end

  test "scheduling a session plans the closing job at its deadline" do
    sign_in_as @student
    deadline = 40.minutes.from_now.change(sec: 0)
    assert_enqueued_with(job: Classroom::CloseStudyRoomSessionJob, at: deadline) do
      post study_room_sessions_path("classe", @classroom), params: {
        title: "Révision du soir", instructions: "", starts_at: 10.minutes.from_now.strftime("%Y-%m-%dT%H:%M"),
        ends_at: deadline.strftime("%Y-%m-%dT%H:%M"), questions: { "0" => { type: "written", prompt: "Explique", details: "" } }
      }
    end
    assert_response :see_other
    assert_equal deadline, Orm::StudyRoomSession.last.ends_at
  end

  test "the subject is frozen at the first opening and later edits to the lesson do not reach the session" do
    exercise = create_exercise(course: @course, lesson_wide: true, questions: 1)
    session = enroll(lesson_session(exercise))
    sign_in_as @student
    travel_to @starts + 1.minute do
      get study_room_copy_path("classe", @classroom, session)
      assert_response :ok
      assert_select "section#study_room_q1", text: /Question 1/
      exercise.questions.first.update!(content: "<p>Changé après le début</p>")
      get study_room_copy_path("classe", @classroom, session)
      assert_not_includes response.body, "Changé après le début"
      assert_select "body", text: /Question 1/
    end
    assert_equal 1, Orm::StudyRoomSubject.where(study_room_session: session).count
  end

  test "correct answers and explanations never reach the page during the composition" do
    exercise = create_exercise(course: @course, lesson_wide: true, questions: 0)
    create_kind_question(exercise:, question_type: "fill_blank", answers: [ "Yamoussoukro" ], content: "La capitale est ___", explanation: "EXPLICATION SECRETE")
    create_kind_question(exercise:, question_type: "numeric", answers: [ "42" ], content: "Combien ?", numeric_tolerance: 0.5)
    create_kind_question(exercise:, question_type: "ordering", answers: [ "premier", "deuxième", "troisième" ])
    create_kind_question(exercise:, question_type: "matching", answers: [ [ "gauche1", "droite1" ], [ "gauche2", "droite2" ], [ "gauche3", "droite3" ] ])
    create_kind_question(exercise:, question_type: "written", answers: [])
    single = exercise.questions.create!(position: 9, content: "Choix", question_type: "single_choice", explanation: "AUTRE EXPLICATION")
    [ "Juste", "Faux A", "Faux B" ].each_with_index { |text, rank| single.answers.create!(position: rank + 1, content: text, correct: rank.zero?) }
    session = enroll(lesson_session(exercise))
    sign_in_as @student
    travel_to @starts + 1.minute do
      get study_room_copy_path("classe", @classroom, session)
      assert_response :ok
      %w[Yamoussoukro EXPLICATION AUTRE\ EXPLICATION tolerance corrections].each { assert_not_includes response.body, it }
      assert_not_includes response.body.downcase, "correct"
      assert_select "input[type=text][name='answers[q1][]']"
      assert_select "select[name^='answers[q3]']", 3
      assert_select "select[name^='answers[q4]']", 3
      assert_select "textarea[name='answers[q5]']"
      assert_select "input[type=radio][name='answers[q6]']", 3
      assert_select "input[name=?]", "answers[q2][]"
      assert_select "option", text: "droite2"
    end
    frozen = Orm::StudyRoomSubject.find_by!(study_room_session: session)
    assert_equal [ "Yamoussoukro" ], frozen.corrections.dig("q1", "accepted").flatten
    assert_equal "EXPLICATION SECRETE", frozen.corrections.dig("q1", "explanation")
    assert_equal %w[o1], frozen.corrections.dig("q6", "correct")
    assert_equal 3, frozen.corrections.dig("q4", "pairs").size
  end

  test "the statement of an exercise leads its first question, and a numeric question without answer freezes an empty value" do
    exercise = create_exercise(course: @course, lesson_wide: true, questions: 0)
    exercise.update!(statement: "Dans le triangle ABC, on sait que AB = 3.")
    create_kind_question(exercise:, question_type: "numeric", answers: [], content: "Combien ?", numeric_tolerance: 0.5)
    create_kind_question(exercise:, question_type: "written", answers: [])
    session = enroll(lesson_session(exercise))
    sign_in_as @student
    travel_to @starts + 1.minute do
      get study_room_copy_path("classe", @classroom, session)
      assert_response :ok
    end
    frozen = Orm::StudyRoomSubject.find_by!(study_room_session: session)
    assert_equal "Dans le triangle ABC, on sait que AB = 3.", frozen.questions.first["statement"]
    assert_nil frozen.questions.second["statement"]
    assert_equal [ "" ], frozen.corrections.dig("q1", "values")
  end

  test "multiple choice and select formats render with their own fields" do
    exercise = create_exercise(course: @course, lesson_wide: true, questions: 0)
    many = exercise.questions.create!(position: 1, content: "Deux bonnes", question_type: "multiple_correct_2")
    4.times { |rank| many.answers.create!(position: rank + 1, content: "M#{rank}", correct: rank < 2) }
    pick = exercise.questions.create!(position: 2, content: "Choisis ___", question_type: "select")
    3.times { |rank| pick.answers.create!(position: rank + 1, content: "S#{rank}", correct: rank == 1) }
    session = enroll(lesson_session(exercise))
    sign_in_as @student
    travel_to @starts do
      get study_room_copy_path("classe", @classroom, session)
      assert_select "input[type=checkbox][name='answers[q1][]']", 4
      assert_select "select[name='answers[q2][]'] option", 4
    end
    assert_equal %w[o1 o2], Orm::StudyRoomSubject.find_by!(study_room_session: session).corrections.dig("q1", "correct")
  end

  test "an arrival after the start offers to begin with the remaining time" do
    session = custom_session
    sign_in_as @peer
    travel_to @starts + 12.minutes do
      post join_study_room_session_path("classe", @classroom, session)
      get study_room_session_path("classe", @classroom, session)
      assert_select "a#study_room_compose", text: /Commencer, il reste 18 min 00 s/
      get study_room_copy_path("classe", @classroom, session)
      assert_response :ok
      assert_select "#study_room_timer", text: "18 min 00 s"
      assert_select "[data-classroom--study-room-copy-remaining-value=?]", "1080"
    end
  end

  test "resuming shows the saved copy and the compose link says resume" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @starts + 5.minutes do
      write(session, revision: 1, answers: { q1: "ma copie" })
      get study_room_session_path("classe", @classroom, session)
      assert_select "a#study_room_compose", text: "Reprendre ma copie"
      get study_room_copy_path("classe", @classroom, session)
      assert_select "textarea[name='answers[q1]']", text: "ma copie"
      assert_select "[data-classroom--study-room-copy-revision-value=?]", "1"
    end
  end

  test "a removed participant is refused the next write and the composition" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @starts + 1.minute do
      write(session, revision: 1, answers: { q1: "avant le retrait" })
      assert_response :ok
      session.participations.find_by!(student_id: @student.id).update!(removed_at: Time.current, removed_by_id: @teacher.id)
      write(session, revision: 2, answers: { q1: "après le retrait" })
      assert_response :forbidden
      get study_room_copy_path("classe", @classroom, session)
      assert_redirected_to study_room_session_path("classe", @classroom, session)
    end
    assert_equal({ "q1" => "avant le retrait" }, copy_of(session).answers)
  end

  test "only enrolled students compose: others and teachers are refused" do
    session = custom_session
    sign_in_as @peer
    travel_to @starts + 1.minute do
      write(session, revision: 1, answers: { q1: "intrus" })
      assert_response :forbidden
      get study_room_copy_path("classe", @classroom, session)
      assert_redirected_to study_room_session_path("classe", @classroom, session)
      sign_in_as @teacher
      get study_room_copy_path("classe", @classroom, session)
      assert_response :not_found
      write(session, revision: 1, answers: { q1: "prof" })
      assert_response :not_found
    end
    assert_equal 0, Orm::StudyRoomCopy.count
  end

  test "a student whose private room membership is revoked is refused" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    membership = Orm::PrivateStudyRoomMembership.create!(private_study_room: room, student: @peer)
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    Orm::StudyRoomParticipation.create!(study_room_session: session, student: @peer)
    sign_in_as @peer
    travel_to @starts + 1.minute do
      patch study_room_copy_path("privees", room, session), params: { revision: 1, answers: { q1: "ok" } }, headers: JSON_HEADERS
      assert_response :ok
      membership.update!(revoked_at: Time.current)
      patch study_room_copy_path("privees", room, session), params: { revision: 2, answers: { q1: "non" } }, headers: JSON_HEADERS
      assert_response :not_found
    end
  end

  test "malformed answers are refused and the html fallback redirects back with a status" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @starts + 1.minute do
      patch study_room_copy_path("classe", @classroom, session), params: { revision: 1, answers: { q9: "inconnue" } }, headers: JSON_HEADERS
      assert_response :unprocessable_content
      patch study_room_copy_path("classe", @classroom, session), params: { revision: 1, answers: { q9: "inconnue" } }
      assert_redirected_to study_room_copy_path("classe", @classroom, session)
      patch study_room_copy_path("classe", @classroom, session), params: { revision: 1, answers: { q1: "bonne" } }
      assert_redirected_to study_room_copy_path("classe", @classroom, session)
      follow_redirect!
      assert_select "#study_room_save_status", text: "Réponse enregistrée"
    end
    travel_to @ends do
      patch study_room_copy_path("classe", @classroom, session), params: { revision: 2, answers: { q1: "tard" } }
      assert_redirected_to study_room_session_path("classe", @classroom, session)
    end
  end

  test "the waiting screen shows the schedule and a server countdown, the closed screen the retained version" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @starts - 90.seconds do
      get study_room_session_path("classe", @classroom, session)
      assert_select "#study_room_state", text: "En attente du début"
      assert_select "[data-controller='classroom--study-room-countdown'][data-classroom--study-room-countdown-seconds-value=?]", "90"
      assert_select "body", text: /Les rendus ferment à/
      assert_select "a#study_room_compose", count: 0
    end
    travel_to @starts + 1.minute do
      write(session, revision: 1, answers: { q1: "ma version" })
      get study_room_session_path("classe", @classroom, session)
      assert_select "#study_room_state", text: "Séance en cours"
    end
    travel_to @ends + 1.second do
      get study_room_session_path("classe", @classroom, session)
      assert_select "#study_room_state", text: "Séance terminée"
      assert_select "#study_room_retained", text: /ma version/
      assert_select "[data-controller='classroom--study-room-leftovers']"
      get study_room_copy_path("classe", @classroom, session)
      assert_redirected_to study_room_session_path("classe", @classroom, session)
      sign_in_as @teacher
      get study_room_session_path("classe", @classroom, session)
      assert_select "#study_room_retained", count: 0
    end
  end

  test "the closed screen of a participant who never wrote says so and does not show other copies" do
    session = enroll(custom_session)
    Orm::StudyRoomParticipation.create!(study_room_session: session, student: @peer)
    Orm::StudyRoomCopy.create!(study_room_session: session, student: @peer, answers: { "q1" => "copie du camarade" }, revision: 1, saved_at: @starts)
    session.update!(closed_at: @ends)
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_session_path("classe", @classroom, session)
      assert_select "body", text: /Tu n’as rendu aucune copie/
      assert_not_includes response.body, "copie du camarade"
    end
    assert_equal({ "q1" => "copie du camarade" }, copy_of(session, student: @peer).answers)
  end

  test "the copy is never cached, nor the answer to a save" do
    session = enroll(custom_session)
    sign_in_as @student
    travel_to @starts + 1.minute do
      get study_room_copy_path("classe", @classroom, session)
      assert_includes response.headers["Cache-Control"], "no-store"
      write(session, revision: 1, answers: { q1: "x" })
      assert_response :ok
      assert_includes response.headers["Cache-Control"], "no-store"
    end
  end

  test "the session screen formats long remaining times in hours" do
    session = enroll(custom_session(ends_at: @starts + 3.hours + 5.minutes))
    sign_in_as @student
    travel_to @starts + 1.minute do
      get study_room_session_path("classe", @classroom, session)
      assert_select "a#study_room_compose", text: "Composer"
      get study_room_copy_path("classe", @classroom, session)
      assert_select "#study_room_timer", text: "3 h 04 min"
    end
    travel_to @starts + 3.hours + 5.minutes - 20.seconds do
      get study_room_copy_path("classe", @classroom, session)
      assert_select "#study_room_timer", text: "20 s"
    end
  end

  test "a student of another class or another school is refused on read and write and nothing is frozen or stored" do
    session = enroll(custom_session)
    other_class = create_student(classroom: create_classroom(school: @classroom.school, level: @course.level, series: @course.series, study_room_pilot: true))
    other_school = create_student(classroom: create_classroom(level: @course.level, series: @course.series, study_room_pilot: true))
    travel_to @starts + 1.minute do
      [ other_class, other_school ].each do |outsider|
        sign_in_as outsider
        get study_room_copy_path("classe", @classroom, session)
        assert_response :not_found
        write(session, revision: 1, answers: { q1: "intrus" })
        assert_response :not_found
      end
    end
    assert_equal 0, Orm::StudyRoomCopy.count
    assert_equal 0, Orm::StudyRoomSubject.count
  end

  test "a student who is not a member of a private room is refused on read and write" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    sign_in_as @peer
    travel_to @starts + 1.minute do
      get study_room_copy_path("privees", room, session)
      assert_response :not_found
      patch study_room_copy_path("privees", room, session), params: { revision: 1, answers: { q1: "intrus" } }, headers: JSON_HEADERS
      assert_response :not_found
    end
    assert_equal 0, Orm::StudyRoomCopy.count
    assert_equal 0, Orm::StudyRoomSubject.count
  end

  test "a guest teacher with a valid cookie is refused on read and write, and so is one whose invitation was revoked" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    sign_in_as @student
    post issue_private_study_room_path(room), params: { role: "teacher", guest_name: "Professeur invité" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    sign_out
    post study_room_invitation_path, params: { code: }
    assert_redirected_to guest_study_room_path(room)
    travel_to @starts + 1.minute do
      2.times do |round|
        room.invitations.last.update!(revoked_at: Time.current) if round == 1
        get study_room_copy_path("invite", room, session)
        assert_response :not_found
        patch study_room_copy_path("invite", room, session), params: { revision: 1, answers: { q1: "invité" } }, headers: JSON_HEADERS
        assert_response :not_found
      end
    end
    assert_equal 0, Orm::StudyRoomCopy.count
    assert_equal 0, Orm::StudyRoomSubject.count
  end

  # Recette Develop du 2026-12-09, défaut 4 : une question « Vrai ou faux » d'un sujet libre arrivait en zone de texte, sans les deux choix.
  test "a true or false question of a free subject is answered by picking Vrai or Faux, then reads back as the picked word" do
    session = enroll(Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Vrai ou faux", starts_at: @starts, ends_at: @ends,
                                                   custom_questions: [ { "type" => "true_false", "prompt" => "Le Soleil est une étoile.", "details" => "" } ]))
    sign_in_as @student
    travel_to @starts + 1.minute do
      get study_room_copy_path("classe", @classroom, session)
      assert_response :ok
      assert_select "#study_room_q1 input[type=radio][name='answers[q1]']", count: 2
      assert_select "#study_room_q1 label", text: "Vrai"
      assert_select "#study_room_q1 label", text: "Faux"
      assert_select "#study_room_q1 textarea", count: 0

      write(session, revision: 1, answers: { q1: "o1" })
      assert_response :ok
    end
    question = Orm::StudyRoomSubject.find_by!(study_room_session: session).questions.first
    assert_equal "Vrai", ApplicationController.helpers.extend(Classroom::StudyRoomHelper).study_room_answer_text(question, copy_of(session).answers["q1"])
  end

  test "an unknown session is refused on read and write" do
    sign_in_as @student
    travel_to @starts + 1.minute do
      get study_room_copy_path("classe", @classroom, "inconnue")
      assert_response :not_found
      patch study_room_copy_path("classe", @classroom, "inconnue"), params: { revision: 1, answers: { q1: "x" } }, headers: JSON_HEADERS
      assert_response :not_found
    end
    assert_equal 0, Orm::StudyRoomCopy.count
  end

  test "a session deleted while the write is being handled answers not found, as json and as html" do
    sign_in_as @student
    Thread.current[:vanish_session] = true
    travel_to @starts + 1.minute do
      write(custom_session, revision: 1, answers: { q1: "x" })
      assert_response :not_found
      assert_equal "not_found", response.parsed_body["status"]
      html_session = custom_session
      patch study_room_copy_path("classe", @classroom, html_session), params: { revision: 1, answers: { q1: "x" } }
      assert_response :not_found
    end
    assert_equal 0, Orm::StudyRoomCopy.count
  ensure
    Thread.current[:vanish_session] = nil
  end

  private

  def custom_session(ends_at: @ends)
    Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Révision du soir", instructions: "Prends ton cahier", starts_at: @starts,
                                  ends_at:, custom_questions: [ { "type" => "written", "prompt" => "Explique la photosynthèse", "details" => "En trois lignes" } ])
  end

  def lesson_session(exercise)
    Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Depuis la leçon", instructions: "", starts_at: @starts, ends_at: @ends,
                                  course: @course, sheet_key: "sujet-1", exercise_public_ids: [ exercise.public_id ], custom_questions: [])
  end

  def enroll(session, student: @student)
    Orm::StudyRoomParticipation.create!(study_room_session: session, student:)
    session
  end

  def write(session, revision:, answers:)
    patch study_room_copy_path("classe", @classroom, session), params: { revision:, answers: }, headers: JSON_HEADERS
  end

  def copy_of(session, student: @student) = Orm::StudyRoomCopy.find_by!(study_room_session: session, student:)
end
