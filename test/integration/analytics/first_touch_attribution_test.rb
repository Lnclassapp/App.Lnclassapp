require "test_helper"

# Lot B (dashboard-aarrr), ADR attribution-premier-contact : l'inscription est attribuée à la source de la première visite
# (premier contact), gardée dans le cookie signé lnc_origin, puis copiée sur le compte et dans signup_completed.
module Analytics
  class FirstTouchAttributionTest < ActionDispatch::IntegrationTest
    setup do
      @drena = create_drena(name: "Abidjan 1")
      @school = create_school(drena: @drena, name: "Lycée Moderne de Cocody")
      @level = create_level(name: "3ème")
      @classroom = create_classroom(school: @school, level: @level, name: "3e 2")
    end

    def sign_up_student(contact: "0701020304")
      post student_registrations_path, params: { student_registration: {
        last_name: "KOUASSI", first_name: "Aya Marie", gender: "female", contact:, pin: "4821", pin_confirmation: "4821",
        drena_public_id: @drena.public_id, school_public_id: @school.public_id, level_slug: @level.slug,
        classroom_public_id: @classroom.public_id
      } }
      Orm::User.find_by(contact:)
    end

    def completed(user) = Orm::AnalyticsEvent.find_by!(name: "signup_completed", user_id: user.id)

    def account_origin(user) = user.reload.then { [ it.origin_source, it.origin_campaign ] }

    test "arrived by WhatsApp, back by Facebook, signs up 10 days later: the account and signup_completed say whatsapp" do
      get root_path(utm_source: "whatsapp", utm_campaign: "bac_pilote")
      travel 3.days
      get new_student_registration_path(utm_source: "facebook")
      travel 7.days
      student = sign_up_student

      assert_redirected_to student_home_path
      assert_equal [ "whatsapp", "bac_pilote" ], account_origin(student)
      assert_not_nil student.origin_visitor_id
      assert_not_nil student.origin_seen_at
      event = completed(student)
      assert_equal "whatsapp", event.properties["source"]
      assert_equal "bac_pilote", event.properties["campaign"]
      assert_equal student.origin_visitor_id, event.visitor_id
    end

    test "the first-touch origin is never rewritten by the account afterwards" do
      get root_path(utm_source: "whatsapp")
      student = sign_up_student
      get root_path(utm_source: "tiktok")

      assert_equal "whatsapp", student.reload.origin_source
    end

    test "a browser without an origin cookie signs up as direct" do
      student = sign_up_student

      assert_equal [ "direct", nil ], [ student.origin_source, student.origin_visitor_id ]
      assert_equal "direct", completed(student).properties["source"]
    end

    test "an origin cookie edited by hand is ignored: direct" do
      get root_path(utm_source: "whatsapp")
      cookies["lnc_origin"] = "#{cookies['lnc_origin']}x"
      student = sign_up_student

      assert_equal "direct", student.origin_source
      assert_equal "direct", completed(student).properties["source"]
    end

    test "an origin cookie that is not signed at all is ignored: direct" do
      cookies["lnc_origin"] = { "v" => SecureRandom.uuid, "s" => "whatsapp" }.to_json
      student = sign_up_student

      assert_equal "direct", student.origin_source
    end

    test "a signed cookie with an unknown source or a bad visitor id is ignored: direct" do
      jar = ActionDispatch::Request.new(Rails.application.env_config.merge("rack.input" => StringIO.new)).cookie_jar
      jar.signed[:lnc_origin] = { "v" => "pas-un-uuid", "s" => "whatsapp", "c" => nil, "t" => "2026-03-01" }
      cookies["lnc_origin"] = jar[:lnc_origin]
      student = sign_up_student

      assert_equal "direct", student.origin_source
    end

    test "a teacher signs up with the same first-touch origin" do
      material = create_material(name: "SVT", shortname: "SVT")
      get root_path(utm_source: "facebook")
      post teacher_registrations_path, params: { teacher_registration: {
        last_name: "KONE", first_name: "Awa", gender: "female", contact: "0501020304", pin: "4821",
        drena_public_id: @drena.public_id, school_public_id: @school.public_id, material_slug: material.slug
      } }

      teacher = Orm::User.find_by!(contact: "0501020304")
      assert_equal "facebook", teacher.origin_source
      assert_equal "facebook", completed(teacher).properties["source"]
    end

    test "the signup_started event of the entry screen is written once per visitor, role and day" do
      get new_student_entry_path(utm_source: "whatsapp")
      get new_student_registration_path

      event = Orm::AnalyticsEvent.where(name: "signup_started").sole
      assert_equal "whatsapp", event.properties["source"]
      assert_nil event.user_id
    end

    test "the teacher sign-up page writes signup_started once, whatever the page the visitor opens next" do
      get new_teacher_registration_path(utm_source: "ecole", confirmed: 1)
      get new_teacher_registration_path(confirmed: 1)

      event = Orm::AnalyticsEvent.where(name: "signup_started").sole
      assert_equal({ "source" => "ecole", "flow" => "teacher" }, event.properties)
    end

    test "a teacher invite link writes invite_opened, never the token in clear" do
      get teacher_invite_link_path("0a1b2c3d4e5f")

      invite = Orm::AnalyticsEvent.where(name: "invite_opened").sole
      assert_equal({ "kind" => "teacher_link" }, invite.properties)
      assert_not_includes invite.dedup_key, "0a1b2c3d4e5f"
    end

    test "a class link writes invite_opened and signup_started, never the token in clear" do
      get join_classroom_path(@classroom.reload.link_token, utm_source: "whatsapp")

      invite = Orm::AnalyticsEvent.where(name: "invite_opened").sole
      assert_equal({ "kind" => "class_link" }, invite.properties)
      assert_not_includes invite.dedup_key, @classroom.link_token
      assert_equal 1, Orm::AnalyticsEvent.where(name: "signup_started").count
    end

    test "a journal that fails never fails the sign-up and the failure is reported with the event name" do
      reports = []
      subscriber = Object.new
      subscriber.define_singleton_method(:report) { |error, **options| reports << [ error, options ] }
      Rails.error.subscribe(subscriber)
      Orm::AnalyticsEvent.define_singleton_method(:insert_all) { |*, **| raise ActiveRecord::StatementInvalid, "journal down" }

      student = sign_up_student

      assert_redirected_to student_home_path
      assert_not_nil student
      assert_equal 0, Orm::AnalyticsEvent.count
      assert_includes reports.map { it.last.dig(:context, :event) }, "signup_completed"
    ensure
      Orm::AnalyticsEvent.singleton_class.send(:remove_method, :insert_all)
      Rails.error.unsubscribe(subscriber)
    end
  end
end
