require "test_helper"

# Chantier dashboard-aarrr, Lot D (ADR XXXX journal d'événements §4.3) : deux faits que seul le navigateur connaît.
# Menace : seuls pwa_installed et push_opened passent, nom et identifiant d'envoi seulement (jamais de corps libre) ;
# un autre nom reçoit 422 ; push_opened sans session, ou pour un envoi d'autrui, n'écrit rien ; une requête d'un autre site est refusée.
module Analytics
  class BrowserEventsControllerTest < ActionDispatch::IntegrationTest
    ANDROID = "Mozilla/5.0 (Linux; Android 13; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36".freeze

    def post_event(params, headers: {})
      post analytics_browser_events_path, params: params.to_json, headers: { "Content-Type" => "application/json" }.merge(headers)
    end

    def events(name) = Orm::AnalyticsEvent.where(name:)

    test "l'installation d'un visiteur non connecté écrit pwa_installed, sans compte, avec la plateforme, une fois par visiteur" do
      get root_path
      visitor = Orm::AnalyticsEvent.find_by!(name: "visit_landed").visitor_id

      2.times { post_event({ name: "pwa_installed" }, headers: { "User-Agent" => ANDROID }) }

      assert_response :no_content
      event = events("pwa_installed").sole
      assert_nil event.user_id
      assert_equal visitor, event.visitor_id
      assert_equal "install:v:#{visitor}", event.dedup_key
      assert_equal({ "platform" => "android" }, event.properties)
    end

    test "sans cookie d'origine lisible, l'installation anonyme n'écrit rien" do
      post_event({ name: "pwa_installed" }, headers: { "User-Agent" => ANDROID })
      assert_response :no_content

      cookies["lnc_origin"] = "falsifie"
      post_event({ name: "pwa_installed" })

      assert_response :no_content
      assert_equal 0, events("pwa_installed").count
    end

    test "l'installation d'un élève connecté l'écrit sur son compte, une seule fois" do
      student = create_student
      sign_in_as(student)

      2.times { post_event({ name: "pwa_installed" }) }

      assert_response :no_content
      event = events("pwa_installed").sole
      assert_equal student.id, event.user_id
      assert_equal "student", event.role
    end

    test "le clic sur la notification écrit un seul push_opened, même rejoué" do
      student = create_student
      create_push_delivery(user: student, motive: "result", object_key: "result:abc")
      sign_in_as(student)

      2.times { post_event({ name: "push_opened", delivery: "result:abc" }) }

      assert_response :no_content
      event = events("push_opened").sole
      assert_equal student.id, event.user_id
      assert_equal({ "motive" => "result" }, event.properties)
    end

    test "un envoi qui n'est pas le sien, ou inconnu, n'écrit rien" do
      create_push_delivery(user: create_student, motive: "result", object_key: "result:abc")
      sign_in_as(create_student)

      post_event({ name: "push_opened", delivery: "result:abc" })
      post_event({ name: "push_opened", delivery: "result:inconnu" })
      post_event({ name: "push_opened" })

      assert_response :no_content
      assert_equal 0, events("push_opened").count
    end

    test "push_opened sans session n'écrit rien" do
      create_push_delivery(user: create_student, motive: "result", object_key: "result:abc")

      post_event({ name: "push_opened", delivery: "result:abc" })

      assert_response :no_content
      assert_equal 0, events("push_opened").count
    end

    test "la copie du lien de classe par un enseignant écrit class_link_shared, une fois par jour" do
      teacher = create_teacher
      sign_in_as(teacher)

      2.times { post_event({ name: "class_link_shared", kind: "classroom" }) }

      assert_response :no_content
      event = events("class_link_shared").sole
      assert_equal teacher.id, event.user_id
      assert_equal({ "kind" => "classroom", "channel" => "copy" }, event.properties)
    end

    test "l'ouverture du QR de la classe par un enseignant écrit class_link_shared canal qr ; direction et école, élève refusé" do
      teacher = create_teacher
      sign_in_as(teacher)
      post_event({ name: "class_link_shared", kind: "classroom", channel: "qr" })
      post_event({ name: "class_link_shared", kind: "school", channel: "qr" })

      assert_response :no_content
      event = events("class_link_shared").sole
      assert_equal [ teacher.id, { "kind" => "classroom", "channel" => "qr" } ], [ event.user_id, event.properties ]

      sign_in_as(create_student)
      post_event({ name: "class_link_shared", kind: "classroom", channel: "qr" })
      assert_equal 1, events("class_link_shared").count
    end

    test "class_link_shared sans compte enseignant n'écrit rien" do
      post_event({ name: "class_link_shared", kind: "classroom" })
      sign_in_as(create_student)
      post_event({ name: "class_link_shared", kind: "classroom" })

      assert_response :no_content
      assert_equal 0, events("class_link_shared").count
    end

    test "un nom d'événement non autorisé reçoit 422 et n'écrit rien" do
      sign_in_as(create_student)

      [ "exercise_completed", "card_activated", "active_day", "", "n'importe quoi" ].each do |name|
        post_event({ name: })
        assert_response :unprocessable_entity, name.inspect
      end
      post_event({})
      assert_response :unprocessable_entity
      assert_equal 0, Orm::AnalyticsEvent.where.not(name: "login_succeeded").count # la connexion de l'élève écrit login_succeeded
    end

    test "aucun corps libre : les autres champs ne finissent pas dans le journal" do
      student = create_student
      create_push_delivery(user: student, motive: "result", object_key: "result:abc")
      sign_in_as(student)

      post_event({ name: "push_opened", delivery: "result:abc", properties: { phone: "0102030405" }, motive: "inactive", user_id: 999 })

      event = events("push_opened").sole
      assert_equal student.id, event.user_id
      assert_equal({ "motive" => "result" }, event.properties)
    end

    test "une requête venue d'un autre site est refusée" do
      post_event({ name: "pwa_installed" }, headers: { "Sec-Fetch-Site" => "cross-site" })

      assert_response :forbidden
      assert_equal 0, Orm::AnalyticsEvent.count
    end

    test "au-delà de 30 appels par minute, 429" do
      31.times { post_event({ name: "pwa_installed" }) }

      assert_response :too_many_requests
    end
  end
end
