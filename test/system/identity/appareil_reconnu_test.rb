require "application_system_test_case"

# ADR appareil reconnu · UDR écran appareil reconnu : revenir avec le seul code, changer de compte, oublier l'appareil.
class Identity::AppareilReconnuTest < ApplicationSystemTestCase
  def remember_and_sign_out(user)
    sign_in_as user
    assert_no_selector "#session-pin-form", wait: SIGN_IN_WAIT
    sign_out
  end

  test "back on the device: « Bonjour <prénom> », the 4 digits of the code, no number typed" do
    student = create_student(first_name: "Awa", classroom: create_classroom)
    remember_and_sign_out student

    visit new_session_path

    assert_selector "h1#known-greeting", text: "Bonjour Awa"
    assert_selector "#known-masked-number", text: Entities::Identity::MaskedContact.of(student.contact)
    assert_no_selector "input[name='session[contact]']"
    tap_pin "2468", wait: SIGN_IN_WAIT

    assert_current_path student_home_path, wait: SIGN_IN_WAIT
  end

  test "a wrong code says « Code secret incorrect. » on the same screen, the account stays" do
    remember_and_sign_out create_student(first_name: "Awa", classroom: create_classroom)
    visit new_session_path

    assert_no_page_reload do
      tap_pin "1357", wait: SIGN_IN_WAIT

      assert_selector "#session-known-pin-error", text: "Code secret incorrect.", wait: SIGN_IN_WAIT
    end
    assert_selector "h1#known-greeting", text: "Bonjour Awa"
    assert_selector "#session-known-pin-boxes span", count: 4, text: ""
  end

  test "« Changer de compte » opens the other account, « Oublier cet appareil » removes the shown one only" do
    remember_and_sign_out create_student(first_name: "Awa", classroom: create_classroom)
    remember_and_sign_out create_student(first_name: "Koffi", classroom: create_classroom)
    visit new_session_path
    assert_selector "h1#known-greeting", text: "Bonjour Koffi"

    find("#known-switch summary").click
    click_on "Awa"
    assert_selector "h1#known-greeting", text: "Bonjour Awa"

    accept_confirm(I18n.t("identity.sessions.known_account.forget_confirm")) { find("#known-forget").click }
    assert_text I18n.t("identity.known_device_accounts.destroy.forgotten")
    assert_selector "h1#known-greeting", text: "Bonjour Koffi"

    accept_confirm { find("#known-forget").click }
    assert_selector "form#session-form"
    assert_no_selector "#session-known-form"
  end

  test "« Utiliser un autre numéro » opens the number step, the accounts stay" do
    remember_and_sign_out create_student(first_name: "Awa", classroom: create_classroom)
    visit new_session_path

    find("#known-switch summary").click
    click_on I18n.t("identity.sessions.known_account.other_number")

    assert_selector "form#session-form"
    assert_equal 1, Orm::Identity::KnownDeviceAccount.count
  end
end
