require "test_helper"

# ADR appareil reconnu (§4.4, §4.5, §4.8) · UDR écran appareil reconnu : « Bonjour <prénom> », le code seul, jamais le numéro dans la page.
class Identity::SessionsKnownDeviceTest < ActionDispatch::IntegrationTest
  setup { Rails.cache.clear }

  # Signs in through the real form (sets the device cookie), then signs out: the device keeps the account.
  def remember(user)
    post session_path, params: { session: { contact: user.contact, pin: "2468" } }
    post identity_second_factor_path, params: { second_factor: { code: ROTP::TOTP.new(user.totp_secret).now } } if user.respond_to?(:totp_secret)
    delete session_path
  end

  def public_id_of(user) = Orm::Identity::KnownDeviceAccount.find_by!(user_id: user.id).public_id

  def digits(contact) = contact.to_s.scan(/\d{2}/).join(" ")

  test "a known device shows « Bonjour <prénom> » and the masked number, never the number, with no-store" do
    student = create_student(first_name: "Awa")
    remember student

    get new_session_path

    assert_response :success
    assert_includes response.headers["Cache-Control"], "no-store"
    assert_select "h1#known-greeting", text: "Bonjour Awa"
    assert_select "#known-masked-number", text: Entities::Identity::MaskedContact.of(student.contact)
    assert_select "#known-masked-number[aria-label=?]", "Numéro se terminant par #{student.contact.last(2)}"
    assert_select "#session-known-form input[name='session[device_account]'][type=hidden]"
    assert_select "#session-known-form input[name='session[contact]']", 0
    assert_select "input[autocomplete=username]", 0
    assert_select "a#known-forgot-pin[href=?]", new_identity_pin_reset_path
    assert_select "details#known-switch summary", text: "Changer de compte"
    assert_select "button#known-forget"
    assert_no_match student.contact, response.body
    assert_no_match digits(student.contact), response.body
    assert_no_match student.last_name, response.body
  end

  test "the right code signs in without the number" do
    student = create_student
    remember student

    post session_path, params: { session: { device_account: public_id_of(student), pin: "2468" } }

    assert_redirected_to student_home_path
    assert_equal 1, Orm::Session.where(user: student).count
  end

  STUDENT_APP = "Mozilla/5.0 (Linux; Android 13; K) Hotwire Native Android; LnclassStudentAndroid/1.0".freeze

  test "a code sent for a known account without the device cookie goes back to the number screen" do
    post session_path, params: { session: { device_account: "AcCoUnT0000001", pin: "2468" } }

    assert_redirected_to new_session_path
    assert_equal 0, Orm::Session.count
  end

  test "in the student app, the right code signs a remembered student in; a remembered teacher is sent to the teacher app" do
    student = create_student
    teacher = create_teacher
    remember teacher
    remember student

    post session_path, params: { session: { device_account: public_id_of(student), pin: "2468" } }, headers: { "User-Agent" => STUDENT_APP }
    assert_redirected_to student_home_path
    delete session_path

    post session_path, params: { session: { device_account: public_id_of(teacher), pin: "2468" } }, headers: { "User-Agent" => STUDENT_APP }
    assert_select "#wrong-app"
    assert_equal 0, Orm::Session.where(user: teacher).count
  end

  test "past 120 entries a minute from an address, a code for a known account gets « Trop de tentatives » on its screen" do
    student = create_student(first_name: "Awa")
    remember student
    120.times { |index| post session_path, params: { session: { contact: format("07%08d", index) } } }

    post session_path, params: { session: { device_account: public_id_of(student), pin: "2468" } }
    assert_response :too_many_requests
    assert_select "h1#known-greeting", text: "Bonjour Awa"

    post student_entries_path, params: { session: { device_account: public_id_of(student), pin: "2468" } }
    assert_response :too_many_requests

    cookies.delete("device_token")
    post session_path, params: { session: { device_account: public_id_of(student), pin: "2468" } }
    assert_redirected_to new_session_path
  end

  test "a wrong code answers 422 on the same screen, keeps the account and empties nothing sensitive" do
    student = create_student(first_name: "Awa")
    remember student

    post session_path, params: { session: { device_account: public_id_of(student), pin: "1357" } }

    assert_response :unprocessable_entity
    assert_includes response.headers["Cache-Control"], "no-store"
    assert_select "h1#known-greeting", text: "Bonjour Awa"
    assert_select "#session-known-pin-error", text: "Code secret incorrect."
    assert_no_match student.contact, response.body
    assert_equal 1, Orm::LoginAttempt.where(contact: student.contact, succeeded: false).count
  end

  test "five wrong codes lock the account like the number screen, even for the right code afterwards" do
    student = create_student
    remember student
    pid = public_id_of(student)

    5.times { post session_path, params: { session: { device_account: pid, pin: "1357" } } }
    Rails.cache.clear
    post session_path, params: { session: { device_account: pid, pin: "2468" } }

    assert_response :too_many_requests
    assert_select "#session-alert", text: /Trop de tentatives|verrouillé|réessayer/i
    assert_equal 0, Orm::Session.where(user: student).count
  end

  test "the wrong-code limit per address is the one of the number screen" do
    student = create_student
    remember student

    6.times { post session_path, params: { session: { device_account: public_id_of(student), pin: "1357" } } }

    assert_response :too_many_requests
    assert_select "#session-alert", text: "Trop de tentatives en une minute. Patientez un instant, puis réessayez."
  end

  test "the public id of an account of another device is a wrong code, no session" do
    mine = create_student
    remember mine
    theirs = create_student
    other_device = Orm::Identity::KnownDevice.create!(token_digest: "d" * 64, created_at: Time.current)
    foreign = other_device.accounts.create!(user: theirs, last_used_at: Time.current, created_at: Time.current)

    post session_path, params: { session: { device_account: foreign.public_id, pin: "2468" } }

    assert_response :unprocessable_entity
    assert_select "#session-known-pin-error", text: "Code secret incorrect."
    assert_equal 0, Orm::Session.where(user: theirs).count
    assert_equal 0, Orm::LoginAttempt.where(contact: theirs.contact).count
  end

  test "a forged device token shows the number screen and clears the cookie" do
    cookies[:device_token] = "forged"

    get new_session_path

    assert_response :success
    assert_select "form#session-form input[name='session[contact]']"
    assert_select "#session-known-form", 0
    assert_match(/device_token=;|device_token=\s*;|device_token=(?=;)/, Array(response.headers["Set-Cookie"]).join)
  end

  test "an account unused for 90 days is not offered" do
    student = create_student
    remember student
    Orm::Identity::KnownDeviceAccount.update_all(last_used_at: 91.days.ago)

    get new_session_path

    assert_select "#session-known-form", 0
    assert_select "form#session-form"
  end

  test "« Changer de compte » lists the other accounts and ?account= shows the chosen one" do
    first = create_student(first_name: "Awa")
    second = create_student(first_name: "Koffi")
    remember first
    remember second

    get new_session_path
    assert_select "h1#known-greeting", text: "Bonjour Koffi"
    assert_select "details#known-switch" do
      assert_select "button[aria-label=?]", "Se connecter en tant que Awa"
      assert_select "a[href=?]", new_session_path(fresh: 1), text: "Utiliser un autre numéro"
    end

    get new_session_path(account: public_id_of(first))
    assert_select "h1#known-greeting", text: "Bonjour Awa"
    assert_select "button[aria-label=?]", "Se connecter en tant que Koffi"
  end

  test "an unknown ?account= falls back to the most recent account" do
    student = create_student(first_name: "Awa")
    remember student

    get new_session_path(account: "nope")

    assert_select "h1#known-greeting", text: "Bonjour Awa"
  end

  test "?fresh=1 opens the number screen and keeps the accounts" do
    remember create_student

    get new_session_path(fresh: 1)

    assert_select "form#session-form"
    assert_select "#session-known-form", 0
    assert_equal 1, Orm::Identity::KnownDeviceAccount.count
  end

  test "forgetting removes the shown account only, then shows the other account with the notice" do
    first = create_student(first_name: "Awa")
    second = create_student(first_name: "Koffi")
    remember first
    remember second

    delete known_device_account_path(public_id_of(second))

    assert_redirected_to new_session_path
    assert_response :see_other
    assert_equal "Cet appareil ne propose plus ce compte.", flash[:notice]
    follow_redirect!
    assert_select "h1#known-greeting", text: "Bonjour Awa"
    assert_equal 1, Orm::Identity::KnownDeviceAccount.count
  end

  test "forgetting the last account clears the cookie and shows the number screen" do
    student = create_student
    remember student

    delete known_device_account_path(public_id_of(student))
    follow_redirect!

    assert_select "form#session-form"
    assert_equal 0, Orm::Identity::KnownDevice.count
    assert_nil cookies.get_cookie("device_token")&.value.presence
  end

  test "forgetting an account of another device removes nothing" do
    mine = create_student
    remember mine
    other = Orm::Identity::KnownDevice.create!(token_digest: "e" * 64, created_at: Time.current)
    foreign = other.accounts.create!(user: create_student, last_used_at: Time.current, created_at: Time.current)

    delete known_device_account_path(foreign.public_id)

    assert_equal 1, other.accounts.count
    assert_equal 1, Orm::Identity::KnownDevice.find_by!(token_digest: "e" * 64).accounts.count
  end

  test "/student speaks to the student with « tu », and the right code signs in" do
    student = create_student(first_name: "Awa")
    remember student

    get new_student_entry_path

    assert_response :success
    assert_includes response.headers["Cache-Control"], "no-store"
    assert_select "h1#known-greeting", text: "Bonjour Awa"
    assert_select "p", text: "Entre ton code pour te connecter"
    assert_no_match student.contact, response.body

    post student_entries_path, params: { session: { device_account: public_id_of(student), pin: "2468" } }
    assert_redirected_to student_home_path
  end

  test "/student wrong code answers 422 on the same screen" do
    student = create_student
    remember student

    post student_entries_path, params: { session: { device_account: public_id_of(student), pin: "1357" } }

    assert_response :unprocessable_entity
    assert_select "#session-known-pin-error", text: "Code secret incorrect."
  end

  test "/teacher shows the same screen with « vous » and signs a teacher in" do
    teacher = create_teacher(first_name: "Moussa")
    remember teacher

    get new_teacher_entry_path

    assert_select "h1#known-greeting", text: "Bonjour Moussa"
    assert_select "p", text: "Entrez votre code pour vous connecter"
    assert_select "#session-known-form[action=?]", teacher_entries_path

    post teacher_entries_path, params: { session: { device_account: public_id_of(teacher), pin: "2468" } }
    assert_redirected_to teacher_home_path
  end

  test "a team member is asked for the second factor after the code" do
    member = create_team_member(first_name: "Fanta")
    remember member

    get new_session_path
    assert_select "h1#known-greeting", text: "Bonjour Fanta"

    post session_path, params: { session: { device_account: public_id_of(member), pin: "2468" } }

    assert_redirected_to new_identity_second_factor_path
    follow_redirect!
    assert_select "#second-factor-form"
    assert_equal 1, Orm::Identity::KnownDeviceAccount.where(user_id: member.id).count
  end

  test "a signed-in visitor is sent home, not shown the known screen" do
    student = create_student
    remember student
    post session_path, params: { session: { device_account: public_id_of(student), pin: "2468" } }

    get new_session_path

    assert_redirected_to student_home_path
  end

  # A signed `device_token` cookie value, as a browser would carry it.
  def signed_cookie(token)
    ActionDispatch::TestRequest.create.cookie_jar.tap { it.signed[:device_token] = token }[:device_token]
  end

  def digest_key = Rails.application.key_generator.generate_key("lnclass-secrets")

  def accounts_for(token)
    UseCases::Identity::ListDeviceAccounts.new(devices: Repositories::Identity::KnownDeviceRepository.new, digest_key:, clock: Time.zone)
                                          .call(token:).value
  end

  test "a device token planted beforehand is renewed on sign-in and no longer finds any account" do
    student = create_student
    planted = "planted-by-an-attacker"
    cookies[:device_token] = signed_cookie(planted)

    post session_path, params: { session: { contact: student.contact, pin: "2468" } }

    assert_not_equal signed_cookie(planted), cookies[:device_token]
    assert_nil accounts_for(planted)
    assert_equal 1, Orm::Identity::KnownDeviceAccount.where(user_id: student.id).count
  end

  test "renewing the token keeps the device row and its accounts, and the old token is dead" do
    first = create_student(first_name: "Awa")
    second = create_student(first_name: "Binta")
    remember first
    old_cookie = cookies[:device_token]
    device_id = Orm::Identity::KnownDevice.sole.id

    post session_path, params: { session: { contact: second.contact, pin: "2468" } }

    assert_not_equal old_cookie, cookies[:device_token]
    assert_equal [ device_id ], Orm::Identity::KnownDevice.ids
    assert_equal 2, Orm::Identity::KnownDeviceAccount.where(known_device_id: device_id).count
    delete session_path
    get new_session_path
    assert_select "h1#known-greeting", text: "Bonjour Binta"
    cookies[:device_token] = old_cookie
    get new_session_path
    assert_select "#session-known-form", 0
  end

  test "a school director is signed in and remembered on the right code, with no second factor" do
    admin = create_school_admin(first_name: "Mariam")

    post session_path, params: { session: { contact: admin.contact, pin: "2468" } }
    assert_redirected_to %r{/school}
    assert_equal 1, Orm::Identity::KnownDeviceAccount.where(user_id: admin.id).count
    delete session_path

    get new_session_path
    assert_select "h1#known-greeting", text: "Bonjour Mariam"
    post session_path, params: { session: { device_account: public_id_of(admin), pin: "2468" } }

    assert_response :redirect
    assert_no_match(/second_factor/, response.location)
    assert_equal 1, Orm::Session.where(user: admin).count
  end
end
