require "test_helper"

# Every Orm:: model maps its table as-is (ADR-0027, ADR-0036). One graph through all
# the V1 tables proves the associations; the repositories (Lot 0.5) cover the rest.
class Orm::ModelsTest < ActiveSupport::TestCase
  MODELS = Dir[Rails.root.join("app/infrastructure/orm/*.rb")].map { |file| "Orm::#{File.basename(file, '.rb').camelize}".constantize }
                                                               .select { |model| model < ApplicationRecord }

  # Tables whose rows are student production: no association may destroy them (ADR-0036).
  STUDENT_PRODUCTION = %w[exercise_sessions question_attempts exercise_badges knowledge_gaps
                          classroom_students classroom_assignments].freeze

  # Declared by has_one_attached and has_rich_text: they point to the framework, not to Orm::.
  FRAMEWORK_ASSOCIATIONS = /\A(rich_text_\w+|\w+_attachments?|\w+_blobs?)\z/

  def user(role, contact, **attributes)
    Orm::User.create!(last_name: "Koné", first_name: "Awa", contact:, gender: "female", role:, pin: "1234", **attributes)
  end

  def graph
    @graph ||= begin
      team = user("team", "0700000001", team_role: "admin")
      teacher = user("teacher", "0500000001")
      student = user("student", "0100000001")
      material = Orm::Material.create!(name: "Mathématiques", shortname: "Maths", category: "science")
      level = Orm::Level.create!(name: "Tle", position: 7, cycle: "second")
      series = Orm::Series.create!(name: "D")
      Orm::LevelSeries.create!(level:, series:)
      school = Orm::School.create!(drena: Orm::Drena.create!(name: "Abidjan 1"), name: "Lycée Classique", school_type: "mixed",
                                   school_code: "k7m4qz")
      classroom = Orm::Classroom.create!(school:, level:, series:, name: "Tle D 1", school_year: "2026-2027")
      course = Orm::Course.create!(name: "Nombres complexes", level:, series:, material:, author: team)
      essential = Orm::Essential.create!(course:, name: "Forme algébrique", position: 1, author: team)
      exercise = Orm::Exercise.create!(course:, essential:, title: "Calculer un module", position: 1, author: team)
      question = Orm::Question.create!(exercise:, position: 1, content: "Vrai ou faux ?", question_type: "true_false")
      answers = [ [ 2, "Faux", false ], [ 1, "Vrai", true ] ].map { |position, content, correct| Orm::Answer.create!(question:, position:, content:, correct:) }
      assignment = Orm::ClassroomAssignment.create!(classroom:, assignable_type: "Exercise", assignable_id: exercise.id,
                                                    assigned_by: teacher, assigned_at: Time.current)
      session = Orm::ExerciseSession.create!(student:, exercise:, question_count: 1, started_at: Time.current, classroom_assignment: assignment)

      { team:, teacher:, student:, material:, level:, series:, school:, classroom:, course:, essential:, exercise:,
        question:, answers:, assignment:, session: }
    end
  end

  test "every V1 table has its Orm model with an explicit table name" do
    assert_equal 83, MODELS.size # + analytics_daily_actives (onglet Activité), analytics_daily_presences, analytics_user_interviews (ADR-0157), analytics_teacher_facts (pilotage produit), health_samples (ADR-0155, lot L1), study_room_answer_keys, study_room_grades (lot E), study_room_subjects, study_room_copies (lot D de la salle de révision), séances, participations, messages, suspensions et signalements de révision (ADR-0153), private_study_rooms, private_study_room_memberships, private_study_room_invitations (ADR-0153), revision_campaigns, revision_campaign_destinations, revision_campaign_contacts (ADR-0152), analytics_student_facts (chantier dashboard-aarrr Lot K), analytics_events, analytics_daily_counts, analytics_weekly_actives and school_holidays (pilotage produit, Lot 0), growth_visits (chantier dashboard-aarrr), signup_attributions, student_invite_codes (ADR attribution-des-inscriptions-eleves), offline_pack_deliveries (ADR-0133 §4.4), subjects (ADR-0121), question_images (ADR-0105), teacher_school_materials (ADR-0103), essential_reads (ADR-0090), referrals, referral_shares, school_join_requests (ADR-0063), school_staffs (ADR-0065), rich_text_row (ADR-0068), teacher_school_departures (ADR-0071), classroom_session_days (ADR-0072), account_deletion_requests (ADR-0036), articles, article_images (ADR-0074), messages, message_classrooms, message_dismissals (ADR-0078), message_illustrations (ADR-0081), crm_accounts, crm_contacts, crm_interactions, crm_follow_ups, crm_generations (ADR crm-ecoles)
    MODELS.each { |model| assert model.table_name.present? && model.table_exists?, model.name }
  end

  test "every association resolves to an Orm model and states its class name" do
    MODELS.each do |model|
      model.reflect_on_all_associations.reject { |reflection| reflection.name.to_s.match?(FRAMEWORK_ASSOCIATIONS) }.each do |reflection|
        assert reflection.options[:class_name].to_s.start_with?("Orm::"), "#{model.name}##{reflection.name}"
        assert reflection.klass < ApplicationRecord, "#{model.name}##{reflection.name}"
      end
    end
  end

  test "no association destroys the production of students" do
    MODELS.flat_map(&:reflect_on_all_associations).select { |reflection| reflection.klass.table_name.in?(STUDENT_PRODUCTION) }.each do |reflection|
      assert_not_includes %i[destroy delete_all destroy_async], reflection.options[:dependent], "#{reflection.active_record.name}##{reflection.name}"
    end
  end

  test "a parent with dependent rows refuses its own deletion" do
    exercise = graph[:exercise]

    assert_not exercise.destroy
    assert exercise.errors.of_kind?(:base, :"restrict_dependent_destroy.has_many")
  end

  test "the whole pedagogical loop is navigable through the associations" do
    graph => { team:, teacher:, student:, level:, series:, school:, classroom:, course:, essential:, exercise:, question:, session: }
    Orm::TeacherProfile.create!(user: teacher, joined_via: "standard")
    Orm::TeacherSchool.create!(teacher:, school:, primary: true)
    Orm::TeacherSchoolMaterial.create!(teacher:, school:, material: graph[:material], created_at: Time.current)
    Orm::TeacherClassroom.create!(teacher:, classroom:)
    Orm::ClassroomStudent.create!(joined_via: "standard", classroom:, student:, primary: true, joined_at: Time.current)
    gap = Orm::KnowledgeGap.create!(student:, essential:, source_session: session)
    Orm::ExerciseBadge.create!(student:, exercise:, exercise_session: session, level: "bronze", awarded_at: Time.current)

    assert_equal [ series ], level.series.to_a
    assert_equal [ level ], series.levels.to_a
    assert_equal course, essential.course
    assert_equal [ "Vrai", "Faux" ], exercise.questions.first.answers.map(&:content)
    assert_equal graph[:assignment], session.classroom_assignment
    assert_equal gap.public_id, gap.to_param
    assert_equal [ teacher ], graph[:material].teacher_school_materials.map(&:teacher)
    assert_equal [ teacher ], school.teacher_schools.map(&:teacher)
    assert_equal [ student ], classroom.classroom_students.map(&:student)
    assert_equal [ teacher ], classroom.teacher_classrooms.map(&:teacher)
    assert_equal team, course.author
    assert_equal question, question.answers.first.question
  end

  test "a question attempt is immutable once recorded" do
    attempt = Orm::QuestionAttempt.create!(exercise_session: graph[:session], question: graph[:question],
                                           selected_answer_ids: [ graph[:answers].last.id ], correct: true, answered_at: Time.current)

    assert_equal [ graph[:answers].last.id ], attempt.reload.selected_answer_ids
    assert_raises(ActiveRecord::ReadOnlyRecord) { attempt.update!(correct: false) }
  end

  test "an audit event is append-only" do
    event = Orm::AuditEvent.create!(actor: graph[:team], action: "school.changed", subject_type: "School",
                                    subject_id: graph[:school].id, metadata: { "field" => "name" })

    assert_raises(ActiveRecord::ReadOnlyRecord) { event.update!(action: "login.locked") }
  end

  test "the TOTP secret is encrypted at rest" do
    credential = Orm::TotpCredential.create!(user: graph[:team], secret: "JBSWY3DPEHPK3PXP")

    assert_equal "JBSWY3DPEHPK3PXP", credential.reload.secret
    assert_not_includes Orm::TotpCredential.connection.select_value("SELECT secret FROM totp_credentials"), "JBSWY3DPEHPK3PXP"
    assert_equal credential, graph[:team].totp_credential
  end

  test "identity technical rows belong to their account" do
    team = graph[:team]
    Orm::Session.create!(user: team, token_digest: "a" * 64, created_at: Time.current, last_seen_at: Time.current)
    Orm::LoginAttempt.create!(contact: "0700000001", user: team, succeeded: true, kind: "pin")
    Orm::BackupCode.create!(user: team, code_digest: "b" * 64)
    recovery = Orm::PinRecoveryCode.create!(user: graph[:student], issued_by: graph[:teacher], code_digest: "c" * 64,
                                            expires_at: 15.minutes.from_now)
    invitation = Orm::Invitation.create!(kind: "school_staff", contact: "0700000009", school: graph[:school], position: "head",
                                         invited_by: team, token_digest: "d" * 64, expires_at: 72.hours.from_now)

    assert_equal 1, team.sessions.count
    assert_equal graph[:teacher], recovery.issued_by
    assert_equal graph[:school], invitation.school
  end

  test "an import report keeps its source files on Active Storage (ADR-0068)" do
    report = Orm::ImportReport.create!(kind: "course_tree", checksum_sha256: "e" * 64,
                                       imported_by: graph[:team])
    report.sources.attach([ { io: StringIO.new("{}"), filename: "a.json", content_type: "application/json" },
                            { io: StringIO.new("[]"), filename: "b.json", content_type: "application/json" } ])

    assert_equal %w[a.json b.json], report.reload.sources.map { it.filename.to_s }
    assert_equal({ "status" => "queued", "import_errors" => [], "files" => [] }, report.attributes.slice("status", "import_errors", "files"))
  end

  test "a course keeps its rich content, rendered in the design tokens" do
    graph[:course].update!(content: "<h2>Définition</h2><p>Un nombre <strong>complexe</strong> s'écrit <em>a + ib</em>.</p>")
    course = Orm::Course.find(graph[:course].id)

    assert_includes course.content.to_plain_text, "Un nombre complexe s'écrit a + ib."
    assert_match(/<div class="trix-content[^"]*">.*<strong>complexe<\/strong>/m, course.content.to_s)
  end
end
