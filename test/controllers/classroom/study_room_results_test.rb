require "test_helper"

# Lots E et F de la Salle de révision (ADR-0153) : réponses des autres, corrigé automatique ou manuel, points par question, note sur 20 et
# classement lu des participants, conservation jusqu'à la fin de l'année scolaire. Chaque rôle est vérifié avant et après la clôture.
class Classroom::StudyRoomResultsTest < ActionDispatch::IntegrationTest
  setup do
    @course = create_course
    @classroom = create_classroom(level: @course.level, series: @course.series, study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @peer = create_student(classroom: @classroom)
    @absent = create_student(classroom: @classroom)
    @peer.update!(first_name: "Zanzibar")
    @student.update!(first_name: "Awa")
    @teacher = create_teacher(classrooms: [ @classroom ], material: @course.material)
    @ends = Time.zone.now.change(usec: 0) + 30.minutes
    @starts = @ends - 30.minutes
  end

  test "before the deadline nobody reads the answers of the others and the exact deadline opens them" do
    session = composed_session
    [ @student, @teacher ].each do |actor|
      sign_in_as actor
      travel_to @ends - 1 do
        get study_room_results_path("classe", @classroom, session)
        assert_redirected_to study_room_session_path("classe", @classroom, session)
      end
    end
    sign_in_as @student
    travel_to @ends do
      assert_nil session.reload.closed_at
      get study_room_results_path("classe", @classroom, session)
      assert_response :ok
      assert_not_nil session.reload.closed_at
      assert_select "#study_room_result_q1", text: /copie du camarade/
    end
  end

  test "an unknown session and a session nobody opened have no results" do
    sign_in_as @teacher
    unopened = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Vide", starts_at: @starts, ends_at: @ends,
                                             custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, "inconnue")
      assert_response :not_found
      get study_room_results_path("classe", @classroom, unopened)
      assert_response :not_found
      get study_room_session_path("classe", @classroom, unopened)
      assert_select "a#study_room_results_link", count: 0
    end
  end

  test "the repository answers nil for a session that does not exist" do
    viewer = Entities::Classroom::StudyRoomViewer.new(user_id: nil, invitation_id: nil, student: false, grader: true)
    repository = Repositories::Classroom::StudyRoomResultsRepository.new
    assert_nil repository.state(session_id: 0, viewer:)
    repository.locked(session_id: 0, viewer:) { |state| assert_nil state }
  end

  test "a participant compares the answers question by question, with a pending key and no grade" do
    session = composed_session
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_response :ok
      assert_includes response.headers["Cache-Control"], "no-store"
      assert_select "#study_room_result_q1", text: /ma copie/
      assert_select "#study_room_result_q1", text: /copie du camarade/
      assert_select "#study_room_key_status", text: "Corrigé à venir"
      assert_select "#study_room_own_grade", count: 0
      assert_select "form", count: 0
      get study_room_session_path("classe", @classroom, session)
      assert_select "a#study_room_results_link"
    end
  end

  test "a member who did not take part sees the subject and the key but never the copies" do
    session = composed_session
    sign_in_as @teacher
    travel_to @ends + 1.minute do
      patch_key(session, "q1" => "Une plante fabrique son sucre.")
      sign_in_as @absent
      get study_room_results_path("classe", @classroom, session)
      assert_response :ok
      assert_select "#study_room_result_q1", text: /Explique la photosynthèse/
      assert_select "#study_room_key_q1", text: /Une plante fabrique son sucre/
      assert_not_includes response.body, "copie du camarade"
      assert_not_includes response.body, "ma copie"
    end
  end

  test "a participant removed from the session is refused before and after the closing" do
    session = composed_session
    Orm::StudyRoomParticipation.find_by!(student: @peer).update!(removed_at: @starts + 1.minute, removed_by: @teacher)
    sign_in_as @peer
    [ @ends - 1, @ends + 1.minute ].each do |at|
      travel_to at do
        get study_room_results_path("classe", @classroom, session)
        assert_response :not_found
      end
    end
    travel_to @ends + 1.minute do
      sign_in_as @student
      get study_room_results_path("classe", @classroom, session)
      assert_not_includes response.body, "copie du camarade"
      assert_not_includes response.body, @peer.first_name
      sign_in_as @teacher
      get study_room_results_path("classe", @classroom, session)
      assert_not_includes response.body, "copie du camarade"
      assert_select "form#study_room_grade_#{@peer.public_id}", count: 0
      patch study_room_grade_path("classe", @classroom, session, @peer), params: { marks: { q1: "correct" } }
      assert_response :not_found
      assert_equal 0, Orm::StudyRoomGrade.count
      sign_in_as @peer
      get study_room_session_path("classe", @classroom, session)
      assert_select "a#study_room_results_link", count: 0
    end
  end

  test "another class, another school and anonymous visitors are refused" do
    session = composed_session
    other_class = create_student(classroom: create_classroom(school: @classroom.school, level: @course.level, series: @course.series, study_room_pilot: true))
    other_school = create_student(classroom: create_classroom(level: @course.level, series: @course.series, study_room_pilot: true))
    travel_to @ends + 1.minute do
      [ other_class, other_school ].each do |outsider|
        sign_in_as outsider
        get study_room_results_path("classe", @classroom, session)
        assert_response :not_found
        patch study_room_answer_key_path("classe", @classroom, session), params: { entries: { q1: "x" } }
        assert_response :not_found
      end
      sign_out
      get study_room_results_path("classe", @classroom, session)
      assert_response :redirect
    end
    assert_equal 0, Orm::StudyRoomAnswerKey.count
  end

  test "a private room reads the results of its members only" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    Orm::PrivateStudyRoomMembership.create!(private_study_room: room, student: @peer)
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    [ @student, @peer ].each { take_part(session, it, "q1" => "réponse de #{it.first_name}") }
    travel_to @ends + 1.minute do
      sign_in_as @peer
      get study_room_results_path("privees", room, session)
      assert_select "#study_room_result_q1", text: /réponse de #{@student.first_name}/
      sign_in_as @absent
      get study_room_results_path("privees", room, session)
      assert_response :not_found
      sign_in_as @teacher
      get study_room_results_path("privees", room, session)
      assert_response :not_found
    end
  end

  test "a guest teacher reads and grades, the student organizer publishes the key, a revoked invitation is refused" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    take_part(session, @student, "q1" => "copie de l'organisateur")
    sign_in_as @student
    post issue_private_study_room_path(room), params: { role: "teacher", guest_name: "Professeur invité" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    travel_to @ends + 1.minute do
      patch study_room_answer_key_path("privees", room, session), params: { entries: { q1: "Corrigé de l'élève organisateur" } }
      assert_redirected_to study_room_results_path("privees", room, session)
      assert_equal @student.id, Orm::StudyRoomAnswerKey.first.published_by_id
      sign_out
      post study_room_invitation_path, params: { code: }
      get study_room_results_path("invite", room, session)
      assert_response :ok
      assert_select "#study_room_result_q1", text: /copie de l'organisateur/
      assert_select "form#study_room_grade_#{@student.public_id}"
      patch study_room_grade_path("invite", room, session, @student), params: { marks: { q1: "correct" }, comment: "Bien" }
      assert_redirected_to study_room_results_path("invite", room, session)
      assert_equal room.invitations.last.id, Orm::StudyRoomGrade.first.graded_by_invitation_id
      room.invitations.last.update!(revoked_at: Time.current)
      get study_room_results_path("invite", room, session)
      assert_response :not_found
      patch study_room_grade_path("invite", room, session, @student), params: { marks: { q1: "correct" } }
      assert_response :not_found
    end
    assert_equal BigDecimal("20"), Orm::StudyRoomGrade.first.mark
  end

  test "a guest teacher publishes the key of the room" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    take_part(session, @student, "q1" => "x")
    sign_in_as @student
    post issue_private_study_room_path(room), params: { role: "teacher", guest_name: "Professeur invité" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    sign_out
    post study_room_invitation_path, params: { code: }
    travel_to @ends + 1.minute do
      patch study_room_answer_key_path("invite", room, session), params: { entries: { q1: "Corrigé invité" } }
      assert_redirected_to study_room_results_path("invite", room, session)
    end
    assert_equal room.invitations.last.id, Orm::StudyRoomAnswerKey.first.published_by_invitation_id
  end

  test "a teacher publishes the manual key once and marks each answer right or wrong; the mark is computed and everyone ranked reads the ranking" do
    session = composed_session(questions: 2)
    sign_in_as @teacher
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_result_q1", text: /ma copie/
      assert_select "#study_room_result_q1", text: /copie du camarade/
      assert_select "form#study_room_publish_key"
      assert_select "#study_room_ranking li", count: 2
      assert_select "#study_room_ranking", text: /Non noté/
      patch_key(session, "q1" => "Le corrigé du professeur")
      assert_redirected_to study_room_results_path("classe", @classroom, session)
      patch_key(session, "q1" => "Un second corrigé")
      assert_redirected_to study_room_results_path("classe", @classroom, session)
      assert_equal "Un corrigé était déjà publié : le tien n’a pas été enregistré.", flash[:alert]
      assert_equal({ "q1" => "Le corrigé du professeur" }, Orm::StudyRoomAnswerKey.first.entries)
      patch study_room_grade_path("classe", @classroom, session, @student), params: { marks: { q1: "correct", q2: "wrong" }, comment: "Bonne copie" }
      assert_redirected_to study_room_results_path("classe", @classroom, session)
      patch study_room_grade_path("classe", @classroom, session, @peer), params: { marks: { q1: "wrong", q2: "wrong" } }
      get study_room_results_path("classe", @classroom, session)
      assert_select "form#study_room_grade_#{@student.public_id}"
      assert_select "form#study_room_grade_#{@student.public_id} input[type=radio][name='marks[q1]'][value=correct][checked]"
      assert_select "form#study_room_grade_#{@student.public_id} input[type=radio][name='marks[q2]'][value=wrong][checked]"
      assert_select "form#study_room_grade_#{@student.public_id} input[type=number], form#study_room_grade_#{@student.public_id} input[type=text], form#study_room_grade_#{@student.public_id} input[name^='points'], form#study_room_grade_#{@student.public_id} input[name=mark]", count: 0
      assert_select "form#study_room_grade_#{@student.public_id}", text: /Question 1 · 10 points/
      assert_select "form#study_room_publish_key", count: 0
      assert_select "#study_room_ranking li:first-child", text: /#{@student.first_name} #{@student.last_name}.*10 sur 20/m
      assert_select "#study_room_ranking li:last-child", text: /#{@peer.first_name} #{@peer.last_name}.*0 sur 20/m
      sign_in_as @student
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_key_status", text: "Corrigé publié"
      assert_select "#study_room_own_grade", text: /10 sur 20/
      assert_select "#study_room_own_grade", text: /Bonne copie/
      assert_select "#study_room_ranking li:first-child", text: /Toi.*10 sur 20/m
      assert_select "#study_room_ranking li:last-child", text: /#{@peer.first_name} #{@peer.last_name.first}\..*0 sur 20/m
      assert_not_includes response.body, @peer.last_name
      sign_in_as @peer
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_own_grade", text: /0 sur 20/
      assert_not_includes response.body, "Bonne copie"
    end
    assert_equal [ BigDecimal("10"), BigDecimal("0") ], Orm::StudyRoomGrade.order(:id).map(&:mark)
    assert_equal({ "q1" => 10.0, "q2" => 0.0 }, Orm::StudyRoomGrade.order(:id).first.question_points)
  end

  test "the ranking puts the highest mark first, ties share a rank and unmarked copies come last" do
    session = composed_session
    third = create_student(classroom: @classroom)
    third.update!(first_name: "Quetzal")
    take_part(session, third, "q1" => "troisième copie")
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @student, mark: 20, question_points: { "q1" => 20 }, graded_by: @teacher)
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @peer, mark: 20, question_points: { "q1" => 20 }, graded_by: @teacher)
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      ranks = css_select("#study_room_ranking li").map { it.text.squish }
      assert_equal 3, ranks.size
      assert_match(/\A1 Toi 20 sur 20\z/, ranks[0])
      assert_match(/\A1 #{@peer.first_name} .*20 sur 20\z/, ranks[1])
      assert_match(/#{third.first_name} .*Non noté\z/, ranks[2])
    end
  end

  test "an absent member reads the ranking of the participants and himself at zero, a removed student and an outsider read nothing" do
    session = composed_session
    third = create_student(classroom: @classroom)
    third.update!(first_name: "Quetzal")
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @student, mark: 20, question_points: { "q1" => 20 }, graded_by: @teacher)
    Orm::StudyRoomParticipation.find_by!(student: @peer).update!(removed_at: @starts + 1.minute, removed_by: @teacher)
    travel_to @ends + 1.minute do
      sign_in_as @absent
      get study_room_results_path("classe", @classroom, session)
      assert_response :ok
      assert_select "#study_room_ranking li", count: 2
      assert_select "#study_room_ranking li:first-child", text: /#{@student.first_name} #{@student.last_name.first}\..*20 sur 20/m
      assert_select "#study_room_ranking li:last-child", text: /Toi.*0 sur 20/m
      assert_not_includes response.body, @peer.first_name
      assert_not_includes response.body, third.first_name
      assert_not_includes response.body, "ma copie"
      assert_select "#study_room_result_q1 ul", count: 0
      assert_select "[id^=study_room_own_]", count: 0
      sign_in_as @peer
      get study_room_results_path("classe", @classroom, session)
      assert_response :not_found
      assert_not_includes response.body, "20 sur 20"
      sign_in_as create_student(classroom: create_classroom(school: @classroom.school, level: @course.level, series: @course.series, study_room_pilot: true))
      get study_room_results_path("classe", @classroom, session)
      assert_response :not_found
      assert_not_includes response.body, "20 sur 20"
      sign_in_as @student
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_ranking li", count: 1
      assert_not_includes response.body, @peer.first_name
    end
  end

  test "the participant reads the grade, the ranking, then each question folded: answer, points and key" do
    session = composed_session(questions: 2)
    Orm::StudyRoomAnswerKey.create!(study_room_session: session, entries: { "q1" => "Corrigé un", "q2" => "Corrigé deux" }, published_by: @teacher, published_at: @ends)
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @student, mark: 10, question_points: { "q1" => 10, "q2" => 0 }, graded_by: @teacher)
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_questions details", count: 2
      assert_select "#study_room_result_q1 summary", text: %r{10/10}
      assert_select "#study_room_result_q2 summary", text: %r{0/10}
      assert_select "#study_room_own_q1", text: /ma copie.*10 sur 10 points/m
      assert_select "#study_room_own_q2", text: /0 sur 10 points/
      assert_select "#study_room_key_q1", text: /Corrigé un/
      assert_select "#study_room_key_q2", text: /Corrigé deux/
      assert_not_includes css_select("#study_room_own_q1").text, "copie du camarade"
      body = response.body
      assert_operator body.index("study_room_own_grade"), :<, body.index("study_room_ranking")
      assert_operator body.index("study_room_ranking"), :<, body.index("study_room_result_q1")
    end
    sign_in_as @absent
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_select "[id^=study_room_own_]", count: 0
    end
  end

  test "a comment alone never touches the marks already given, on a free subject or a lesson subject" do
    session = composed_session(questions: 2)
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @student, mark: 14, question_points: {}, graded_by: @teacher)
    sign_in_as @teacher
    travel_to @ends + 1.minute do
      patch study_room_grade_path("classe", @classroom, session, @student), params: { comment: "Seulement un mot" }
      assert_redirected_to study_room_results_path("classe", @classroom, session)
      patch study_room_grade_path("classe", @classroom, session, @student), params: { marks: { q1: "", q2: "" }, comment: "Toujours un mot" }
      assert_redirected_to study_room_results_path("classe", @classroom, session)
    end
    grade = Orm::StudyRoomGrade.find_by!(student: @student)
    assert_equal [ BigDecimal("14"), {}, "Toujours un mot" ], [ grade.mark, grade.question_points, grade.comment ]
    lesson = lesson_session
    Orm::StudyRoomGrade.create!(study_room_session: lesson, student: @student, mark: 14, question_points: {}, graded_by: @teacher)
    travel_to @ends + 1.minute do
      patch study_room_grade_path("classe", @classroom, lesson, @student), params: { comment: "Revois la leçon" }
      assert_redirected_to study_room_results_path("classe", @classroom, lesson)
    end
    grade = Orm::StudyRoomGrade.find_by!(study_room_session: lesson, student: @student)
    assert_equal [ BigDecimal("14"), "Revois la leçon" ], [ grade.mark, grade.comment ]
  end

  test "a marks parameter that is not a hash is refused and the grade stays as it was" do
    session = composed_session
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @student, mark: 20, question_points: { "q1" => 20.0 }, graded_by: @teacher)
    sign_in_as @teacher
    travel_to @ends + 1.minute do
      [ { marks: "foo", comment: "x" }, { marks: [ "x" ], comment: "x" }, { marks: "", comment: "x" } ].each do |params|
        patch study_room_grade_path("classe", @classroom, session, @student), params: params
        assert_redirected_to study_room_results_path("classe", @classroom, session)
        assert_equal "La note n’a pas pu être enregistrée. Vérifie la note et l’appréciation.", flash[:alert]
      end
    end
    grade = Orm::StudyRoomGrade.find_by!(student: @student)
    assert_equal [ BigDecimal("20"), { "q1" => 20.0 }, nil ], [ grade.mark, grade.question_points, grade.comment ]
  end

  test "on a lesson subject the corrector has no marking control, a mark is refused and an old hand-typed mark is ignored for the computed one" do
    session = lesson_session
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @student, mark: 14, question_points: {}, comment: "Ancienne note", graded_by: @teacher)
    sign_in_as @teacher
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      form = "form#study_room_grade_#{@student.public_id}"
      assert_select form
      assert_select "#{form} input[type=radio], #{form} input[type=number], #{form} input[type=text]", count: 0
      assert_select "#{form} textarea[name=comment]"
      assert_select "#study_room_ranking li:first-child", text: /20 sur 20/
      assert_not_includes response.body, "14 sur 20"
      patch study_room_grade_path("classe", @classroom, session, @student), params: { marks: { q1: "correct" } }
      assert_redirected_to study_room_results_path("classe", @classroom, session)
      assert_equal "La note n’a pas pu être enregistrée. Vérifie la note et l’appréciation.", flash[:alert]
      sign_in_as @student
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_own_grade", text: /20 sur 20/
      assert_select "#study_room_own_grade", text: /Ancienne note/
      assert_not_includes response.body, "14 sur 20"
    end
  end

  test "a private room ranking lists an absent member at zero and shortens the names of the others" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    Orm::PrivateStudyRoomMembership.create!(private_study_room: room, student: @peer)
    Orm::PrivateStudyRoomMembership.create!(private_study_room: room, student: @absent)
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    @peer.update!(last_name: "Zorrino")
    @student.update!(last_name: "Quenum")
    [ @student, @peer ].each { take_part(session, it, "q1" => "secret-abc") }
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @peer, mark: 20, question_points: { "q1" => 20 }, graded_by: @student)
    sign_in_as @absent
    travel_to @ends + 1.minute do
      get study_room_results_path("privees", room, session)
      assert_response :ok
      ranks = css_select("#study_room_ranking li").map { it.text.squish }
      assert_equal 3, ranks.size
      assert_match(/\A1 #{@peer.first_name} #{@peer.last_name.first}\. 20 sur 20\z/, ranks[0])
      assert_match(/\A2 Toi 0 sur 20\z/, ranks[1])
      assert_match(/#{@student.first_name} #{@student.last_name.first}\. Non noté\z/, ranks[2])
      assert_not_includes response.body, @peer.last_name
      assert_not_includes response.body, "secret-abc"
    end
  end

  test "the database refuses a mark out of 0..20 and points that are not an object" do
    session = composed_session
    grade = Orm::StudyRoomGrade.new(study_room_session: session, student: @student, graded_by: @teacher, mark: 21)
    assert_raises(ActiveRecord::StatementInvalid) { grade.save!(validate: false) }
    grade = Orm::StudyRoomGrade.new(study_room_session: session, student: @student, graded_by: @teacher, mark: 10, question_points: [ 1 ])
    assert_raises(ActiveRecord::StatementInvalid) { grade.save!(validate: false) }
  end

  # Recette Develop du 2026-12-09, défaut 2 et 6 : 18 participants × 12 questions faisaient 28 900 px à 390 px, et deux « Bintou D. » se suivaient.
  test "a long session folds the ranking and the answers behind « Voir plus », keeps the reader visible and tells homonyms apart" do
    session = composed_session
    [ %w[Bintou Diallo], %w[Bintou Doumbia], %w[Moussa Traoré], %w[Fatou Bamba], %w[Fatou Bamba] ].each_with_index do |(first, last), index|
      take_part(session, create_student(classroom: @classroom).tap { it.update!(first_name: first, last_name: last) }, "q1" => "réponse #{index}")
    end
    session.copies.each_with_index { |copy, index| Orm::StudyRoomGrade.create!(study_room_session: session, student: copy.student, mark: index.zero? ? 1 : 20 - index, graded_by: @teacher) }
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_ranking li", count: 7
      assert_select "#study_room_ranking li:not([hidden])", count: 4
      assert_select "#study_room_ranking li:not([hidden])", text: /Toi/
      assert_select "#study_room_ranking button", text: "Voir plus (3)"
      names = css_select("#study_room_ranking li").map { it.text.squish }
      assert(names.any? { it.include?("Bintou D. 1") } && names.any? { it.include?("Bintou D. 2") }, names.inspect)
      assert(names.any? { it.include?("Fatou B. 1") } && names.any? { it.include?("Fatou B. 2") }, names.inspect)
      %w[Diallo Doumbia Bamba Di. Do.].each { assert_not_includes response.body, it }
      assert_select "#study_room_result_q1 ul li", count: 6
      assert_select "#study_room_result_q1 ul li[hidden]", count: 3
      assert_select "#study_room_result_q1 button", text: "Voir plus (3)"
    end
  end

  test "an ungraded manual copy shows the answer and the key without points" do
    session = composed_session
    Orm::StudyRoomAnswerKey.create!(study_room_session: session, entries: { "q1" => "Corrigé un" }, published_by: @teacher, published_at: @ends)
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_own_q1", text: /ma copie/
      assert_select "#study_room_key_q1", text: /Corrigé un/
      assert_select "#study_room_result_q1", text: /points/, count: 0
      assert_select "#study_room_own_grade", count: 0
      assert_select "#study_room_ranking", text: /Non noté/
    end
  end

  test "a teacher of the same school who is not assigned to the class reads, publishes and grades nothing" do
    session = composed_session
    elsewhere = create_classroom(school: @classroom.school, level: @course.level, series: @course.series, study_room_pilot: true)
    stranger = create_teacher(classrooms: [ elsewhere ], material: @course.material)
    sign_in_as stranger
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_response :not_found
      patch study_room_answer_key_path("classe", @classroom, session), params: { entries: { q1: "x" } }
      assert_response :not_found
      patch study_room_grade_path("classe", @classroom, session, @student), params: { marks: { q1: "correct" } }
      assert_response :not_found
    end
    assert_equal 0, Orm::StudyRoomAnswerKey.count + Orm::StudyRoomGrade.count
  end

  test "an invitation with the student role reads no copy and grades nothing" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    take_part(session, @student, "q1" => "copie de l'organisateur")
    sign_in_as @student
    post issue_private_study_room_path(room), params: { role: "student", guest_name: "Camarade invité" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    sign_out
    post study_room_invitation_path, params: { code: }
    travel_to @ends + 1.minute do
      get study_room_results_path("invite", room, session)
      assert_response :not_found
      patch study_room_grade_path("invite", room, session, @student), params: { marks: { q1: "correct" } }
      assert_response :not_found
      patch study_room_answer_key_path("invite", room, session), params: { entries: { q1: "x" } }
      assert_response :not_found
    end
    assert_equal 0, Orm::StudyRoomAnswerKey.count + Orm::StudyRoomGrade.count
  end

  test "a member of a private room who did not take part sees the subject and the key but not the copies" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    Orm::PrivateStudyRoomMembership.create!(private_study_room: room, student: @absent)
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Explique la photosynthèse", "details" => "" } ])
    take_part(session, @student, "q1" => "copie de l'organisateur")
    Orm::StudyRoomAnswerKey.create!(study_room_session: session, entries: { "q1" => "Le corrigé de la salle" }, published_by: @student, published_at: @ends)
    sign_in_as @absent
    travel_to @ends + 1.minute do
      get study_room_results_path("privees", room, session)
      assert_response :ok
      assert_select "#study_room_result_q1", text: /Explique la photosynthèse/
      assert_select "#study_room_key_q1", text: /Le corrigé de la salle/
      assert_not_includes response.body, "copie de l'organisateur"
    end
  end

  test "before the closing an absent member, a guest teacher and the student organizer are refused" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    Orm::PrivateStudyRoomMembership.create!(private_study_room: room, student: @absent)
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Privée", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    take_part(session, @student, "q1" => "x")
    sign_in_as @student
    post issue_private_study_room_path(room), params: { role: "teacher", guest_name: "Professeur invité" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    travel_to @ends - 1 do
      patch study_room_answer_key_path("privees", room, session), params: { entries: { q1: "trop tôt" } }
      assert_redirected_to study_room_session_path("privees", room, session)
      sign_in_as @absent
      get study_room_results_path("privees", room, session)
      assert_redirected_to study_room_session_path("privees", room, session)
      sign_out
      post study_room_invitation_path, params: { code: }
      get study_room_results_path("invite", room, session)
      assert_redirected_to study_room_session_path("invite", room, session)
      patch study_room_answer_key_path("invite", room, session), params: { entries: { q1: "trop tôt" } }
      assert_redirected_to study_room_session_path("invite", room, session)
      patch study_room_grade_path("invite", room, session, @student), params: { marks: { q1: "correct" } }
      assert_redirected_to study_room_session_path("invite", room, session)
    end
    assert_equal 0, Orm::StudyRoomAnswerKey.count + Orm::StudyRoomGrade.count
  end

  test "a student who took part reads the text of the manual key" do
    session = composed_session
    Orm::StudyRoomAnswerKey.create!(study_room_session: session, entries: { "q1" => "Le corrigé du professeur" }, published_by: @teacher, published_at: @ends)
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_key_q1", text: /Le corrigé du professeur/
    end
  end

  test "a student cannot publish a key or grade, and writes are refused before the closing" do
    session = composed_session
    sign_in_as @student
    travel_to @ends + 1.minute do
      patch study_room_answer_key_path("classe", @classroom, session), params: { entries: { q1: "x" } }
      assert_response :not_found
      patch study_room_grade_path("classe", @classroom, session, @peer), params: { marks: { q1: "correct" } }
      assert_response :not_found
    end
    sign_in_as @teacher
    travel_to @ends - 1 do
      patch study_room_answer_key_path("classe", @classroom, session), params: { entries: { q1: "trop tôt" } }
      assert_redirected_to study_room_session_path("classe", @classroom, session)
      patch study_room_grade_path("classe", @classroom, session, @peer), params: { marks: { q1: "correct" } }
      assert_redirected_to study_room_session_path("classe", @classroom, session)
    end
    assert_equal 0, Orm::StudyRoomAnswerKey.count + Orm::StudyRoomGrade.count
  end

  test "invalid keys and grades are refused with a message and a grade needs an enrolled student" do
    session = composed_session
    sign_in_as @teacher
    travel_to @ends + 1.minute do
      patch_key(session, "q9" => "inconnue")
      assert_redirected_to study_room_results_path("classe", @classroom, session)
      patch_key(session, "q1" => "  ")
      assert_equal "Le corrigé n’a pas pu être publié. Vérifie le texte.", flash[:alert]
      [ { marks: { q1: "excellent" } }, { marks: { q9: "correct" } }, { marks: { q1: "" }, comment: "" }, { comment: "x" * 1001 }, {} ].each do |params|
        patch study_room_grade_path("classe", @classroom, session, @student), params: params
        assert_equal "La note n’a pas pu être enregistrée. Vérifie la note et l’appréciation.", flash[:alert]
      end
      patch study_room_grade_path("classe", @classroom, session, @absent), params: { marks: { q1: "correct" } }
      assert_response :not_found
      patch study_room_grade_path("classe", @classroom, session, "inconnu"), params: { marks: { q1: "correct" } }
      assert_response :not_found
      patch study_room_grade_path("classe", @classroom, session, @student), params: { marks: { q1: "" }, comment: "Revue" }
      assert_redirected_to study_room_results_path("classe", @classroom, session)
    end
    assert_equal 0, Orm::StudyRoomAnswerKey.count
    assert_nil Orm::StudyRoomGrade.first.mark
    assert_equal "Revue", Orm::StudyRoomGrade.first.comment
  end

  test "a lesson subject is corrected automatically at the closing and nobody publishes a manual key on it" do
    exercise = create_exercise(course: @course, lesson_wide: true, questions: 0)
    single = exercise.questions.create!(position: 1, content: "Choix", question_type: "single_choice", points: 2, explanation: "Parce que")
    [ "Juste", "Faux" ].each_with_index { |text, rank| single.answers.create!(position: rank + 1, content: text, correct: rank.zero?) }
    create_kind_question(exercise:, question_type: "fill_blank", answers: [ "Yamoussoukro" ], content: "La capitale est ___")
    create_kind_question(exercise:, question_type: "written", answers: [])
    session = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Depuis la leçon", starts_at: @starts, ends_at: @ends,
                                            course: @course, sheet_key: "sujet-1", exercise_public_ids: [ exercise.public_id ], custom_questions: [])
    take_part(session, @student, "q1" => "o1", "q2" => [ "yamoussoukro" ], "q3" => "rédigé")
    take_part(session, @peer, "q1" => "o2", "q2" => [ "Abidjan" ])
    sign_in_as @student
    travel_to @ends + 1.minute do
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_key_status", text: "Corrigé automatique"
      assert_select "#study_room_key_q1", text: /Juste/
      assert_select "#study_room_key_q1", text: /Parce que/
      assert_select "#study_room_key_q2", text: /Yamoussoukro/
      assert_select "#study_room_own_grade", text: /20 sur 20/
      assert_select "#study_room_own_q1", text: /Juste.*10 sur 10 points/m
      assert_select "#study_room_own_q3", text: /rédigé/
      assert_select "#study_room_own_q3", text: /points/, count: 0
      assert_select "#study_room_ranking li", count: 2
      assert_select "#study_room_ranking li:last-child", text: /0 sur 20/
      assert_select "#study_room_verdict_q1", text: "Juste"
      assert_select "#study_room_verdict_q2", text: "Juste"
      assert_select "#study_room_verdict_q3", count: 0
      assert_select "[id^=study_room_verdict_]", count: 2
      sign_in_as @peer
      get study_room_results_path("classe", @classroom, session)
      assert_select "#study_room_verdict_q1", text: "À revoir"
      assert_select "#study_room_verdict_q2", text: "À revoir"
      sign_in_as @teacher
      get study_room_results_path("classe", @classroom, session)
      assert_select "form#study_room_publish_key", count: 0
      patch_key(session, "q1" => "x")
      assert_response :not_found
    end
    assert_equal 0, Orm::StudyRoomAnswerKey.count
  end

  test "retention ends with the school year: the results are refused and the purge removes them" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    session = Orm::StudyRoomSession.create!(private_study_room: room, organizer: @student, title: "Révision du soir", starts_at: @starts, ends_at: @ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    take_part(session, @student, "q1" => "ma copie")
    Orm::StudyRoomAnswerKey.create!(study_room_session: session, entries: { "q1" => "k" }, published_by: @student, published_at: @ends)
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @student, mark: 10, graded_by: @student)
    next_year = Time.zone.local(Entities::Classroom::SchoolYear.current(@ends.to_date).split("-").last.to_i, 9, 1, 6)
    travel_to next_year - 7.hours do
      sign_in_as @student
      get study_room_results_path("privees", room, session)
      assert_response :ok
      Classroom::PurgeStudyRoomResultsJob.perform_now
      assert_equal 1, Orm::StudyRoomCopy.count
    end
    travel_to next_year do
      sign_in_as @student
      get study_room_results_path("privees", room, session)
      assert_redirected_to study_room_session_path("privees", room, session)
      get study_room_session_path("privees", room, session)
      assert_select "#study_room_results_link", count: 0
      assert_select "#study_room_retention_over"
      assert_select "#study_room_retained", count: 0
      get study_room_sessions_path("privees", room)
      assert_not_includes response.body, "Révision du soir"
      Classroom::PurgeStudyRoomResultsJob.perform_now
    end
    assert_equal [ 0, 0, 0, 0 ], [ Orm::StudyRoomCopy, Orm::StudyRoomSubject, Orm::StudyRoomAnswerKey, Orm::StudyRoomGrade ].map(&:count)
    assert Orm::StudyRoomSession.exists?(session.id)
  end

  private

  def composed_session(questions: 1)
    prompts = [ "Explique la photosynthèse", "Décris la respiration" ].first(questions)
    session = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Révision du soir", starts_at: @starts, ends_at: @ends,
                                            custom_questions: prompts.map { { "type" => "written", "prompt" => it, "details" => "" } })
    take_part(session, @student, "q1" => "ma copie")
    take_part(session, @peer, "q1" => "copie du camarade")
    session
  end

  def lesson_session
    exercise = create_exercise(course: @course, lesson_wide: true, questions: 0)
    single = exercise.questions.create!(position: 1, content: "Choix", question_type: "single_choice", points: 2)
    [ "Juste", "Faux" ].each_with_index { |text, rank| single.answers.create!(position: rank + 1, content: text, correct: rank.zero?) }
    session = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Depuis la leçon", starts_at: @starts, ends_at: @ends,
                                            course: @course, sheet_key: "sujet-1", exercise_public_ids: [ exercise.public_id ], custom_questions: [])
    take_part(session, @student, "q1" => "o1")
    session
  end

  def take_part(session, student, answers)
    Orm::StudyRoomParticipation.create!(study_room_session: session, student:)
    unless Orm::StudyRoomSubject.exists?(study_room_session: session)
      built = Queries::Classroom::StudyRoomSubjectBuilder.new.call(session)
      Orm::StudyRoomSubject.create!(study_room_session: session, questions: built.questions, corrections: built.corrections, frozen_at: @starts)
    end
    Orm::StudyRoomCopy.create!(study_room_session: session, student:, answers:, revision: 1, saved_at: @starts + 5.minutes, frozen_at: @ends)
  end

  def patch_key(session, entries)
    patch study_room_answer_key_path("classe", @classroom, session), params: { entries: }
  end
end
