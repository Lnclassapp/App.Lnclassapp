require "test_helper"

# CA-11 (ADR adresse-publique-etablissement §7), Lot J (UDR accueil-eleve-ton-prochain-exercice §3.5) : « Ma classe » porte, en
# première ligne, « Inviter des camarades » : une ligne plate qui ouvre le QR (SVG) de l'adresse de l'établissement et son partage
# WhatsApp ; l'accueil n'en a plus. L'adresse ne contient ni jeton de classe ni identifiant d'élève.
class Classroom::StudentClassroomInviteQrTest < ActionDispatch::IntegrationTest
  include Classroom::JoinQrHelper

  setup do
    @classroom = create_classroom(name: "Tle D 1")
    @student = create_student(classroom: @classroom)
  end

  def tl(key, **) = I18n.t("classroom.student_classrooms.invite.#{key}", **)

  test "the first line of Ma classe is « Inviter des camarades »: a flat white row with the class name and a chevron, a button that opens the dialog" do
    sign_in_as @student

    get student_classroom_path

    school = @classroom.school.name
    assert_select "#student_classroom > ul#student_classroom_invite.rounded-card.bg-white", 1
    assert_equal "student_classroom_invite", css_select("#student_classroom > *").find { it["id"] }["id"]
    assert_select "ul#student_classroom_invite button#student_school_qr_button[type=button][aria-haspopup=dialog][aria-controls=student_school_qr_dialog][aria-label=?]",
                  tl("open_label", school:) do
      assert_select "span", text: tl("title")
      assert_select "span", text: "Tle D 1"
      assert_select "svg", 2
    end
  end

  test "the home no longer carries the QR, « Scanner » or the dialog" do
    sign_in_as @student

    get student_home_path

    assert_select "#student_school_qr, #student_school_qr_button, #student_school_qr_dialog, #student_school_qr_whatsapp", 0
    assert_no_match(/Scanner/, css_select("#main").text)
  end

  # UDR accueil-eleve-qr-agrandi CA-1, CA-3 : la fenêtre du QR en grand (plein écran au téléphone) et le partage WhatsApp, qui
  # n'envoie que l'adresse publique de l'établissement, ni jeton de classe ni identifiant d'élève.
  test "CA-1: the dialog is a phone-full dialog named by its title and described by its hint, with the QR in large" do
    sign_in_as @student

    get student_classroom_path

    school = @classroom.school.name
    assert_select "dialog#student_school_qr_dialog.dialog-phone-full:not([open])[aria-describedby=student_school_qr_dialog_hint]" do
      assert_select "#student_school_qr_dialog-title", text: tl("qr_dialog.title")
      assert_select "#student_school_qr_large[role=img][aria-label=?] svg", tl("qr_label", school:)
      assert_select "#student_school_qr_dialog_hint", text: tl("qr_dialog.hint")
    end
  end

  test "CA-3: the WhatsApp share carries the school address only" do
    sign_in_as @student

    get student_classroom_path

    link = css_select("a#student_school_qr_whatsapp").first
    assert link, "the WhatsApp share link is missing"
    assert_equal "_blank", link["target"]
    text = CGI.unescape(link["href"].delete_prefix("https://wa.me/?text="))
    assert_equal tl("qr_dialog.whatsapp_message", school: @classroom.school.name,
                    url: school_signup_link_url(@classroom.school.public_id, host: "www.example.com")), text
    assert_not_includes text, @classroom.link_token.to_s
    assert_not_includes text, @student.public_id.to_s
  end

  test "CA-11: the QR encodes the school address only, no class token and no student identifier" do
    url = school_signup_link_url(@classroom.school.public_id, host: "www.example.com")

    assert_match %r{/ecole/#{@classroom.school.public_id}\z}, url
    assert_not_includes url, @classroom.link_token.to_s
    assert_not_includes url, @student.public_id.to_s
    assert_includes school_signup_qr_svg(@classroom.school.public_id), "<svg"
  end
end
