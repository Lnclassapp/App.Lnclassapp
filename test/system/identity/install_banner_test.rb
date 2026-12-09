require "application_system_test_case"

# CA-5 to CA-8 (chantier installation-pwa, UDR-0078 §3.1, amended 2026-10-07): the install pop-up on the home page of a
# phone, in a real Chrome. The browser's
# `beforeinstallprompt` is simulated from the page, with a stubbed `prompt()` and `userChoice`; the iPhone by Safari's user
# agent; the installed app by a `matchMedia` answering `(display-mode: standalone)`, set before the page's scripts run.
# Few sign-ins only (ADR-0069 §9, system budget); the texts of each role are checked on the HTML by
# test/integration/identity/install_banner_test.rb.
class Identity::InstallBannerTest < ApplicationSystemTestCase
  BANNER = "dialog#install_banner".freeze
  STORAGE_KEY = "lnclass.install.later_until".freeze
  IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) " \
                  "Version/17.5 Mobile/15E148 Safari/604.1".freeze
  STANDALONE = <<~JS.freeze
    const matchMedia = window.matchMedia.bind(window)
    window.matchMedia = (query) => /display-mode:\\s*standalone/.test(query)
      ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
      : matchMedia(query)
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true })
  JS

  def tb(key) = I18n.t("shared.navigation.install_banner.#{key}")

  test "CA-5, CA-6 — on Android, the student's home opens the pop-up; « Plus tard » or Escape silence it 3 days, « Installer » opens the browser's window" do
    # Lot D (entree-et-accueil-eleve-allegees) : l'invitation attend tant que la fenêtre « Ton premier exercice » peut s'ouvrir ;
    # l'élève a rendu une copie, et le cadre de la fenêtre l'a constaté (drapeau de session).
    student = create_student(classroom: create_classroom)
    create_exercise_session(student:, exercise: create_exercise, status: "completed", score_percent: 80)
    sign_in_as student
    visit student_first_exercise_path
    open_home student_home_path
    offer_install
    assert_no_selector BANNER # écran ≥ lg : jamais de pop-up

    with_mobile_viewport do
      open_home student_home_path
      offer_install
      within(BANNER) do
        assert_selector "#install_banner-title", text: tb("title.student")
        assert_text tb("body.student")
        assert_button tb(:install)
        assert_no_selector "ol"
      end

      # CA-6: « Plus tard », on this phone only: nothing reaches the server, the page stays.
      requests = resource_requests
      page.execute_script("window.samePage = true")
      click_button tb(:later)

      assert_no_selector BANNER
      assert_later_in_three_days
      assert evaluate_script("window.samePage")
      assert_equal requests, resource_requests

      store_later_until(2.days.from_now)
      open_home student_home_path
      offer_install
      assert_no_selector BANNER

      # Escape (or the cross, or the backdrop) counts as « Plus tard ».
      store_later_until(1.minute.ago)
      open_home student_home_path
      offer_install
      assert_selector BANNER
      find(BANNER).send_keys(:escape)
      assert_no_selector BANNER
      assert_later_in_three_days

      # The three days are over: the pop-up comes back; « Installer » opens the browser's window, accepted.
      store_later_until(1.minute.ago)
      open_home student_home_path
      offer_install
      within(BANNER) { click_button tb(:install) }

      assert_no_selector BANNER
      assert_equal 1, evaluate_script("window.installPrompts")
      assert_operator later_until, :<, Time.current.to_f * 1000

      # The window closed without installing counts as « Plus tard ».
      open_home student_home_path
      offer_install(outcome: "dismissed")
      within(BANNER) { click_button tb(:install) }

      assert_no_selector BANNER
      assert_later_in_three_days
    end
  end

  # Chantier installation-nouveaux-inscrits (UDR-XXXX-installation-proposee-a-tous §3) : un compte neuf voit la pop-up ; jamais deux fenêtres.
  test "a brand-new student, with no exercise to offer, gets the install pop-up open on the first visit" do
    sign_in_as create_student(classroom: create_classroom)

    with_mobile_viewport do
      open_home student_home_path
      offer_install
      assert_selector "#{BANNER}[open]"
      assert_selector "dialog[open]", count: 1
    end
  end

  test "a student offered « Ton premier exercice » sees that window alone; the install pop-up opens right after « Plus tard »" do
    classroom = create_classroom(level: create_level(name: "3ème"))
    course = create_course(level: classroom.level, material: create_material(name: "Mathématiques"), name: "Les angles")
    create_exercise(course:, lesson_wide: true, title: "Mesurer un angle")
    sign_in_as create_student(classroom:, joined_via: "standard")

    with_mobile_viewport do
      open_home student_home_path
      offer_install
      assert_selector "dialog#student_first_exercise_modal[open]"
      assert_selector "dialog[open]", count: 1
      assert_no_selector "#{BANNER}[open]"

      find("#student_first_exercise_later").click
      assert_selector "#{BANNER}[open]"
      assert_no_selector "dialog#student_first_exercise_modal[open]"
      assert_selector "dialog[open]", count: 1
    end
  end

  test "CA-7, CA-8 — on Safari iPhone, the teacher sees the two numbered steps; never a banner in the installed app" do
    as_iphone_safari do
      sign_in_as create_teacher(first_name: "Yao")

      with_mobile_viewport do
        open_home teacher_home_path
        within(BANNER) do
          assert_selector "#install_banner-title", text: tb("title.teacher")
          assert_equal [ "1 Touchez Partager", "2 Puis Sur l'écran d'accueil" ], all("ol > li").map { it.text.squish }
          assert_no_button tb(:install)
          assert_button tb(:later)
        end

        in_standalone_display_mode do
          open_home teacher_home_path
          assert_no_selector BANNER
        end
      end
    end

    # CA-8 on Android: the installed app, even if the browser announced the site installable.
    with_mobile_viewport do
      in_standalone_display_mode do
        open_home teacher_home_path
        offer_install
        assert_no_selector BANNER
      end
    end
  end

  private

  # A full load of the page (never the Turbo reload that follows a new session), its install controller connected.
  def open_home(path)
    visit path
    assert_current_path path
    assert_selector "[data-controller=install] #{BANNER}", visible: :all
    page.document.synchronize do
      connected = evaluate_script(<<~JS)
        !!window.Stimulus?.getControllerForElementAndIdentifier(document.querySelector("[data-controller=install]"), "install")
      JS
      raise Capybara::ExpectationNotMet, "le contrôleur install n'est pas encore branché" unless connected
    end
  end

  # The browser announces the site is installable: what Chrome Android fires on its own.
  # Chantier installation-avant-inscription : avant l'inscription, sur la page d'entrée et l'inscription, Chrome Android affichait
  # sa propre invitation (mini-barre « Ajouter à l'écran d'accueil ») : personne ne retenait `beforeinstallprompt` hors de
  # l'accueil connecté. L'événement est retenu sur toute page, et l'invitation garde son seul endroit, l'accueil connecté.
  test "before the sign-up, the browser's own install invitation is held back on the entry page and the sign-up" do
    with_mobile_viewport do
      [ root_path, new_session_path, new_student_registration_path ].each do |path|
        visit path
        page.execute_script("window.installHeld = null; const event = new Event('beforeinstallprompt', { cancelable: true }); " \
                            "window.dispatchEvent(event); window.installHeld = event.defaultPrevented")
        assert evaluate_script("window.installHeld"), "#{path} : l'invitation du navigateur n'est pas retenue"
        assert_no_selector BANNER
      end
    end
  end

  def offer_install(outcome: "accepted")
    page.execute_script(<<~JS, outcome)
      window.installPrompts = 0
      const event = new Event("beforeinstallprompt", { cancelable: true })
      event.prompt = () => { window.installPrompts++; return Promise.resolve() }
      event.userChoice = Promise.resolve({ outcome: arguments[0], platform: "web" })
      window.dispatchEvent(event)
    JS
  end

  # Le « close » de la <dialog> arrive après sa disparition : on attend que « Plus tard » soit écrit au lieu de le lire au vol.
  def assert_later_in_three_days
    page.document.synchronize do
      assert_in_delta 3.days.from_now.to_f * 1000, later_until, 60_000
    rescue Minitest::Assertion => error
      raise Capybara::ExpectationNotMet, error.message
    end
  end

  def later_until = evaluate_script("Number(localStorage.getItem('#{STORAGE_KEY}'))")

  def store_later_until(time)
    page.execute_script("localStorage.setItem(arguments[0], arguments[1])", STORAGE_KEY, (time.to_f * 1000).to_i.to_s)
  end

  def resource_requests = evaluate_script("performance.getEntriesByType('resource').length")

  def cdp(command, **params) = page.driver.browser.execute_cdp(command, **params)

  def as_iphone_safari
    original = evaluate_script("navigator.userAgent")
    cdp("Emulation.setUserAgentOverride", userAgent: IPHONE_SAFARI)
    yield
  ensure
    cdp("Emulation.setUserAgentOverride", userAgent: original) if original
  end

  def in_standalone_display_mode
    script = cdp("Page.addScriptToEvaluateOnNewDocument", source: STANDALONE).fetch("identifier")
    yield
  ensure
    cdp("Page.removeScriptToEvaluateOnNewDocument", identifier: script) if script
  end
end
