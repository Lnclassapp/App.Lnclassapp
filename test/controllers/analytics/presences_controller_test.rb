require "test_helper"

# ADR « temps passé et suivi des entretiens » §4 : le battement est un POST sans corps lu. Visiteur 401, équipe 204 sans écriture,
# autre site 403, plus de 3 par minute et par compte 429.
module Analytics
  class PresencesControllerTest < ActionDispatch::IntegrationTest
    def beat(headers: {}, params: {}) = post(analytics_presence_path, params:, headers:)

    test "a signed-in student adds 60 s to today's row" do
      student = create_student
      sign_in_as(student)

      beat

      assert_response :no_content
      assert_equal 60, Orm::AnalyticsDailyPresence.find_by!(user_id: student.id, day: Time.current.utc.to_date).seconds
    end

    test "a visitor gets 401 and nothing is written" do
      beat

      assert_response :unauthorized
      assert_equal 0, Orm::AnalyticsDailyPresence.count
    end

    test "the team gets 204 and nothing is written" do
      sign_in_as(create_team_member)

      beat

      assert_response :no_content
      assert_equal 0, Orm::AnalyticsDailyPresence.count
    end

    test "a cross-site call gets 403" do
      sign_in_as(create_student)

      beat(headers: { "Sec-Fetch-Site" => "cross-site" })

      assert_response :forbidden
      assert_equal 0, Orm::AnalyticsDailyPresence.count
    end

    test "the body is ignored" do
      student = create_student
      sign_in_as(student)

      beat(params: { user_id: 999, seconds: 9999, day: "2020-01-01" })

      assert_response :no_content
      assert_equal [ student.id ], Orm::AnalyticsDailyPresence.pluck(:user_id)
      assert_equal 60, Orm::AnalyticsDailyPresence.sole.seconds
    end

    test "a body carrying an address adds no line to the event journal" do
      sign_in_as(create_student)
      before = Orm::AnalyticsEvent.count

      beat(params: { url: "https://lnclass.test/lecons/12?token=abc", address: "12 rue des Lilas", path: "/classe" })

      assert_response :no_content
      assert_equal before, Orm::AnalyticsEvent.count
    end

    test "a second beat within 50 s adds nothing, and the answer is the same" do
      student = create_student
      sign_in_as(student)

      2.times { beat }

      assert_response :no_content
      assert_equal 60, Orm::AnalyticsDailyPresence.sole.seconds
    end

    test "more than 3 calls a minute for one account gets 429" do
      sign_in_as(create_student)

      4.times { beat }

      assert_response :too_many_requests
    end

    test "without the CSRF token the call is refused when forgery protection is on" do
      sign_in_as(create_student)
      previous = ActionController::Base.allow_forgery_protection
      ActionController::Base.allow_forgery_protection = true

      beat

      assert_response :unprocessable_entity
      assert_equal 0, Orm::AnalyticsDailyPresence.count
    ensure
      ActionController::Base.allow_forgery_protection = previous
    end
  end
end
