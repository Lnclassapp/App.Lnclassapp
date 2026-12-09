require "test_helper"

# ADR-XXXX-evenements-d-usage-v2 §4.2, §4.3 (Lot E6) : annonces, coupure des notifications, code secret oublié. Câblage de
# bout en bout (contrôleur, use case, journal) ; les valeurs sont celles de listes fermées, un accès refusé n'écrit rien.
class Analytics::AdultUsageEventsTest < ActionDispatch::IntegrationTest
  NAMES = %w[announcement_published announcement_viewed push_opted_out pin_reset_requested pin_reset_completed].freeze

  setup do
    @school = create_school
    @classroom = create_classroom(school: @school)
    @awa = create_student(classroom: @classroom)
    @kouassi = create_teacher(school: @school, classrooms: [ @classroom ])
    @fatou = create_team_member
  end

  def events(name = NAMES) = Orm::AnalyticsEvent.where(name:)

  test "publishing an announcement writes announcement_published for its author, with the audience of the form" do
    direction = create_school_admin(school: @school)
    sign_in_as direction

    post announcements_path, params: { announcement: { title: "Devoirs communs", body: "Ils commencent lundi.", illustration: "info",
                                                       audience: "teachers" }, commit: "publish" }

    event = events.sole
    assert_equal [ "announcement_published", direction.id, "school_admin", { "audience" => "teachers", "has_audio" => false } ],
                 [ event.name, event.user_id, event.role, event.properties ]
  end

  test "a refused or invalid publication writes nothing" do
    sign_in_as create_school_admin(school: @school)

    post announcements_path, params: { announcement: { title: "", body: "x", illustration: "info", audience: "all", scope: "national" }, commit: "publish" }

    assert_empty events
  end

  test "opening « Annonces » writes announcement_viewed once per announcement and reader, none for a hidden one" do
    shown = create_message(author: @fatou, title: "Rentrée", audience: "students")
    hidden = create_message(author: @fatou, title: "Concours", audience: "students")
    dismiss_message(message: hidden, user: @awa)
    sign_in_as @awa

    2.times { get announcements_path }

    assert_response :success
    event = events.sole
    digest = Digest::SHA256.hexdigest("announcement_viewed:#{shown.public_id}:#{@awa.id}")
    assert_equal [ "announcement_viewed", @awa.id, "student", "ann:#{digest}", { "has_audio" => false } ],
                 [ event.name, event.user_id, event.role, event.dedup_key, event.properties ]
    assert_not_includes event.dedup_key + event.properties.to_s, shown.public_id
  end

  test "the team (sent to its own page) and a visitor write nothing" do
    create_message(author: @fatou, title: "Rentrée", audience: "students")

    get announcements_path
    sign_in_as @fatou
    get announcements_path

    assert_empty events
  end

  test "turning off the notifications writes push_opted_out for the student, without motive; turning on writes nothing more" do
    sign_in_as @awa

    patch push_preference_path, params: { intent: "turn_off" }
    patch push_preference_path, params: { intent: "turn_on" }
    patch push_preference_path, params: { intent: "postpone" }

    event = events.sole
    assert_equal [ "push_opted_out", @awa.id, "student", {} ], [ event.name, event.user_id, event.role, event.properties ]
  end

  test "a teacher refused on the notification switch writes nothing" do
    sign_in_as @kouassi

    patch push_preference_path, params: { intent: "turn_off" }

    assert_empty events
  end

  test "a code issued writes pin_reset_requested for the student that forgot; a refusal writes nothing" do
    other = create_student(classroom: create_classroom)
    sign_in_as @kouassi

    post account_pin_recovery_codes_path(other.public_id), as: :turbo_stream
    assert_empty events

    post account_pin_recovery_codes_path(@awa.public_id), as: :turbo_stream

    event = events.sole
    assert_equal [ "pin_reset_requested", @awa.id, "student", { "channel" => "recovery_code" } ],
                 [ event.name, event.user_id, event.role, event.properties ]
  end

  test "a PIN reset by code writes pin_reset_completed, never the code; a wrong code writes nothing" do
    create_pin_recovery_code(user: @awa, issued_by: @kouassi)

    post identity_pin_reset_path, params: { pin_reset: { contact: @awa.contact, code: "00000000", pin: "1357", pin_confirmation: "1357" } }
    assert_empty events

    post identity_pin_reset_path, params: { pin_reset: { contact: @awa.contact, code: "12345678", pin: "1357", pin_confirmation: "1357" } }

    event = events.sole
    assert_equal [ "pin_reset_completed", @awa.id, "student", { "channel" => "recovery_code" } ],
                 [ event.name, event.user_id, event.role, event.properties ]
    assert_not_includes event.attributes.to_s, "12345678"
  end
end
