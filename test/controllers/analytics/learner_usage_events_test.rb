require "test_helper"

# Lot E5 (pilotage-produit), ADR-XXXX-evenements-d-usage-v2 §4.2 : les faits de comportement de l'élève s'écrivent par un use case,
# après l'autorisation, une fois, sous le bon compte, avec des propriétés fermées. Un accès refusé n'écrit rien.
class Analytics::LearnerUsageEventsTest < ActionDispatch::IntegrationTest
  setup do
    @essential = create_essential(name: "Division cellulaire")
    @classroom = create_classroom(level: @essential.course.level)
    @student = create_student(classroom: @classroom, first_name: "Mariam", last_name: "Traoré")
    @exercise = create_exercise(essential: @essential, title: "Méiose", questions: 2)
    @session = create_exercise_session(student: @student, exercise: @exercise, status: "completed", score_percent: 100)
    @questions = @exercise.questions.order(:position).to_a
    @questions.each { create_attempt(session: @session, question: it, correct: true) }
  end

  def events(name) = Orm::AnalyticsEvent.where(name:)
  def result_path = exercise_session_result_path(@session.public_id)

  # --- correction_opened ---------------------------------------------------------------------------------------------------

  test "le corrigé de sa copie écrit correction_opened pour l'élève, une fois par copie, avec l'exercice et la médaille" do
    sign_in_as @student

    2.times { get result_path }

    assert_response :success
    event = events("correction_opened").sole
    assert_equal [ @student.id, "student", @classroom.id, "corr:#{@session.public_id}", { "exercise_id" => @exercise.id, "medal" => "diamond" } ],
                 [ event.user_id, event.role, event.classroom_id, event.dedup_key, event.properties ]
  end

  test "une copie vide (sans médaille) et un élève sans classe principale écrivent correction_opened sans médaille ni classe" do
    loner = create_student(classroom: @classroom)
    Orm::ClassroomStudent.where(student_id: loner.id).update_all(primary: false)
    blank = create_exercise_session(student: loner, exercise: @exercise, status: "completed", score_percent: 0)
    sign_in_as loner

    get exercise_session_result_path(blank.public_id)

    assert_response :success
    event = events("correction_opened").sole
    assert_equal [ nil, { "exercise_id" => @exercise.id, "medal" => nil } ], [ event.classroom_id, event.properties ]
  end

  test "l'enseignant ou l'équipe qui lit la copie n'écrit pas correction_opened" do
    sign_in_as create_teacher(school: @classroom.school, classrooms: [ @classroom ])
    get result_path
    assert_response :success

    sign_in_as create_team_member
    get result_path

    assert_response :success
    assert_equal 0, events("correction_opened").count
  end

  test "un accès refusé, une copie en cours ou un visiteur n'écrit pas correction_opened" do
    sign_in_as create_student(classroom: @classroom)
    get result_path
    assert_response :forbidden
    sign_out

    get result_path
    assert_response :redirect

    sign_in_as @student
    get exercise_session_result_path(create_exercise_session(student: @student, exercise: @exercise).public_id)
    assert_response :redirect

    assert_equal 0, events("correction_opened").count
  end

  # --- offline_copy_downloaded ---------------------------------------------------------------------------------------------

  test "la remise du paquet hors ligne écrit offline_copy_downloaded pour l'élève, une fois par exercice et par jour" do
    sign_in_as @student

    2.times { get offline_pack_exercise_path(@exercise.public_id) }

    assert_response :success
    event = events("offline_copy_downloaded").sole
    assert_equal [ @student.id, "student", "offdl:#{@student.id}:#{@exercise.id}:#{Time.current.utc.to_date.iso8601}", { "exercise_id" => @exercise.id } ],
                 [ event.user_id, event.role, event.dedup_key, event.properties ]
  end

  test "un paquet refusé ou sans trace de remise n'écrit pas offline_copy_downloaded" do
    sign_in_as create_teacher
    get offline_pack_exercise_path(@exercise.public_id)
    assert_response :forbidden

    sign_in_as @student
    get offline_pack_exercise_path("inconnu0000000")
    assert_response :not_found

    reported = []
    subscriber = Class.new { define_method(:report) { |error, **| reported << error } }.new
    Rails.error.subscribe(subscriber)
    stub_any_instance(Repositories::Assessment::OfflinePackDeliveryRepository, :record, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get offline_pack_exercise_path(@exercise.public_id)
    end
    Rails.error.unsubscribe(subscriber)

    assert_response :service_unavailable
    assert_equal 0, events("offline_copy_downloaded").count
  end

  # --- empty_state_seen ----------------------------------------------------------------------------------------------------

  test "« Ma classe » sans rien à faire écrit empty_state_seen pour l'élève, une fois par jour" do
    student = create_student(classroom: create_classroom)
    sign_in_as student

    2.times { get student_classroom_path }

    assert_response :success
    event = events("empty_state_seen").sole
    assert_equal [ student.id, "student", "empty:#{student.id}:student_classroom:#{Time.current.utc.to_date.iso8601}", { "screen" => "student_classroom" } ],
                 [ event.user_id, event.role, event.dedup_key, event.properties ]
  end

  test "« Ma classe » avec un exercice traité n'écrit pas empty_state_seen" do
    sign_in_as @student

    get student_classroom_path

    assert_response :success
    assert_equal 0, events("empty_state_seen").count
  end

  test "un autre rôle ou un visiteur n'écrit pas empty_state_seen sur « Ma classe »" do
    get student_classroom_path
    sign_in_as create_teacher
    get student_classroom_path

    assert_response :forbidden
    assert_equal 0, events("empty_state_seen").count
  end

  # --- help_requested ------------------------------------------------------------------------------------------------------

  test "« Besoin d'aide ? » écrit help_requested pour tout rôle connecté puis redirige vers le WhatsApp du support (303)" do
    teacher = create_teacher
    [ @student, teacher ].each do |user|
      sign_in_as user
      post analytics_help_requests_path, params: { screen: "student_home" }

      assert_response :see_other
      assert_match(%r{\Ahttps://wa\.me/#{Rails.configuration.x.support[:whatsapp]}\?text=}, response.location)
    end

    assert_equal [ [ @student.id, "student" ], [ teacher.id, "teacher" ] ], events("help_requested").order(:id).map { [ it.user_id, it.role ] }
    assert_equal [ { "screen" => "student_home" } ], events("help_requested").map(&:properties).uniq
    assert_nil events("help_requested").first.dedup_key
  end

  test "sans numéro WhatsApp configuré, la demande d'aide écrit puis mène à la page d'aide" do
    previous = Rails.configuration.x.support
    Rails.configuration.x.support = previous.merge(whatsapp: "")
    sign_in_as @student

    post analytics_help_requests_path, params: { screen: "other" }

    assert_redirected_to help_path
    assert_equal 1, events("help_requested").count
  ensure
    Rails.configuration.x.support = previous
  end

  test "un écran libre est refusé (422) et n'écrit rien ; une destination en paramètre est ignorée" do
    sign_in_as @student

    post analytics_help_requests_path, params: { screen: "Jean 0700000000" }
    assert_response :unprocessable_content
    post analytics_help_requests_path

    assert_response :unprocessable_content
    assert_equal 0, events("help_requested").count

    post analytics_help_requests_path, params: { screen: "other", url: "https://evil.example/", destination: "https://evil.example/" }

    assert_response :see_other
    assert_no_match(/evil\.example/, response.location)
  end

  test "un visiteur n'écrit pas help_requested" do
    post analytics_help_requests_path, params: { screen: "other" }

    assert_redirected_to new_session_path
    assert_equal 0, events("help_requested").count
  end

  test "au-delà de 20 demandes d'aide par minute, 429 et rien n'est écrit" do
    sign_in_as @student

    20.times { post analytics_help_requests_path, params: { screen: "other" } }
    post analytics_help_requests_path, params: { screen: "other" }

    assert_response :too_many_requests
    assert_equal 20, events("help_requested").count
  end

  # --- feature_interest ----------------------------------------------------------------------------------------------------

  test "une porte « Bientôt disponible » écrit feature_interest pour tout rôle connecté, une fois par porte, et ramène à l'accueil" do
    teacher = create_teacher
    Entities::Analytics::Door::ALL.each do |door|
      sign_in_as @student
      2.times { post analytics_feature_interests_path, params: { feature: door } }

      assert_response :see_other
      assert_equal t_soon, flash[:notice]
    end
    sign_in_as teacher
    post analytics_feature_interests_path, params: { feature: "littera" }

    assert_equal Entities::Analytics::Door::ALL.size + 1, events("feature_interest").count
    event = events("feature_interest").find_by!(user_id: @student.id, dedup_key: "interest:#{@student.id}:subscribe")
    assert_equal [ "student", { "feature" => "subscribe" } ], [ event.role, event.properties ]
    assert_equal "teacher", events("feature_interest").find_by!(user_id: teacher.id).role
  end

  test "une porte libre est refusée (422) et n'écrit rien ; un visiteur n'écrit rien" do
    sign_in_as @student
    post analytics_feature_interests_path, params: { feature: "Jean 0700000000" }
    assert_response :unprocessable_content
    post analytics_feature_interests_path
    assert_response :unprocessable_content
    sign_out

    post analytics_feature_interests_path, params: { feature: "littera" }

    assert_redirected_to new_session_path
    assert_equal 0, events("feature_interest").count
  end

  # Preuve du Lot E5 : aucun fait de comportement ne passe par le navigateur ; seules les deux entrées existantes (copie du lien,
  # installation de l'application) parlent à analytics/browser-events.
  test "aucun script du navigateur ne parle au journal en dehors des deux entrées navigateur existantes" do
    offenders = Dir[Rails.root.join("app/javascript/**/*.js")].select { File.read(it).match?(/analytics/i) }.map { File.basename(it) }

    assert_equal [ "install_controller.js", "share_event_controller.js" ], offenders.sort
  end

  private

  def t_soon = I18n.t("shared.navigation.more.soon")
end
