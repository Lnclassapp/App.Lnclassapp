require "test_helper"

# Chantier ux-salle-de-revision, lot V : « Révisions », la liste des salles à la WhatsApp et la salle à deux onglets.
class Classroom::StudyRoomTabsTest < ActionDispatch::IntegrationTest
  setup do
    @classroom = create_classroom(study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @friend = create_student(classroom: @classroom)
    @teacher = create_teacher(classrooms: [ @classroom ])
  end

  test "the side menu keeps « Salle de révision » while the title says « Révisions », for both roles" do
    [ @student, @teacher ].each do |user|
      sign_in_as user
      get study_room_path
      assert_select "aside nav a[href=?]", study_room_path, text: /Salle de révision/
      assert_select "h1", text: "Révisions"
    end
  end

  test "a pilot student gets the « Révisions » bubble in place of « Inviter », and no ringed button" do
    sign_in_as @student
    get student_home_path

    assert_select "#student_subjects li a#study_room_home_link[href=?]", study_room_path, text: /Révisions/
    assert_select "#student_subjects li a#study_room_home_link .bg-tint-yellow"
    assert_select "#student_invite_cell", 0
    assert_select "a#study_room_home_link.ui-button", 0
    assert_select "#student_more_cell", 1
  end

  # Lot J (UDR accueil-eleve-ton-prochain-exercice §3.4) : la case « Inviter » a quitté la grille, pilote ou non.
  test "outside the pilot, the student home has no « Inviter » cell and no « Révisions »" do
    sign_in_as create_student(classroom: create_classroom)
    get student_home_path

    assert_select "#student_invite_cell", 0
    assert_select "#study_room_home_link", 0
  end

  test "the list shows the last visible message, else the next session, with the time on the right" do
    Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "Ancien", author_id: @friend.id)
    Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "On révise ce soir ?", author_id: @friend.id)
    Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "Masqué", author_id: @friend.id, hidden_at: Time.current)
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Révision du soir")
    Orm::StudyRoomSession.create!(private_study_room: room, title: "Fractions", starts_at: 1.day.from_now, ends_at: 1.day.from_now + 1.hour,
                                  organizer_id: @student.id, custom_questions: [ { "type" => "written", "prompt" => "Q", "details" => "" } ])
    sign_in_as @student

    get study_room_path
    assert_response :success
    assert_select "#study_room_classrooms li a[href=?]", study_room_sessions_path("classe", @classroom)
    assert_select "#study_room_classrooms li", text: /#{@friend.first_name}.*On révise ce soir \?/m
    assert_select "#study_room_classrooms li", text: /Masqué|Ancien/, count: 0
    assert_select "#study_room_classrooms li time"
    assert_select "#study_room_private li a[href=?]", study_room_sessions_path("privees", room)
    assert_select "#study_room_private li", text: /Fractions/
    assert_select "#study_room_private li time"
  end

  test "the list is read in a bounded number of queries whatever the number of rooms" do
    sign_in_as @student
    Orm::StudyRoomPost.create!(private_study_room: Orm::PrivateStudyRoom.create!(owner: @student, name: "Première"), kind: "message", body: "Salut",
                               author_id: @student.id)
    first = count_queries { get study_room_path }
    3.times do |index|
      room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle #{index}")
      Orm::StudyRoomPost.create!(private_study_room: room, kind: "message", body: "Bonjour #{index}", author_id: @student.id)
    end
    assert_equal first, count_queries { get study_room_path }
  end

  test "joining with a code is a separate row, and only the student has the floating « + » that opens the name form" do
    sign_in_as @student
    get study_room_path
    assert_select "#study_room_join a[href=?]", study_room_invitation_path
    assert_select "#study_room_classrooms a[href=?]", study_room_invitation_path, 0
    assert_select "#study_room_create_fab.fixed[aria-label=?]", "Créer une salle privée"
    assert_select "#study_room_create_dialog form[action=?] input[name=name]", private_study_rooms_path

    sign_in_as @teacher
    get study_room_path
    assert_select "#study_room_create_fab", 0
    assert_select "#study_room_join", 0
  end

  test "the Messages tab marks the current tab, pins announcements and puts the actor's bubbles on the right" do
    Orm::StudyRoomPost.create!(classroom: @classroom, kind: "announcement", body: "Révision jeudi", author_id: @teacher.id)
    mine = Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "Mon message", author_id: @student.id)
    theirs = Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "Le leur", author_id: @friend.id)
    sign_in_as @student

    get study_room_recreation_path("classe", @classroom)
    assert_response :success
    assert_select "#inner_back[href=?]", study_room_path
    assert_select "#inner_subtitle", text: /3 membres|2 membres/
    assert_select "nav#study_room_tabs a[aria-current=page]", text: "Messages", count: 1
    assert_select "nav#study_room_tabs a[href=?]", study_room_sessions_path("classe", @classroom), text: "Salle"
    assert_select "#room-announcements", text: /Révision jeudi/
    assert_select "#post-#{mine.public_id}[data-own=true] summary.bg-brand.text-on-brand"
    assert_select "#post-#{theirs.public_id}[data-own=true]", 0
    assert_select "#post-#{theirs.public_id} a", text: "Répondre"
    assert_select "#post-#{theirs.public_id} button", text: "Signaler"
    assert_select "form textarea#recreation-message"
  end

  test "during a running session the message field is replaced by the read-only status" do
    schedule_session("En cours", 5.minutes.ago, 55.minutes.from_now)
    sign_in_as @student

    get study_room_recreation_path("classe", @classroom)
    assert_select "form textarea#recreation-message", 0
    assert_select "[role=status]", text: /composition est en cours/
  end

  test "the Salle tab marks the current tab, leads with the running session, then upcoming and finished" do
    schedule_session("Primitives", 5.minutes.ago, 55.minutes.from_now)
    upcoming = schedule_session("Intégrales", 1.day.from_now, 1.day.from_now + 1.hour)
    joined = schedule_session("Suites", 2.days.from_now, 2.days.from_now + 1.hour)
    schedule_session("Fractions", 2.days.ago, 2.days.ago + 1.hour)
    Orm::StudyRoomParticipation.create!(study_room_session: joined, student: @student)
    sign_in_as @student

    get study_room_sessions_path("classe", @classroom)
    assert_response :success
    assert_select "nav#study_room_tabs a[aria-current=page]", text: "Salle", count: 1
    assert_select "nav#study_room_tabs a[href=?]", study_room_recreation_path("classe", @classroom), text: "Messages"
    assert_select "#study_room_live", text: /Primitives/
    assert_select "#study_room_live a[href^=?]", "/salle-de-revision/classe/#{@classroom.public_id}/seances/"
    assert_select "#study_room_upcoming form[action=?] button", join_study_room_session_path("classe", @classroom, upcoming), text: "Participer"
    assert_select "#study_room_upcoming li", text: /Suites.*Inscrit/m
    assert_select "#study_room_finished li", text: /Fractions/
    assert_select "#study_room_schedule_fab.fixed[href=?]", new_study_room_session_path("classe", @classroom)
  end

  test "a teacher can schedule but has no « Participer » button" do
    schedule_session("Intégrales", 1.day.from_now, 1.day.from_now + 1.hour)
    sign_in_as @teacher

    get study_room_sessions_path("classe", @classroom)
    assert_response :success
    assert_select "#study_room_schedule_fab"
    assert_select "#study_room_upcoming button", 0
    assert_select "#study_room_upcoming li", text: /Intégrales/
  end

  test "an empty room shows its single empty line and the tabs work for a private room too" do
    room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    sign_in_as @student

    get study_room_sessions_path("privees", room)
    assert_response :success
    assert_select "#inner_subtitle", text: /1 membre/
    assert_select "#inner_subtitle a[href=?]", private_study_room_path(room)
    assert_select "nav#study_room_tabs a[aria-current=page]", text: "Salle"
    assert_select "#study_room_upcoming", 0
    assert_select "body", text: /Aucune séance programmée/, count: 1

    get study_room_recreation_path("privees", room)
    assert_select "nav#study_room_tabs a[aria-current=page]", text: "Messages"
  end

  private

  def schedule_session(title, starts_at, ends_at)
    Orm::StudyRoomSession.create!(classroom: @classroom, title:, starts_at:, ends_at:, organizer_id: @teacher.id,
                                  custom_questions: [ { "type" => "written", "prompt" => "Q1", "details" => "" } ])
  end

  def count_queries
    count = 0
    ActiveRecord::Base.connection.clear_query_cache
    counter = ->(*, payload) { count += 1 unless %w[SCHEMA TRANSACTION].include?(payload[:name]) || payload[:cached] }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { yield }
    count
  end
end
