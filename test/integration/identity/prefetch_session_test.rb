require "test_helper"

# Chantier toast-bienvenue-classe-intermittent. Turbo prefetches a link under the pointer (X-Sec-Purpose: prefetch) while
# a form's redirect is still on its way: the session cookie the prefetch sends back must not replace the one that carries
# the flash of the redirect, or the page it leads to opens without its toast. A prefetch reads the session, never writes it.
class Identity::PrefetchSessionTest < ActionDispatch::IntegrationTest
  PREFETCH = { "X-Sec-Purpose" => "prefetch" }.freeze
  SESSION_KEY = Rails.application.config.session_options.fetch(:key)
  WELCOME = /#{Regexp.escape(I18n.t("classroom.joins.create.welcome"))}/

  setup do
    school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school:, level: create_level(name: "6ème"), name: "6ème 1")
    sign_in_as create_student(classroom: create_classroom(school:, name: "6ème 3", status: "archived"))
  end

  test "the logo prefetched between « Rejoindre cette classe » and the home leaves the welcome toast to the home" do
    post join_classroom_path(@classroom.reload.link_token)
    assert_redirected_to student_home_path

    # After the click, the window grows back and the logo of the page (a link to /) comes under the pointer.
    get root_path, headers: PREFETCH
    assert_redirected_to student_home_path
    assert_not_includes response.headers["Set-Cookie"].to_s, "#{SESSION_KEY}=", "the prefetch wrote the session cookie"

    get student_home_path
    assert_select "#toasts", text: WELCOME
  end

  # Cas symétrique : sans préchargement, le flash reste montré une fois, sur la page où mène la redirection.
  test "without a prefetch, the home shows the welcome toast once" do
    post join_classroom_path(@classroom.reload.link_token)
    follow_redirect!

    assert_select "#toasts", text: WELCOME
    get student_home_path
    assert_select "#toasts", text: WELCOME, count: 0
  end

  # L'en-tête ne vaut que pour une lecture : un envoi qui le porte écrit la session comme les autres.
  test "a POST carrying the prefetch header still writes the session, flash included" do
    post join_classroom_path(@classroom.reload.link_token), headers: PREFETCH
    assert_includes response.headers["Set-Cookie"].to_s, "#{SESSION_KEY}="

    follow_redirect!
    assert_select "#toasts", text: WELCOME
  end
end
