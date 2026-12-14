require "test_helper"

# Pilotage produit, Lot J (UDR accueil-eleve-ton-prochain-exercice) : « Ton prochain exercice » est la première chose de l'accueil de
# l'élève, une seule carte et un seul bouton dans chaque état ; la série de la semaine est dans le bandeau ; chaque état obligatoire
# (vide, erreur, accès bloqué) a son test. L'accueil de la page entière est dans student_homes_controller_test.rb.
class Classroom::StudentHomesNextStepTest < ActionDispatch::IntegrationTest
  CARD = "section#student_next_step".freeze

  setup do
    @classroom = create_classroom(name: "Tle D 1", school: create_school(name: "Lycée Classique"), level: create_level(name: "Tle"))
    @student = create_student(classroom: @classroom, first_name: "Aya", last_name: "Kouassi")
    @svt = create_material(name: "SVT", category: "science")
    @course = create_course(name: "Génétique", material: @svt, level: @classroom.level)
    @essential = create_essential(course: @course, name: "La méiose")
  end

  def tl(key, **) = I18n.t("classroom.student_homes.#{key}", **)

  def assign_exercise(title, due_on: nil, assigned_at: 2.days.ago, questions: 3, **)
    exercise = create_exercise(essential: @essential, title:, questions:)
    create_assignment(classroom: @classroom, assignable: exercise, assigned_at:, due_on:, **)
    exercise
  end

  def complete(exercise, score: 80)
    create_exercise_session(student: @student, exercise:, status: "completed", score_percent: score).tap { create_attempt(session: it) }
  end


  def visit
    sign_in_as @student
    get student_home_path
    assert_response :success
  end

  # L'unique carte d'action : ce qu'on lit en premier dans la colonne, avec un seul bouton ou lien principal.
  def assert_single_card(state, primary: 1)
    assert_select CARD, 1
    assert_select "#{CARD}[data-state=?]", state.to_s
    assert_equal CARD.delete_prefix("section"), "##{css_select('#student_home section').first['id']}"
    assert_select "#{CARD} .ui-button-primary", primary
    assert_select "#{CARD} .ui-button-secondary", 0
    assert_select "#student_class_card, #student_choose_class, #student_school_qr_button, #student_school_qr_dialog", 0
  end

  test "a late exercise: the card is the first section, the oldest late one, its late badge in words, one button that starts it, the other late ones go to Ma classe" do
    older = assign_exercise("Retard ancien", due_on: Date.current - 2, assigned_at: 6.days.ago, questions: 6)
    assign_exercise("Retard récent", due_on: Date.yesterday)
    assign_exercise("Pour samedi", due_on: Date.current + 3)
    sign_in_as @student

    get student_home_path

    assert_single_card :late
    assert_select "#{CARD}[aria-labelledby=student_next_step_title][data-turbo-prefetch=false]"
    assert_select "#{CARD} p.uppercase", text: tl("next_step.first_overline")
    assert_select "#{CARD} h2#student_next_step_title.text-xl.font-medium.text-ink.line-clamp-2", text: "Retard ancien"
    assert_select "#{CARD} p.text-sm.text-mute", text: /\ASVT · devoir de .+ · #{Regexp.escape(tl('next_step.questions', count: 6))}\z/
    assert_select "#{CARD} span", text: /En retard/
    assert_select "#{CARD} form[action=?][method=post]", exercise_sessions_path(older.public_id) do
      assert_select "button.ui-button-primary[aria-label=?]", tl("next_step.start_label", title: "Retard ancien"), text: tl("next_step.start")
    end
    assert_select "#{CARD} a[href=?]", student_classroom_path, text: tl("next_step.others", count: 1)
  end

  test "the teacher who gave the exercise is named in its details, an anonymised one is not" do
    teacher = create_teacher(last_name: "Touré", gender: "male")
    assign_exercise("Signé", due_on: Date.current + 2, by: teacher)
    sign_in_as @student

    get student_home_path

    assert_select "#{CARD} p.text-mute", text: /devoir de M\. Touré/

    Orm::User.where(id: teacher.id).update_all(anonymized_at: Time.current)
    get student_home_path
    assert_select "#{CARD} p.text-mute", text: /devoir de ta classe/
  end

  test "an exercise to come: the nearest due date, « À rendre » in words, no other-late link" do
    assign_exercise("Dans quatre jours", due_on: Date.current + 4)
    assign_exercise("Demain", due_on: Date.current + 1)
    visit

    assert_single_card :due
    assert_select "#{CARD} h2", text: "Demain"
    assert_select "#{CARD} span", text: /À rendre/
    assert_select "#{CARD} a[href=?]", student_classroom_path, 0
  end

  test "a copy in progress: « Reprendre à la question N » opens that copy, no POST" do
    exercise = assign_exercise("En cours", due_on: Date.current + 2, questions: 5)
    copy = create_exercise_session(student: @student, exercise:, answered_count: 2)
    exercise.questions.first(2).each { |question| create_attempt(session: copy, question:) }
    visit

    assert_single_card :due
    assert_select "#{CARD} a.ui-button-primary[href=?]", exercise_session_path(copy.public_id), text: tl("next_step.resume", number: 3)
    assert_select "#{CARD} form", 0
  end

  test "« Ton premier exercice » until an exercise is passed, then « Ton prochain exercice »" do
    assign_exercise("Un devoir", due_on: Date.current + 2)
    visit
    assert_select "#{CARD} p.uppercase", text: tl("next_step.first_overline")

    complete(create_exercise(essential: @essential), score: 80)
    get student_home_path
    assert_select "#{CARD} p.uppercase", text: tl("next_step.overline")
  end

  test "everything assigned is done and a sheet waits: the oldest sheet to review, « Revoir la fiche »" do
    complete(assign_exercise("Fait", due_on: Date.current + 1))
    older = create_essential(course: @course, name: "Ancienne fiche")
    create_gap(student: @student, essential: older, created_at: 3.days.ago,
               source_session: create_exercise_session(student: @student, exercise: create_exercise(essential: older), status: "completed", score_percent: 40))
    visit

    assert_single_card :review
    assert_select "#{CARD} p.uppercase", text: tl("next_step.review.overline")
    assert_select "#{CARD} h2", text: "Ancienne fiche"
    assert_select "#{CARD} p.text-mute", text: tl("next_step.review.meta", material: "SVT")
    assert_select "#{CARD} a.ui-button-primary[href=?]", course_path(@course.slug, anchor: "notion-#{older.slug}"), text: tl("next_step.review.open")
  end

  test "no assignment: the exercise advised for the level, said so, one button that starts it" do
    advised = create_exercise(essential: @essential, title: "Les étapes de la méiose", questions: 4)
    visit

    assert_single_card :unassigned
    assert_select "#{CARD} h2", text: "Les étapes de la méiose"
    assert_select "#{CARD} p.text-mute", text: "SVT · #{tl('next_step.advised_level')} · #{tl('next_step.questions', count: 4)}"
    assert_select "#{CARD} form[action=?] button.ui-button-primary", exercise_sessions_path(advised.public_id), text: tl("next_step.advised")
    assert_select "#{CARD} a[href=?]", student_classroom_path, 0
  end

  test "no assignment, the advised exercise is in progress: the card resumes it at the question after the last answer" do
    advised = create_exercise(essential: @essential, title: "En cours conseillé", questions: 4)
    copy = create_exercise_session(student: @student, exercise: advised, answered_count: 1)
    visit

    assert_select "#{CARD} a.ui-button-primary[href=?]", exercise_session_path(copy.public_id), text: tl("next_step.resume", number: 2)
  end

  test "all done: « Tout est fait », the count, then the next advised exercise" do
    2.times { |index| complete(assign_exercise("Fait #{index}", due_on: Date.current + 1)) }
    create_exercise(essential: @essential, title: "Pour continuer")
    visit

    assert_single_card :all_done
    assert_select "#{CARD} p.uppercase", text: tl("next_step.done_overline")
    assert_select "#{CARD} h2", text: "Pour continuer"
    assert_select "#{CARD} p", text: tl("next_step.done_count", count: 2, total: 2)
    assert_select "#{CARD} .ui-button-primary", text: tl("next_step.advised")
  end

  test "nothing left to advise at the level: « Choisir un exercice » leads to the lessons, never a card without a button" do
    visit

    assert_single_card :unassigned
    assert_select "#{CARD} h2", text: tl("next_step.choose.title")
    assert_select "#{CARD} a.ui-button-primary[href=?]", courses_path, text: tl("next_step.choose.action")

    complete(assign_exercise("Seul devoir", due_on: Date.current + 1))
    get student_home_path
    assert_single_card :all_done
    assert_select "#{CARD} a.ui-button-primary[href=?]", courses_path, text: tl("next_step.choose.action")
  end

  test "access blocked: the card says so and leads to the subscription; the notice is not shown a second time" do
    assign_exercise("Un devoir", due_on: Date.current + 2)
    stub_const(Entities::Billing::Offer, :BETA_ENDS_ON, Date.new(2026, 1, 1)) do
      stub_const(Entities::Billing::Offer, :FREE_DAYS, 0) do
        visit
      end
    end

    assert_single_card :blocked
    assert_select "#{CARD} h2", text: tl("next_step.blocked.title")
    assert_select "#{CARD} a.ui-button-primary[href=?]", billing_subscription_path, text: tl("next_step.blocked.action")
    assert_select "section[aria-label=?]", I18n.t("billing.subscriptions.home_notice.label"), 0
    assert_select "#{CARD} form", 0
  end

  test "access open: the free-period notice stays under the grid, the card is the exercise" do
    assign_exercise("Un devoir", due_on: Date.current + 2)
    stub_const(Entities::Billing::Offer, :BETA_ENDS_ON, Date.new(2026, 1, 1)) do
      visit
    end

    assert_single_card :due
    assert_select "section[aria-label=?]", I18n.t("billing.subscriptions.home_notice.label"), 1
  end

  test "the exercise of the card leaves « À faire »; the others stay there" do
    assign_exercise("Le prochain", due_on: Date.current + 1)
    assign_exercise("Le suivant", due_on: Date.current + 2)
    visit

    assert_select "#{CARD} h2", text: "Le prochain"
    assert_select "#student_to_do li", 1
    assert_select "#student_to_do li", text: /Le suivant/
    assert_no_match(/Le prochain/, css_select("#student_to_do").text)
  end

  test "« À faire » is absent when the card is its only exercise" do
    assign_exercise("Le seul", due_on: Date.current + 1)
    visit

    assert_select "#student_to_do", 0
  end

  def history = get(student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" })

  test "the copy the card resumes leaves the history; another copy in progress stays" do
    card_exercise = assign_exercise("Dans la carte", due_on: Date.current + 1)
    card_copy = create_exercise_session(student: @student, exercise: card_exercise, answered_count: 1)
    other = create_exercise_session(student: @student, exercise: create_exercise(essential: @essential, title: "Autre copie"), answered_count: 1)
    sign_in_as @student

    history

    assert_select "turbo-frame#student_home_recent_activity a[href=?]", exercise_session_path(card_copy.public_id), 0
    assert_select "turbo-frame#student_home_recent_activity a[href=?]", exercise_session_path(other.public_id)
  end

  test "the advised copy in progress of the card leaves the history too" do
    advised = create_exercise(essential: @essential, title: "Conseillé en cours")
    copy = create_exercise_session(student: @student, exercise: advised, answered_count: 1)
    complete(create_exercise(essential: @essential, title: "Terminé"), score: 30)
    sign_in_as @student

    history

    assert_select "turbo-frame#student_home_recent_activity a[href=?]", exercise_session_path(copy.public_id), 0
    assert_select "turbo-frame#student_home_recent_activity li", 1
  end

  test "error: the read of the card fails: reported, an error state with « Réessayer » replaces the card, the rest of the page shows" do
    complete(assign_exercise("Fait", due_on: Date.current + 1))
    reported = []
    subscriber = Class.new { define_method(:report) { |error, **| reported << error.class } }.new
    Rails.error.subscribe(subscriber)
    sign_in_as @student

    stub_any_instance(Queries::Classroom::StudentHomeQuery, :oldest_review, ->(*, **) { raise ActiveRecord::StatementInvalid, "boom" }) do
      get student_home_path
    end

    assert_response :success
    assert_equal [ ActiveRecord::StatementInvalid ], reported
    assert_select "#{CARD}[data-state=failed] [role=alert]" do
      assert_select "*", text: tl("next_step.failed.title")
      assert_select "a[href=?]", student_home_path, text: tl("next_step.failed.retry")
    end
    assert_select "#{CARD} .ui-button-primary", 0
    assert_select "nav#student_subjects a#subject_svt"
  ensure
    Rails.error.unsubscribe(subscriber) if subscriber
  end

  test "empty: no classroom: « Choisis ta classe » is the only card; no class label, no streak, nothing to start" do
    complete(create_exercise(essential: @essential))
    Orm::ClassroomStudent.where(student: @student).update_all(left_at: 10.days.ago, removed_at: 10.days.ago, removed_by_id: create_teacher.id)
    visit

    assert_select "section#student_choose_class", 1
    assert_select "#{CARD}, #student_band_class, #student_week, #student_head, #student_head_class, #student_head_week", 0
    assert_select "section#student_choose_class .ui-button-primary", 1
  end

  test "the page of a teacher and of the team is refused (role without access)" do
    sign_in_as create_teacher(school: @classroom.school, material: @svt, classrooms: [ @classroom ])
    get student_home_path
    assert_response :forbidden
  end

  # Le libellé de classe du bandeau est la porte de « Ma classe » ; la colonne de l'ordinateur le redit en tête.
  test "the band carries the class label, the door of Ma classe, with its school sigle; the computer repeats it above the card" do
    @classroom.school.update!(sigle: "CM1T")
    visit

    assert_select "header.student-band a#student_band_class[href=?][aria-label=?]", student_classroom_path,
                  tl("class_link.aria", classroom: "Tle D 1"), text: tl("class_link.label", classroom: "Tle D 1", school: "CM1T")
    assert_select "#student_home > div:first-child a#student_head_class[href=?]", student_classroom_path
    assert_select "#student_head.max-lg\\:hidden"
    # Ordre de tabulation : avatar, libellé de classe, aide, puis le bouton de la carte.
    links = css_select("header.student-band a")
    assert_equal 3, links.size
    assert_equal [ "student_band_class", help_path ], [ links[1]["id"], links[2]["href"] ]
  end

  test "the school name stands in for a missing sigle" do
    visit

    assert_select "a#student_band_class", text: tl("class_link.label", classroom: "Tle D 1", school: "Lycée Classique")
  end

  # La série de la semaine (§3.3) : lundi à dimanche, un jour compte s'il y a un exercice terminé.
  WEDNESDAY = Time.zone.local(2026, 12, 9, 10, 0)

  def complete_on(*times)
    exercise = create_exercise(essential: @essential)
    times.each { |time| create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 80).update_columns(completed_at: time) }
  end

  test "zero day this week: no streak block at all, band or column" do
    travel_to(WEDNESDAY) do
      complete_on(Time.zone.local(2026, 12, 6, 20, 0))
      visit
    end

    assert_select "#student_week, #student_head_week", 0
    assert_no_match(/jour cette semaine|jours cette semaine/, response.body)
  end

  test "three days this week: five segments, three filled, said in words and by a label; the same in the column" do
    travel_to(WEDNESDAY) do
      complete_on(Time.zone.local(2026, 12, 7, 9, 0), Time.zone.local(2026, 12, 8, 9, 0), Time.zone.local(2026, 12, 8, 18, 0), Time.zone.local(2026, 12, 9, 8, 0))
      visit
    end

    %w[student_week student_head_week].each do |id|
      assert_select "div##{id}[role=img][aria-label=?]", tl("week.label", count: 3) do
        assert_select "i.h-2.flex-1.rounded-full", 5
        assert_select "i.bg-on-brand, i.bg-brand", 3 if id == "student_week" || id == "student_head_week"
      end
      assert_select "##{id}", text: /#{Regexp.escape(tl('week.text', count: 3))}/
    end
  end

  test "one day is « 1 jour »; more than five days keep five full segments and say the true number" do
    travel_to(WEDNESDAY) do
      complete_on(WEDNESDAY - 1.hour)
      visit
    end
    assert_select "#student_week", text: /#{Regexp.escape(tl('week.text', count: 1))}/
    assert_equal "1 jour cette semaine", tl("week.text", count: 1)

    travel_to(WEDNESDAY) do
      complete_on(*(7..13).map { Time.zone.local(2026, 12, it, 9, 0) })
      get student_home_path
    end
    assert_select "#student_week i.bg-on-brand", 5
    assert_select "#student_week", text: /#{Regexp.escape(tl('week.text', count: 7))}/
    assert_select "#student_week[aria-label=?]", tl("week.label_beyond", count: 7)
  end

  test "the streak never names another student: nothing of the classmates enters the band" do
    other = create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yapo")
    travel_to(WEDNESDAY) do
      create_exercise_session(student: other, exercise: create_exercise(essential: @essential), status: "completed", score_percent: 80)
      visit
    end

    assert_select "#student_week", 0
    assert_no_match(/Yapo|Koffi/, response.body)
  end

  test "no « Bonjour », no bottom bar, no QR, no « Scanner », no « Entrer en classe » on the home" do
    assign_exercise("Un devoir", due_on: Date.current + 1)
    visit

    assert_no_match(/Bonjour|Scanner|Entrer en classe/, css_select("#main").text)
    assert_select "[class*='fixed bottom-0'], nav.fixed, #student_school_qr_button, #student_school_qr_dialog, #student_invite_cell", 0
  end
end
