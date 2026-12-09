require "test_helper"

# ADR-XXXX-evenements-d-usage-v2 §4.1, §7 (Lot E1, pilotage-produit) : le suivi d'un devoir et la fiche d'un élève écrivent
# `followup_viewed` après l'autorisation seulement ; « Relancer » et « Partager sur WhatsApp » passent par une route serveur qui
# écrit puis redirige vers WhatsApp, la destination étant calculée côté serveur (jamais lue dans les paramètres).
class Classroom::PilotageUsageEventsTest < ActionDispatch::IntegrationTest
  setup do
    @school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school: @school, name: "3ème B")
    svt = create_material(name: "SVT", category: "science", shortname: "SVT")
    @teacher = create_teacher(school: @school, material: svt, classrooms: [ @classroom ])
    @exercise = create_exercise(essential: create_essential(course: create_course(material: svt)), title: "La méiose")
    @assignment = travel_to(Time.zone.local(2026, 10, 2, 9)) do
      create_assignment(classroom: @classroom, assignable: @exercise, by: @teacher, due_on: Date.new(2026, 10, 8))
    end
    @pending = create_student(classroom: @classroom, first_name: "Zoé", last_name: "Pas-Encore")
    @other = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
  end

  def events(name) = Orm::AnalyticsEvent.where(name:)
  def follow_up_path = classroom_assignment_path(@classroom.public_id, @assignment.public_id)
  def reminder_path = classroom_assignment_reminder_path(@classroom.public_id, @assignment.public_id)
  def file_path(classroom: @classroom, student: @pending) = classroom_student_path(classroom.public_id, student.public_id)

  # --- followup_viewed -------------------------------------------------------------------------------------------------------

  test "le suivi d'un devoir écrit followup_viewed pour l'enseignant, une fois par jour et par devoir" do
    sign_in_as @teacher

    2.times { get follow_up_path }

    assert_response :success
    event = events("followup_viewed").sole
    assert_equal [ @teacher.id, "teacher", @school.id, @classroom.id, { "object" => "assignment", "assignment_id" => @assignment.id } ],
                 [ event.user_id, event.role, event.school_id, event.classroom_id, event.properties ]
    assert_equal "view:#{Digest::SHA256.hexdigest("#{@teacher.id}:assignment:#{@assignment.public_id}:#{Time.current.utc.to_date.iso8601}")}", event.dedup_key
    refute_includes event.dedup_key, @assignment.public_id
  end

  test "un accès refusé au suivi n'écrit pas followup_viewed" do
    [ @pending, create_teacher(school: @school, classrooms: [ create_classroom(school: @school) ]), create_school_admin(school: @school) ].each do |user|
      sign_in_as user
      get follow_up_path

      assert_response :forbidden, user.role
      sign_out
    end
    get follow_up_path
    get classroom_assignment_path(@classroom.public_id, "inconnu0000000")

    assert_equal 0, events("followup_viewed").count
  end

  test "un devoir introuvable n'écrit rien non plus" do
    sign_in_as @teacher

    get classroom_assignment_path(@classroom.public_id, "inconnu0000000")

    assert_response :not_found
    assert_equal 0, events("followup_viewed").count
  end

  test "la fiche d'un élève écrit followup_viewed (object student) pour l'enseignant, sans l'élève dans les propriétés" do
    sign_in_as @teacher

    2.times { get file_path }

    assert_response :success
    event = events("followup_viewed").sole
    assert_equal [ @teacher.id, @classroom.id, { "object" => "student" } ], [ event.user_id, event.classroom_id, event.properties ]
    assert_no_match(/#{@pending.public_id}/, event.properties.to_s)
  end

  test "la direction de l'établissement écrit aussi sa consultation d'une fiche ; l'équipe n'écrit rien" do
    direction = create_school_admin(school: @school)
    sign_in_as direction
    get file_path

    assert_response :success
    assert_equal [ direction.id, "school_admin" ], events("followup_viewed").sole.then { [ it.user_id, it.role ] }

    sign_out
    sign_in_as create_team_member
    get file_path

    assert_response :success
    assert_equal 1, events("followup_viewed").count
  end

  test "une fiche refusée ou introuvable n'écrit rien" do
    sign_in_as create_teacher(school: @school, classrooms: [ create_classroom(school: @school) ])
    get file_path
    assert_response :forbidden

    sign_out
    sign_in_as @teacher
    get file_path(student: create_student(classroom: create_classroom(school: @school)))
    assert_response :not_found

    assert_equal 0, events("followup_viewed").count
  end

  # --- reminder_sent ---------------------------------------------------------------------------------------------------------

  test "la relance redirige vers WhatsApp avec le message du devoir et écrit reminder_sent une fois" do
    sign_in_as @teacher

    post reminder_path

    assert_response :see_other
    uri = URI.parse(response.location)
    assert_equal [ "https", "wa.me" ], [ uri.scheme, uri.host ]
    message = CGI.parse(uri.query).fetch("text").first
    assert_equal I18n.t("assessment.comprehension.remind.message", classroom: "3ème B", exercise: "La méiose",
                                                                   due: I18n.l(Date.new(2026, 10, 8), format: :due_short),
                                                                   link: exercise_url(@exercise.public_id)), message
    assert_no_match(/Zoé|Pas-Encore/, message)
    event = events("reminder_sent").sole
    assert_equal [ @teacher.id, @classroom.id, { "assignment_id" => @assignment.id, "count" => 2, "channel" => "whatsapp" } ],
                 [ event.user_id, event.classroom_id, event.properties ]
  end

  test "au-delà de 10 relances par minute, la requête est refusée (429) et rien n'est écrit" do
    sign_in_as @teacher

    10.times { post reminder_path }
    assert_equal 10, events("reminder_sent").count
    post reminder_path

    assert_response :too_many_requests
    assert_equal 10, events("reminder_sent").count
  end

  test "une destination passée en paramètre est ignorée : la redirection reste wa.me" do
    sign_in_as @teacher

    post reminder_path, params: { url: "https://evil.example/", to: "https://evil.example/", redirect: "https://evil.example/",
                                  remind_url: "https://evil.example/", destination: "https://evil.example/" }

    assert_response :see_other
    assert_equal "wa.me", URI.parse(response.location).host
    assert_no_match(/evil/, response.location)
  end

  test "la relance refusée n'écrit rien : élève, autre enseignant, direction, visiteur" do
    [ @pending, create_teacher(school: @school, classrooms: [ create_classroom(school: @school) ]), create_school_admin(school: @school) ].each do |user|
      sign_in_as user
      post reminder_path

      assert_response :forbidden, user.role
      sign_out
    end
    post reminder_path

    assert_equal 0, events("reminder_sent").count
  end

  test "sans élève à relancer, la route n'écrit rien et ne redirige pas vers WhatsApp" do
    Orm::ClassroomStudent.where(classroom: @classroom).delete_all
    sign_in_as @teacher

    post reminder_path

    assert_response :see_other
    assert_no_match(/wa\.me/, response.location)
    assert_equal 0, events("reminder_sent").count
  end

  test "la relance d'un devoir ou d'une classe introuvable, d'une autre matière ou qui disparaît n'écrit rien" do
    sign_in_as @teacher

    post classroom_assignment_reminder_path(@classroom.public_id, "inconnu0000000")
    assert_response :not_found

    post classroom_assignment_reminder_path("inconnue0000", @assignment.public_id)
    assert_response :not_found

    stub_any_instance(Queries::Classroom::AssignmentFollowUpQuery, :call, ->(**) { nil }) { post reminder_path }
    assert_response :not_found

    other_material = create_teacher(school: @school, classrooms: [ @classroom ])
    sign_out
    sign_in_as other_material
    post reminder_path
    assert_response :forbidden

    assert_equal 0, events("reminder_sent").count
  end

  test "une classe archivée ou inconnue ne se partage pas" do
    sign_in_as @teacher

    post classroom_link_shares_path("inconnue0000")
    assert_response :not_found

    @classroom.update!(status: "archived", archived_at: Time.current)
    post classroom_link_shares_path(@classroom.public_id)
    assert_response :not_found

    assert_equal 0, events("class_link_shared").count
  end

  test "le suivi montre un bouton qui poste vers la route, plus de lien direct wa.me" do
    sign_in_as @teacher

    get follow_up_path

    assert_select "form[action='#{reminder_path}'][method=post][target=_blank] button#comprehension_remind", text: "Relancer les 2 sur WhatsApp"
    assert_select "a[href^='https://wa.me']", 0
  end

  # --- class_link_shared (WhatsApp) -------------------------------------------------------------------------------------------

  test "le partage WhatsApp du lien de classe écrit class_link_shared, une fois par jour, et redirige vers wa.me avec le lien" do
    sign_in_as @teacher

    2.times { post classroom_link_shares_path(@classroom.public_id) }

    assert_response :see_other
    uri = URI.parse(response.location)
    assert_equal "wa.me", uri.host
    text = CGI.parse(uri.query).fetch("text").first
    assert_includes text, "3ème B"
    assert_includes text, "/c/#{@classroom.reload.link_token}"
    assert_no_match(/Zoé|Pas-Encore|Awa|Bamba/, text) # aucun nom d'élève dans le message
    event = events("class_link_shared").sole
    assert_equal [ @teacher.id, @classroom.id, { "channel" => "whatsapp", "kind" => "classroom" } ],
                 [ event.user_id, event.classroom_id, event.properties ]
  end

  test "le partage du lien de classe refusé n'écrit rien : élève, enseignant d'une autre classe" do
    [ @pending, create_teacher(school: @school, classrooms: [ create_classroom(school: @school) ]) ].each do |user|
      sign_in_as user
      post classroom_link_shares_path(@classroom.public_id), params: { url: "https://evil.example/" }

      assert_includes [ 403, 404 ], response.status, user.role
      sign_out
    end

    assert_equal 0, events("class_link_shared").count
  end

  test "le partage WhatsApp du lien de l'établissement écrit class_link_shared (kind school) pour la direction" do
    direction = create_school_admin(school: @school)
    sign_in_as direction

    post school_admin_school_link_share_path, params: { url: "https://evil.example/" }

    assert_response :see_other
    assert_equal "wa.me", URI.parse(response.location).host
    assert_no_match(/evil/, response.location)
    event = events("class_link_shared").sole
    assert_equal [ direction.id, "school_admin", { "channel" => "whatsapp", "kind" => "school" } ], [ event.user_id, event.role, event.properties ]
  end

  test "le partage de l'établissement par un enseignant est refusé et n'écrit rien" do
    sign_in_as @teacher

    post school_admin_school_link_share_path

    assert_response :forbidden
    assert_equal 0, events("class_link_shared").count
  end
end
