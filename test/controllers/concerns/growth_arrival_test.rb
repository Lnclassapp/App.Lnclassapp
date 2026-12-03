require "test_helper"

# Lot B (dashboard-aarrr), ADR attribution-premier-contact : le concern d'arrivée pose le cookie signé lnc_origin (400 jours
# glissants, premier contact) et écrit visit_landed sur toute page publique GET html non connectée ; les robots déclarés,
# les connectés, les cadres Turbo, les préchargements et les réponses en échec n'en écrivent pas.
class GrowthArrivalTest < ActionDispatch::IntegrationTest
  BOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)".freeze

  def visits = Orm::AnalyticsEvent.where(name: "visit_landed")
  def origin_cookie = cookies["lnc_origin"]
  def set_cookie = Array(response.headers["Set-Cookie"]).join("\n").lines.grep(/lnc_origin=/).first.to_s

  test "a first visit writes visit_landed with its source, campaign and page, and sets the signed origin cookie" do
    get root_path(utm_source: "WhatsApp", utm_campaign: "bac_pilote")

    assert_response :success
    event = visits.sole
    assert_equal({ "source" => "whatsapp", "campaign" => "bac_pilote", "page" => "homepage#index" }, event.properties)
    assert_nil event.user_id
    assert_match(/\A\h{8}-\h{4}-\h{4}-\h{4}-\h{12}\z/, event.visitor_id)
    assert_predicate origin_cookie, :present?
  end

  test "past the per-address limit the page still shows but the visit is no longer written" do
    GrowthArrival::VISIT_LIMIT.times do
      cookies.delete("lnc_origin")
      get root_path
    end
    assert_equal GrowthArrival::VISIT_LIMIT, visits.count

    cookies.delete("lnc_origin")
    get root_path

    assert_response :success
    assert_equal GrowthArrival::VISIT_LIMIT, visits.count
  end

  test "past the per-address limit a signup page or an invitation link without cookie writes no arrival fact" do
    GrowthArrival::VISIT_LIMIT.times do
      cookies.delete("lnc_origin")
      get new_student_registration_path
    end
    assert_equal GrowthArrival::VISIT_LIMIT, Orm::AnalyticsEvent.where(name: "signup_started").count

    cookies.delete("lnc_origin")
    get new_student_registration_path
    assert_response :success
    cookies.delete("lnc_origin")
    get teacher_invite_link_path("0a1b2c3d4e5f")

    assert_equal GrowthArrival::VISIT_LIMIT, Orm::AnalyticsEvent.where(name: "signup_started").count
    assert_equal 0, Orm::AnalyticsEvent.where(name: "invite_opened").count
  end

  test "the alias src is read like utm_source, any other label is unknown, none is direct" do
    get root_path(src: "tiktok")
    travel 31.minutes
    get root_path(utm_source: "inconnu")
    travel 31.minutes
    get root_path

    assert_equal %w[tiktok unknown direct], visits.order(:id).map { it.properties["source"] }
  end

  test "the cookie is HttpOnly, SameSite=Lax and lives 400 days" do
    freeze_time do
      get root_path(utm_source: "whatsapp")

      assert_match(/httponly/i, set_cookie)
      assert_match(/samesite=lax/i, set_cookie)
      assert_equal 400.days.from_now.to_i, Time.httpdate(set_cookie[/expires=([^;]+)/i, 1]).to_i
    end
  end

  test "the cookie keeps the first source and its expiry is pushed back at every visit" do
    first_day = Time.zone.local(2026, 3, 1, 9)
    travel_to(first_day) { get root_path(utm_source: "whatsapp") }
    travel_to(first_day + 190.days) do
      get root_path(utm_source: "facebook")

      assert_equal (first_day + 590.days).to_i, Time.httpdate(set_cookie[/expires=([^;]+)/i, 1]).to_i
    end
    origin = visits.order(:id).map { [ it.properties["source"], it.visitor_id ] }
    assert_equal %w[whatsapp facebook], origin.map(&:first)
    assert_equal 1, origin.map(&:last).uniq.size
    # Le cookie lui-même garde whatsapp : la page d'inscription suivante en tire sa source, malgré le second passage par facebook.
    travel_to(first_day + 191.days) { get new_student_entry_path }
    assert_equal "whatsapp", Orm::AnalyticsEvent.where(name: "signup_started").sole.properties["source"]
  end

  test "one visit per visitor and 30 minutes, then another" do
    get root_path
    get new_student_entry_path
    assert_equal 1, visits.count

    travel 31.minutes
    get root_path
    assert_equal 2, visits.count
  end

  def signed_origin(value) = ActionDispatch::TestRequest.create.cookie_jar.tap { it.signed[:lnc_origin] = { value: } }[:lnc_origin]

  test "a forged or unreadable origin cookie is replaced by a fresh origin, never trusted" do
    valid = { "v" => SecureRandom.uuid, "s" => "whatsapp", "c" => nil, "t" => "2026-03-01" }
    [ valid.merge("v" => "not-a-uuid"), valid.merge("t" => 20_260_301), valid.merge("t" => "2026-02-31") ].each do |forged|
      cookies["lnc_origin"] = signed_origin(forged)

      get root_path(utm_source: "facebook")

      assert_equal "facebook", visits.order(:id).last.properties["source"]
      assert_not_equal forged["v"], visits.order(:id).last.visitor_id
    end
  end

  test "a declared robot opening a signup page or an invitation link writes no arrival fact" do
    get new_student_entry_path, headers: { "User-Agent" => BOT }
    get teacher_invite_link_path("0a1b2c3d4e5f"), headers: { "User-Agent" => BOT }

    assert_equal 0, Orm::AnalyticsEvent.where(name: %w[signup_started invite_opened]).count
  end

  test "a declared robot writes nothing and gets no cookie" do
    get root_path(utm_source: "whatsapp"), headers: { "User-Agent" => BOT }

    assert_response :success
    assert_equal 0, visits.count
    assert_nil origin_cookie
  end

  test "a signed-in user, a turbo frame, a prefetch, a non-HTML request and a non-GET write nothing" do
    get root_path, headers: { "Turbo-Frame" => "modal" }
    get root_path, headers: { "Sec-Purpose" => "prefetch" }
    get root_path(format: :json)
    post session_path, params: { session: { contact: "0100000000", pin: "0000" } }
    assert_equal 0, visits.count

    student = create_student
    sign_in_as(student)
    get student_home_path
    assert_equal 0, visits.count
  end

  test "a response in failure writes nothing" do
    get "/page-qui-n-existe-pas-du-tout"

    assert_equal 0, visits.count
  end

  test "a failing journal never breaks the page" do
    stub_any_instance(Repositories::Analytics::EventLogRepository, :record, ->(**) { false }) do
      get root_path
    end

    assert_response :success
  end
end
