require "test_helper"

# System tests run in a real browser, never under rack_test: rack_test ignores
# CSS visibility, so a green run proves nothing (configuration.md §4.3).
# CHROME_BIN and CHROMEDRIVER_PATH point at a local Chrome and its driver
# (e.g. /snap/bin/chromium and /snap/bin/chromium.chromedriver); without them,
# selenium-manager finds Chrome as on the GitHub runner. bin/check-chrome
# checks the browser before bin/ci runs these tests.
Selenium::WebDriver::Chrome::Service.driver_path = ENV["CHROMEDRIVER_PATH"] if ENV["CHROMEDRIVER_PATH"].present?

# Chrome 158 (ubuntu-latest from 2026-11-26) refuses the wildcard origin of `Storage.clearDataForOrigin`
# (« * is not a valid URL »), which Capybara 3.40 sends at the end of every system test to empty cookies and
# localStorage: every test then errors in its teardown. The same storage is emptied otherwise: cookies of every
# origin by `Network.clearBrowserCookies`, the rest for the origin of the app under test, the only one a test writes
# to. An older Chrome accepts the wildcard and keeps the original call.
require "capybara/selenium/driver"
module ChromeStorageReset
  private

  def execute_cdp(cmd, params = {})
    super
  rescue Selenium::WebDriver::Error::InvalidArgumentError
    raise unless cmd == "Storage.clearDataForOrigin" && params[:origin] == "*"

    super("Network.clearBrowserCookies")
    origin = Capybara.current_session.server&.base_url
    super(cmd, params.merge(origin:)) if origin
  end
end
Capybara::Selenium::Driver::ChromeDriver.prepend(ChromeStorageReset)

# Capybara gives up after 2 s by default. On a GitHub runner, where each process carries its own Chrome and server, a page or a
# Turbo Stream can take longer: a toast not arrived yet, a menu not open yet, a redirect not followed yet made most of the red
# system runs of November and December 2026, green when played again. A passing assertion returns as soon as it holds: the
# longer limit costs nothing to it. An `all` that may find nothing waits the whole time: it says `wait: 0`.
Capybara.default_max_wait_time = 10

class ApplicationSystemTestCase < ActionDispatch::SystemTestCase
  SCREEN_SIZE = [ 1400, 1400 ].freeze

  driven_by :selenium, using: :chrome, screen_size: SCREEN_SIZE do |options|
    options.binary = ENV["CHROME_BIN"] if ENV["CHROME_BIN"].present?
    options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-gpu")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--window-size=1400,1400")
  end

  # The test adapter is shared by every test of the process: an import test that sets perform_enqueued_jobs would leave
  # it on for the next one, which then sees an import « Terminé » instead of « En file d'attente ». Each test starts
  # with jobs queued, not performed; a test that needs them performed sets it in its own setup, which runs after this one.
  setup { ActiveJob::Base.queue_adapter.perform_enqueued_jobs = false }

  # The browser is shared by every test of the process: a test that resizes the window without giving it back (a loop over
  # sizes that ends at 1280 × 900, a phone check) leaves the next one in a smaller window. There, a lazy frame below the fold
  # never loads: the CRM journal of a school page stayed empty in the full suite, green alone (chantier
  # tests-instables-crm-journal). Each test starts at the driver's size.
  setup do
    window = page.current_window
    window.resize_to(*SCREEN_SIZE) unless window.size == SCREEN_SIZE
  end

  # UDR-0078 §4: Chrome finds the site installable (manifest and service worker, ADR-0082) and fires a real
  # `beforeinstallprompt` whenever it likes, which would open the install pop-up in the middle of any home page test. The real event
  # is stopped before the page's scripts see it; the banner's own tests dispatch a simulated one, which goes through.
  IGNORE_BROWSER_INSTALL_PROMPT = <<~JS.freeze
    window.addEventListener("beforeinstallprompt", (event) => { if (event.isTrusted) event.stopImmediatePropagation() }, true)
  JS
  setup { ignore_browser_install_prompt }

  # Capybara's reset empties cookies and localStorage, not the tab's sessionStorage: « Plus tard » on the window « Ton premier
  # exercice » (UDR-0185 §3.1) would silence it for the next test. Emptied while the page is still on the app:
  # before_teardown, since the `teardown` callbacks run after Capybara's reset.
  def before_teardown
    page.execute_script("try { window.sessionStorage.clear() } catch (error) {}") if page.current_url.to_s.start_with?("http")
  rescue Selenium::WebDriver::Error::WebDriverError
    nil # a browser already gone has no storage to empty
  ensure
    super
  end

  # Each browser of a test (using_session opens another one) gets the script once.
  def using_session(name, &block)
    super(name) do |*args|
      ignore_browser_install_prompt
      block.call(*args)
    end
  end

  def ignore_browser_install_prompt
    browser = page.driver.browser
    return if browser.instance_variable_get(:@install_prompt_ignored)

    browser.execute_cdp("Page.addScriptToEvaluateOnNewDocument", source: IGNORE_BROWSER_INSTALL_PROMPT)
    browser.instance_variable_set(:@install_prompt_ignored, true)
  end

  # UDR-0185 §3.1: a student without a copy handed in gets the « Ton premier exercice » window on the home only;
  # it would cover the clicks of a test. « Plus tard » silences it for the visit. Returns at once on a page without its frame,
  # once the dialog is closed, or when it does not open within 5 s.
  def dismiss_first_exercise_prompt
    return unless page.has_css?("turbo-frame#student_first_exercise_prompt", visible: :all, wait: 0)
    return unless page.has_css?("#student_first_exercise_later", wait: 5)

    find("#student_first_exercise_later").click
    assert_no_selector "#student_first_exercise_modal[open]", wait: 5
  end

  MOBILE_VIEWPORT = [ 390, 844 ].freeze

  # The same journey on a phone: the window shrinks for the block, then returns to its size.
  def with_mobile_viewport(size = MOBILE_VIEWPORT)
    window = page.current_window
    original = window.size
    window.resize_to(*size)
    yield
  ensure
    window.resize_to(*original)
  end

  # UDR-0042: the actions of a row or of a header live in its ⋮ menu. Open the menu, then choose the item.
  def click_menu_action(scope, label, **filters)
    within(scope, **filters) do
      find("button[aria-haspopup=menu]").click
      within("[role=menu]") { click_on label }
    end
  end

  # rapports-de-classe (memo Q4, UDR-0107 §3.6, UDR-0108 §3.2): a student's actions live on his file, opened by his name in
  # the roster of the classroom page. Opens the file from the row, then asks for the PIN recovery code there.
  def issue_recovery_code_from_roster(row)
    within(row) { find("a[href*='/students/']").click }
    click_on I18n.t("classroom.classroom_students.manage.issue_code")
  end

  # Chantier connexion-numero-d-abord (UDR-0189 §3.5): the teacher sign-up asks the number (step 1), then the secret code
  # typed once (step 2), each with « Continuer »; the profile (step 3) follows.
  def fill_teacher_number_and_code(contact, pin)
    fill_in "teacher_registration[contact]", with: contact
    click_on I18n.t("identity.teacher_registrations.form.continue")
    # UDR-0189 §3.6 : le code au pavé de 4 cases ; au 4e chiffre, l'étape suivante s'ouvre.
    tap_pin pin
    assert_selector "fieldset[data-step='3']", visible: :visible
  end

  # ADR-0142, UDR-0177: a few letters in « Ton établissement », then the school
  # chosen in the list of results (each one a radio with its DRENA).
  def choose_school(name, search: name)
    fill_in "school_q", with: search
    within("turbo-frame#school_results") { choose name }
  end

  # The « Suivi » block of a school page (crm-ecoles) is made of lazy frames that load as they come into view, above the
  # rest of the page. A frame that finishes loading after the test scrolled a button into view moves the page under it
  # and the click lands on the bottom bar. Bring each frame into view, wait until every one is complete, then go back up.
  def wait_for_lazy_frames(scope = "#school_crm")
    return unless page.has_selector?(scope, wait: 0)

    # The scope may itself be a lazy frame (#school_crm): its own sub-frames exist only once it has loaded.
    if page.has_selector?("turbo-frame#{scope}[src]", visible: :all, wait: 0)
      page.execute_script("document.querySelector(arguments[0]).scrollIntoView({ block: 'center' })", scope)
      assert_selector "#{scope}[complete]", visible: :all, wait: 10
    end
    all("#{scope} turbo-frame[src]", visible: :all).map { it[:id] }.each do |id|
      page.execute_script("document.getElementById(arguments[0]).scrollIntoView({ block: 'center' })", id)
      assert_selector "##{id}[complete]", visible: :all, wait: 10
    end
    assert_no_selector "#{scope} turbo-frame[busy]", wait: 10
    page.execute_script("window.scrollTo(0, 0)")
  end

  # A school page of the team, its « Suivi » frames loaded: any button below them would move under the click.
  def visit_school_page(path)
    visit path
    wait_for_lazy_frames
  end

  # Trix is loaded on demand (ADR-0051, rich_text_editor_controller): <trix-editor> is in the page before its editor is
  # attached. Keys sent in between are refused (element not interactable) or typed into a bare element that Trix then
  # overwrites with its empty hidden input: the text is silently lost. Wait for the editor before touching it.
  def find_rich_text_editor(selector = "trix-editor", **)
    find(selector, **).tap do |editor|
      page.document.synchronize do
        raise Capybara::ExpectationNotMet, "Trix n'est pas encore branché sur #{selector}" unless page.evaluate_script("!!arguments[0].editor", editor)
      end
    end
  end
end
