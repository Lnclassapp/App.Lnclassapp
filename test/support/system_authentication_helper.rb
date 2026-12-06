# Signs in through the real forms, in the browser (ADR-0050): the number first, then the PIN (chantier
# connexion-numero-d-abord), then, for a team account that has a second factor, the current TOTP code computed from the
# factory secret, sent by itself at its sixth digit.
module SystemAuthenticationHelper
  ActionDispatch::SystemTestCase.include(self)

  # bcrypt, then the first render of the arrival page: under a loaded full suite (4 lots in parallel), up to 10 s and more.
  SIGN_IN_WAIT = 20

  def sign_in_as(user, pin: "2468")
    # fresh=1: a browser that already signed in shows « Bonjour <prénom> » (appareil reconnu), not the number step.
    visit new_session_path(fresh: 1)
    enter_credentials(user.contact, pin)
    assert_no_selector "#session-pin-form", wait: SIGN_IN_WAIT
    return unless user.respond_to?(:totp_secret)

    # The code leaves by itself at the sixth digit (UDR-0054 §3.6): a click on « Vérifier » could hit a page already gone.
    fill_in "second_factor[code]", with: ROTP::TOTP.new(user.totp_secret).now
    assert_no_selector "#second-factor-form", wait: SIGN_IN_WAIT
  end

  # /login: the number, « Continuer », then the PIN tapped on the 4-box keypad, which sends it at the 4th digit (UDR-0189
  # §3.6). A number kept from before (30 min) opens /login on the PIN step: « Ce n'est pas mon numéro » brings the number
  # field back first.
  def enter_credentials(contact, pin)
    stage = find("#session-form, #session-pin-form, #session-known-form", match: :first, wait: SIGN_IN_WAIT)
    # A remembered browser opens on « Bonjour <prénom> » (appareil reconnu): « Utiliser un autre numéro » gives the number step.
    if stage[:id] == "session-known-form"
      visit new_session_path(fresh: 1)
      stage = find("#session-form", wait: SIGN_IN_WAIT)
    end
    click_on I18n.t("identity.sessions.new.not_my_number") if stage[:id] == "session-pin-form"
    fill_in "session[contact]", with: contact
    click_on I18n.t("identity.sessions.new.continue")
    tap_pin pin, wait: SIGN_IN_WAIT
  end

  # The PIN tapped on the visible keypad (UDR-0189 §3.6): in « submit » mode, the form leaves at the 4th digit.
  # Without JavaScript (Chrome with scripts off, driver named *without_javascript), the keypad stays hidden: the PIN goes
  # in the plain field, sent by its form's button.
  def tap_pin(pin, wait: Capybara.default_max_wait_time)
    return type_pin_without_javascript(pin) if Capybara.current_driver.to_s.include?("without_javascript")

    keypad = find("[id$='-keypad'][role=group]", visible: true, wait:)
    pin.to_s.each_char { |digit| keypad.find("button[data-digit='#{digit}']").click }
  end

  def type_pin_without_javascript(pin)
    field = find("[id$='-pin-field'] input[inputmode=numeric]", match: :first)
    field.set(pin)
    field.find(:xpath, "ancestor::form").find("button[type=submit], input[type=submit]", match: :first).click
  end

  # The same DELETE as the shell, from any page. Use a document navigation so a pending Turbo visit cannot cancel it.
  def sign_out
    page.execute_script(<<~JS, session_path)
      const form = Object.assign(document.createElement("form"), { method: "post", action: arguments[0] })
      form.dataset.turbo = "false"
      form.append(Object.assign(document.createElement("input"), { type: "hidden", name: "_method", value: "delete" }))
      document.body.append(form)
      form.requestSubmit()
    JS
    assert_current_path root_path
  end
end
