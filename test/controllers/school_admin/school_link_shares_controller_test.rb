require "test_helper"

# UDR accueil-direction §3.2 : « Envoyer le lien » de la carte d'adoption partage le lien de l'établissement à un enseignant
# par son prénom. Le serveur compose seul le message ; seul un enseignant de CET établissement peut être nommé ; le partage
# s'écrit (class_link_shared, kind school) avant la redirection vers WhatsApp.
class SchoolAdmin::SchoolLinkSharesControllerTest < ActionDispatch::IntegrationTest
  setup do
    @school = create_school(name: "Lycée Moderne de Bouaké")
    @admin = create_school_admin(school: @school)
    @awa = create_teacher(school: @school, first_name: "Awa", last_name: "Koné")
    sign_in_as @admin
  end

  def shared_text = Rack::Utils.parse_query(URI.parse(response.location).query).fetch("text")
  def shares = Orm::AnalyticsEvent.where(name: "class_link_shared")

  test "a teacher of the school is greeted by first name in the message, with the school's link, and the share is recorded" do
    post school_admin_school_link_share_path(teacher: @awa.public_id)

    assert_response :see_other
    assert_equal "wa.me", URI.parse(response.location).host
    link = teacher_invite_link_url(Orm::School.find(@school.id).direction_invite_token)
    assert_equal I18n.t("school_admin.classrooms.adoption.send_link_message", first_name: "Awa", link:), shared_text
    assert_equal [ { "channel" => "whatsapp", "kind" => "school" } ], shares.map(&:properties)
  end

  test "without a teacher, the message is the school's usual one" do
    post school_admin_school_link_share_path

    assert_response :see_other
    assert_match(/Lycée Moderne de Bouaké/, shared_text)
    assert_equal 1, shares.count
  end

  test "a teacher of another school, or an unknown one, is a 404 and records nothing" do
    other = create_teacher(school: create_school(name: "Lycée Classique d'Abidjan"), first_name: "Intruse")

    [ other.public_id, "inconnu" ].each do |public_id|
      post school_admin_school_link_share_path(teacher: public_id)

      assert_response :not_found, public_id
    end
    assert_equal 0, shares.count
  end

  test "a teacher who left the school is not found either" do
    create_teacher_departure(teacher: @awa, school: @school, detached_by: @admin)
    Orm::TeacherSchool.where(teacher: @awa, school: @school).delete_all

    post school_admin_school_link_share_path(teacher: @awa.public_id)

    assert_response :not_found
  end

  test "a forged address in the parameters never reaches the message" do
    post school_admin_school_link_share_path(teacher: @awa.public_id), params: { url: "https://evil.example/", text: "piège" }

    assert_no_match(/evil|piège/, response.location)
  end
end
