require "test_helper"

module Queries
  module Classroom
    # CL-23, TR-04, AS-36: the student home reads the primary classroom only, and lists the exercises assigned to it when
    # they and their parents are published (ADR-0072 §4.1: an exercise is assigned directly, never through its sheet or
    # course). The old feed raised NameError as soon as the student had a classroom.
    class StudentHomeQueryTest < ActiveSupport::TestCase
      setup do
        @school = create_school(name: "Lycée Classique")
        @classroom = create_classroom(school: @school, level: create_level(name: "Tle"), name: "Tle D 1")
        @student = create_student(classroom: @classroom)
        @svt = create_material(name: "SVT", category: "science")
        # UDR-0013, amendement du 2026-10-01 : la classe de l'élève est du niveau du cours.
        @course = create_course(material: @svt, name: "Génétique", level: @classroom.level)
        @essential = create_essential(course: @course, name: "La méiose")
      end

      # L'erreur d'une lecture de la carte (panne de base) : une seule méthode privée de la query la lève.
      module StubHelper
        def self.stub_oldest_review(&)
          stub = ->(*, **) { raise ActiveRecord::StatementInvalid, "boom" }
          original = StudentHomeQuery.instance_method(:oldest_review)
          StudentHomeQuery.define_method(:oldest_review) { |*args, **options| stub.call(*args, **options) }
          yield
        ensure
          StudentHomeQuery.define_method(:oldest_review, original)
        end
      end

      def home(student = @student) = StudentHomeQuery.new.call(student_id: student.id)
      def titles(row = home) = row.assigned_exercises.map(&:title)

      test "the header of the primary classroom, its code in capitals and its active headcount" do
        create_student(classroom: @classroom)
        gone = create_student(classroom: @classroom)
        Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)
        secondary = create_user(role: "student")
        Orm::ClassroomStudent.create!(joined_via: "standard", classroom: @classroom, student: secondary, primary: false, joined_at: Time.current)

        row = home

        assert_equal [ "Lycée Classique", "Tle", "Tle D 1", 3 ],
                     row.to_h.values_at(:school_name, :level_name, :classroom_name, :classmates_count)
        assert_not_includes StudentHomeQuery::Row.members, :join_code_display
      end

      test "no active primary classroom: nil" do
        assert_nil home(create_student)
        assert_nil home(create_student(classroom: create_classroom(status: "archived")))

        left = create_student(classroom: @classroom)
        Orm::ClassroomStudent.where(student: left).update_all(left_at: Time.current)
        assert_nil home(left)
      end

      test "active_classroom: the open primary classroom with its link, nil once it is left" do
        found = StudentHomeQuery.new.active_classroom(student_id: @student.id)
        assert_equal [ "Tle D 1", "Lycée Classique", @classroom.link_token ], found.to_h.values_at(:name, :school_name, :link_token)

        Orm::ClassroomStudent.where(student: @student).update_all(left_at: Time.current)
        assert_nil StudentHomeQuery.new.active_classroom(student_id: @student.id)
      end

      # UDR-0013, amendement du 2026-10-01 : l'accueil ne liste que ce que l'élève peut ouvrir. Une assignation, une session
      # terminée ou une lacune hors de son niveau, antérieures à la règle, n'y apparaissent plus.
      test "an exercise, a completed session and a sheet to review of another level are left out" do
        other_course = create_course(level: create_level)
        other_essential = create_essential(course: other_course)
        other = create_exercise(essential: other_essential, title: "Autre niveau")
        own = create_exercise(essential: @essential, title: "Mon niveau")
        [ other, own ].each { create_assignment(classroom: @classroom, assignable: it) }
        create_exercise_session(student: @student, exercise: other, status: "completed", score_percent: 80)
        create_exercise_session(student: @student, exercise: own, status: "completed", score_percent: 60)
        create_gap(student: @student, essential: other_essential)
        create_gap(student: @student, essential: @essential)

        row = home
        recent = StudentHomeQuery.new.recent_sessions(student_id: @student.id)

        assert_equal [ "Mon niveau" ], titles(row)
        # create_gap ouvre aussi une session terminée, sur un exercice de sa fiche : seule celle d'un autre niveau disparaît.
        assert_includes recent.map(&:exercise_title), "Mon niveau"
        assert_not_includes recent.map(&:exercise_title), "Autre niveau"
        assert_equal [ @essential.slug ], row.pending_gaps.map(&:essential_slug)
      end

      test "an assigned exercise carries its question count and the questions already answered in its started session" do
        exercise = create_exercise(essential: @essential, title: "Trois questions", questions: 3)
        first, second = exercise.questions.first(2)
        create_assignment(classroom: @classroom, assignable: exercise, assigned_at: 1.day.ago)

        assert_equal [ 3, 0 ], home.assigned_exercises.first.to_h.values_at(:question_count, :answered_count)

        session = create_exercise_session(student: @student, exercise:)
        create_attempt(session:, question: first)
        create_attempt(session:, question: second)

        assert_equal [ 3, 2 ], home.assigned_exercises.first.to_h.values_at(:question_count, :answered_count)
      end

      test "the exercises assigned directly, the most recently assigned first; their sheet and course assign nothing else" do
        direct = create_exercise(essential: create_essential(course: create_course(level: @classroom.level)), title: "Direct")
        older = create_exercise(essential: @essential, title: "Plus ancien")
        create_exercise(essential: @essential, title: "Même fiche, non assigné")
        create_exercise(essential: create_essential(course: @course), title: "Même cours, non assigné")
        create_assignment(classroom: @classroom, assignable: older, assigned_at: 2.days.ago)
        create_assignment(classroom: @classroom, assignable: direct, assigned_at: 1.day.ago)

        row = home

        assert_equal [ "Direct", "Plus ancien" ], titles(row)
        assert_equal [ direct.public_id, older.public_id ], row.assigned_exercises.map(&:public_id)
        assert_equal [ "SVT", "science" ], row.assigned_exercises.last.to_h.values_at(:material_name, :material_category)
        assert_equal "fixation", row.assigned_exercises.last.exercise_type
      end

      # UDR-0062 §3.2, PRD « Accueil élève » : the list of « À faire » sorts by due date, the exercises without one after.
      test "the order of « À faire »: due the 8th, due the 12th, then without a due date, a started exercise in its place" do
        travel_to Time.zone.local(2026, 10, 6, 10) do
          undated = create_exercise(essential: @essential, title: "Sans échéance")
          later = create_exercise(essential: @essential, title: "Dû le 12")
          sooner = create_exercise(essential: @essential, title: "Dû le 8, commencé")
          create_assignment(classroom: @classroom, assignable: undated, assigned_at: 1.day.ago)
          create_assignment(classroom: @classroom, assignable: later, assigned_at: 1.hour.ago, due_on: Date.new(2026, 10, 12))
          create_assignment(classroom: @classroom, assignable: sooner, assigned_at: 4.days.ago, due_on: Date.new(2026, 10, 8))
          create_exercise_session(student: @student, exercise: sooner)

          exercises = home.assigned_exercises

          assert_equal [ "Dû le 8, commencé", "Dû le 12", "Sans échéance" ], exercises.map(&:title)
          assert_equal [ Date.new(2026, 10, 8), Date.new(2026, 10, 12), nil ], exercises.map(&:due_on)
        end
      end

      # UDR-0062 §3.2, charte §8: being started is not a sort key; neither is being assigned more recently, before the date.
      test "a started exercise due the 12th does not pass an exercise not started due the 8th" do
        travel_to Time.zone.local(2026, 10, 6, 10) do
          started = create_exercise(essential: @essential, title: "Dû le 12, commencé")
          sooner = create_exercise(essential: @essential, title: "Dû le 8, non commencé")
          create_assignment(classroom: @classroom, assignable: started, assigned_at: 1.hour.ago, due_on: Date.new(2026, 10, 12))
          create_assignment(classroom: @classroom, assignable: sooner, assigned_at: 4.days.ago, due_on: Date.new(2026, 10, 8))
          session = create_exercise_session(student: @student, exercise: started)

          exercises = home.assigned_exercises

          assert_equal [ "Dû le 8, non commencé", "Dû le 12, commencé" ], exercises.map(&:title)
          assert_equal [ nil, session.public_id ], exercises.map(&:started_session_public_id)
          assert_equal [ 0, 0 ], exercises.map(&:completed_count)
        end
      end

      test "on the same due date, or without one, the most recently assigned first" do
        travel_to Time.zone.local(2026, 10, 6, 10) do
          due_on = Date.new(2026, 10, 8)
          { "Dû, ancien" => [ 3.days.ago, due_on ], "Dû, récent" => [ 1.day.ago, due_on ],
            "Sans, ancien" => [ 3.days.ago, nil ], "Sans, récent" => [ 1.day.ago, nil ] }.each do |title, (assigned_at, due)|
            create_assignment(classroom: @classroom, assignable: create_exercise(essential: @essential, title:), assigned_at:, due_on: due)
          end

          assert_equal [ "Dû, récent", "Dû, ancien", "Sans, récent", "Sans, ancien" ], titles
        end
      end

      # UDR-0062 §3.2 : un exercice terminé passe en fin de liste ; la vue n'en dit plus la date (due_badge, done:).
      test "a completed exercise goes after the ones not completed, even when it was due first" do
        travel_to Time.zone.local(2026, 10, 6, 10) do
          done = create_exercise(essential: @essential, title: "Terminé, dû hier")
          undated = create_exercise(essential: @essential, title: "Sans échéance")
          create_assignment(classroom: @classroom, assignable: done, assigned_at: 3.days.ago, due_on: Date.new(2026, 10, 5))
          create_assignment(classroom: @classroom, assignable: undated, assigned_at: 4.days.ago)
          create_exercise_session(student: @student, exercise: done, status: "completed", score_percent: 70)

          exercises = home.assigned_exercises

          assert_equal [ "Sans échéance", "Terminé, dû hier" ], exercises.map(&:title)
          assert_equal [ 0, 1 ], exercises.map(&:completed_count)
        end
      end

      # UDR-0062 §3.3, ADR-0072 §4.4 : en retard pour l'élève = non terminé et échéance passée ; jamais sans échéance.
      test "the subjects with an exercise late for the student, for the phone family" do
        travel_to Time.zone.local(2026, 10, 9, 10) do
          maths, french, history = [ %w[Maths science], %w[Français literature], %w[Histoire literature] ].map do |name, category|
            create_material(name:, category:)
          end
          late, done_late, due_today = [ maths, french, history ].map do |material|
            create_exercise(essential: create_essential(course: create_course(material:, level: @classroom.level)))
          end
          [ late, done_late ].each do |exercise|
            create_assignment(classroom: @classroom, assignable: exercise, assigned_at: 5.days.ago, due_on: Date.new(2026, 10, 8))
          end
          create_assignment(classroom: @classroom, assignable: due_today, assigned_at: 1.day.ago, due_on: Date.new(2026, 10, 9))
          create_assignment(classroom: @classroom, assignable: create_exercise(essential: @essential), assigned_at: 9.days.ago)
          create_exercise_session(student: @student, exercise: done_late, status: "completed", score_percent: 90)

          assert_equal [ maths.slug ], home.late_material_slugs
        end
      end

      test "a withdrawn assignment, an archived or draft exercise, or an unpublished parent: absent" do
        create_assignment(classroom: @classroom, assignable: create_exercise(essential: @essential, title: "Brouillon", status: "draft"))
        create_assignment(classroom: @classroom, assignable: create_exercise(essential: @essential, title: "Archivé", status: "archived"))
        withdrawn = create_exercise(essential: @essential, title: "Retiré")
        create_assignment(classroom: @classroom, assignable: withdrawn, status: "archived")
        draft_sheet = create_essential(course: @course, status: "draft")
        create_assignment(classroom: @classroom, assignable: create_exercise(essential: draft_sheet, title: "Fiche brouillon"))
        archived_course = create_course(status: "archived", level: @classroom.level)
        create_assignment(classroom: @classroom,
                          assignable: create_exercise(essential: create_essential(course: archived_course), title: "Cours archivé"))

        assert_empty titles
      end

      test "the primary classroom only" do
        other = create_classroom
        Orm::ClassroomStudent.create!(joined_via: "standard", classroom: other, student: @student, primary: false, joined_at: Time.current)
        create_assignment(classroom: other, assignable: create_exercise(essential: @essential, title: "Autre classe"))

        assert_empty titles
      end

      test "the progress of the student: best score, completed sessions, badge and the session to resume" do
        exercise = create_exercise(essential: @essential)
        untouched = create_exercise(essential: @essential)
        # Assignés au même instant ; le terminé passe après celui qui ne l'est pas (UDR-0062 §3.2).
        at = 1.hour.ago
        [ exercise, untouched ].each { create_assignment(classroom: @classroom, assignable: it, assigned_at: at) }
        create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 40)
        best = create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 80)
        create_exercise_session(student: @student, exercise:, status: "abandoned")
        started = create_exercise_session(student: @student, exercise:)
        create_badge(student: @student, exercise:, level: "gold", session: best)
        create_exercise_session(exercise:, status: "completed", score_percent: 100)

        fresh, progress = home.assigned_exercises

        assert_equal [ 80, 2, "gold", started.public_id ],
                     progress.to_h.values_at(:best_score_percent, :completed_count, :badge_level, :started_session_public_id)
        assert_equal untouched.public_id, fresh.public_id
        assert_equal [ nil, 0, nil, nil ],
                     fresh.to_h.values_at(:best_score_percent, :completed_count, :badge_level, :started_session_public_id)
      end

      # Lues seules par le cadre différé de l'activité, avec leur matière (pastille illustrée, UDR-0084 §3.8).
      # Activation-eleve, CA-11 : l'historique est ce que l'élève a touché, les copies en cours comprises (dernière activité :
      # la fin d'une copie terminée, le début d'une copie en cours) ; une copie abandonnée n'y est pas.
      test "the 10 last sessions touched, completed or in progress, by last activity, with their score and their subject" do
        exercise = create_exercise(essential: @essential, title: "Méiose")
        11.times do |index|
          create_exercise_session(student: @student, exercise:, status: "completed", score_percent: index * 5,
                                  completed_at: (20 - index).hours.ago)
        end
        in_progress = create_exercise_session(student: @student, exercise:, started_at: 30.minutes.ago, answered_count: 1)
        create_exercise_session(student: @student, exercise:, status: "abandoned", started_at: 1.minute.ago)
        create_exercise_session(exercise:, status: "completed")

        sessions = StudentHomeQuery.new.recent_sessions(student_id: @student.id)

        assert_equal 10, sessions.size
        assert_equal [ nil, *(2..10).map { it * 5 }.reverse ], sessions.map(&:score_percent)
        assert_equal [ in_progress.public_id, "started", 1, 2, nil ],
                     sessions.first.to_h.values_at(:public_id, :status, :answered_count, :question_count, :medal)
        assert_equal in_progress.started_at.to_i, sessions.first.last_at.to_i
        assert_equal [ "completed", 2, 2 ], sessions.second.to_h.values_at(:status, :answered_count, :question_count)
        assert_equal [ [ "Méiose", "SVT", "svt" ] ],
                     sessions.map { it.to_h.values_at(:exercise_title, :material_name, :material_slug) }.uniq
        assert_equal Orm::ExerciseSession.find_by(score_percent: 50, student: @student).public_id, sessions.second.public_id
        assert_empty StudentHomeQuery.new.recent_sessions(student_id: create_student.id)
      end

      test "a copy in progress of an exercise no longer published is not offered again; a completed one stays" do
        draft = create_exercise(essential: @essential, title: "Retiré")
        create_exercise_session(student: @student, exercise: draft)
        done = create_exercise_session(student: @student, exercise: draft, status: "completed", score_percent: 60, completed_at: 1.hour.ago)
        draft.update_columns(status: "draft")

        assert_equal [ done.public_id ], StudentHomeQuery.new.recent_sessions(student_id: @student.id).map(&:public_id)
      end

      test "a copy in progress of an archived exercise or of an unpublished lesson is not offered again" do
        archived = create_exercise(essential: @essential, title: "Archivé")
        create_exercise_session(student: @student, exercise: archived)
        archived.update_columns(archived_at: Time.current)
        hidden = create_course(material: @svt, level: @classroom.level)
        create_exercise_session(student: @student, exercise: create_exercise(course: hidden, title: "Leçon retirée"))
        hidden.update_columns(status: "draft")

        assert_empty StudentHomeQuery.new.recent_sessions(student_id: @student.id)
      end

      # Chantier accueil-eleve, PRD §7 : la page ne lit plus l'activité, que le cadre différé demande à part.
      test "the home no longer reads the recent sessions" do
        create_exercise_session(student: @student, exercise: create_exercise(essential: @essential), status: "completed",
                                score_percent: 80)
        queries = []
        counter = ->(*, payload) { queries << payload[:sql] unless payload[:name] == "SCHEMA" }

        ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { home }

        assert_not_includes StudentHomeQuery::Row.members, :recent_sessions
        # La série de la semaine lit des dates de fin ; seule l'activité récente trie sur la dernière activité (COALESCE).
        assert_empty queries.grep(/COALESCE\(exercise_sessions\.completed_at/)
      end

      test "the pending gaps of the student, with their published sheet" do
        create_gap(student: @student, essential: @essential)
        create_gap(student: @student, essential: create_essential(course: @course), status: "remediated")
        create_gap(student: @student, essential: create_essential(course: @course, status: "archived"))
        create_gap(essential: @essential)

        assert_equal [ [ "La méiose", @essential.slug, @course.slug ] ],
                     home.pending_gaps.map { it.to_h.values_at(:essential_name, :essential_slug, :course_slug) }
      end

      # UDR-0076 §3.1: the subjects with a published course of the student's level, once each, in the charter order
      # (Mathématiques, Physique-Chimie, SVT, Français, Histoire-Géographie, EDHC, Philosophie), then the others by name.
      test "the subjects of the student's level, published courses only, once each, in the charter order" do
        level = @classroom.level
        create_course(material: @svt, level:)
        create_course(material: create_material(name: "Anglais", category: "literature"), level:)
        create_course(material: create_material(name: "Mathématiques"), level:)
        create_course(material: create_material(name: "Physique-Chimie"), level:, status: "draft")
        create_course(material: create_material(name: "Français", category: "literature"), level: create_level)

        assert_equal [ %w[mathematiques Mathématiques], %w[svt SVT], %w[anglais Anglais] ],
                     home.subjects.map { [ it.slug, it.name ] }
      end

      # CA-17, ADR-0090 §4.2 : le rang vient de materials.position, plus d'une liste de slugs ; sans rang, après, par nom.
      test "CA-17: the subjects follow materials.position, then the materials without a rank by name" do
        level = @classroom.level
        @svt.update!(position: 2)
        create_course(material: @svt, level:)
        create_course(material: create_material(name: "Zoologie", position: 1), level:)
        create_course(material: create_material(name: "Mathématiques", position: 3), level:)
        create_course(material: create_material(name: "Anglais", position: nil), level:)
        create_course(material: create_material(name: "Allemand", position: nil), level:)

        assert_equal %w[zoologie svt mathematiques allemand anglais], home.subjects.map(&:slug)
      end

      test "CA-17: two subjects of equal rank are ordered by name" do
        level = @classroom.level
        @svt.update!(position: 4)
        create_course(material: @svt, level:)
        create_course(material: create_material(name: "Botanique", position: 4), level:)

        assert_equal %w[botanique svt], home.subjects.map(&:slug)
      end

      test "a student of another series sees no subject of a course reserved to a series" do
        series = create_series(name: "D")
        create_course(material: create_material(name: "Mathématiques"), level: @classroom.level, series:)

        assert_equal %w[svt], home.subjects.map(&:slug)
      end

      test "un exercice de notion et un de toute la leçon assignés au même instant, à la même échéance : l'ordre se tranche sans erreur" do
        freeze_time do
          due = Date.current + 2
          create_assignment(classroom: @classroom, assignable: create_exercise(essential: @essential, title: "De notion"),
                            assigned_at: Time.current, due_on: due)
          create_assignment(classroom: @classroom, assignable: create_lesson_wide_exercise(course: @course, title: "De la leçon"),
                            assigned_at: Time.current, due_on: due)

          assert_equal [ "De notion", "De la leçon" ], titles
        end
      end

      test "an empty home" do
        row = home

        assert_equal [ [], [], [] ], row.to_h.values_at(:assigned_exercises, :pending_gaps, :late_material_slugs)
        assert_equal %w[svt], row.subjects.map(&:slug)
      end

      # CA-D2 à CA-D6 (UDR accueil élève §3.3): the state of the next-step card, the first true rule of the table wins.
      def step(student = @student, today: Time.zone.today) = StudentHomeQuery.new.call(student_id: student.id, today:).next_step

      def assign_exercise(title, due_on: nil, assigned_at: 3.days.ago, **)
        exercise = create_exercise(essential: @essential, title:)
        create_assignment(classroom: @classroom, assignable: exercise, assigned_at:, due_on:, **)
        exercise
      end

      test "CA-D2: two late exercises and one due Saturday: the oldest late one, 1 other late, the late state" do
        assign_exercise("Retard récent", due_on: Date.yesterday)
        assign_exercise("Retard ancien", due_on: Date.current - 2, assigned_at: 5.days.ago)
        assign_exercise("Pour samedi", due_on: Date.current + 3)

        step.then do |next_step|
          assert_equal :late, next_step.state
          assert_equal "Retard ancien", next_step.exercise.title
          assert_equal 1, next_step.other_late_count
          assert_equal [ 0, 3 ], next_step.to_h.values_at(:done_count, :total_count)
        end
      end

      test "CA-D3: no late exercise: the nearest due date, and the session to resume when there is one" do
        assign_exercise("Dans quatre jours", due_on: Date.current + 4)
        near = assign_exercise("Demain", due_on: Date.current + 1)
        assign_exercise("Sans échéance")

        assert_equal [ :due, "Demain", nil, 0 ], step.then { |s| [ s.state, s.exercise.title, s.review, s.other_late_count ] }

        session = create_exercise_session(student: @student, exercise: near)
        assert_equal session.public_id, step.exercise.started_session_public_id
      end

      test "CA-D3: a late exercise already done is neither late nor the next step" do
        done = assign_exercise("Fait en retard", due_on: Date.yesterday)
        create_exercise_session(student: @student, exercise: done, status: "completed", score_percent: 80)
        assign_exercise("À rendre", due_on: Date.current + 2)

        assert_equal [ :due, "À rendre", 1, 2 ], step.then { |s| [ s.state, s.exercise.title, s.done_count, s.total_count ] }
      end

      test "the teacher who gave the exercise signs it, anonymised teachers sign nothing" do
        teacher = create_teacher(last_name: "Kouassi", gender: "male")
        assign_exercise("Signé", due_on: Date.current + 1, by: teacher)

        assert_equal [ "male", "Kouassi" ], step.assigner.to_h.values_at(:gender, :last_name)

        Orm::User.where(id: teacher.id).update_all(anonymized_at: Time.current)
        assert_nil step.assigner
      end

      test "CA-D4: everything assigned is done and sheets wait: the oldest sheet to review, its mark, its subject" do
        done = assign_exercise("Fait", due_on: Date.current + 1)
        create_exercise_session(student: @student, exercise: done, status: "completed", score_percent: 100)
        recent = create_essential(course: @course, name: "Récente")
        older = create_essential(course: @course, name: "Ancienne")
        create_gap(student: @student, essential: recent, created_at: 1.day.ago,
                   source_session: create_exercise_session(student: @student, exercise: create_exercise(essential: recent), status: "completed", score_percent: 40))
        create_gap(student: @student, essential: older, created_at: 3.days.ago,
                   source_session: create_exercise_session(student: @student, exercise: create_exercise(essential: older), status: "completed", score_percent: 40))

        step.then do |next_step|
          assert_equal :review, next_step.state
          assert_equal [ "Ancienne", older.slug, @course.slug, "SVT", 40 ],
                       next_step.review.to_h.values_at(:essential_name, :essential_slug, :course_slug, :material_name, :score_percent)
        end
        assert_equal [ "Récente", "Ancienne" ], StudentHomeQuery.new.call(student_id: @student.id).pending_gaps.map(&:essential_name)
      end

      test "CA-D4: the sheet to review of another student never shows: all done stays « all_done »" do
        create_exercise_session(student: @student, exercise: assign_exercise("Fait", due_on: Date.current + 1), status: "completed", score_percent: 80)
        create_gap(student: create_student(classroom: @classroom), essential: @essential)

        assert_equal [ :all_done, nil ], step.then { |s| [ s.state, s.review ] }
      end

      test "a pending sheet never comes before the work of the teacher" do
        assign_exercise("Pas fait", due_on: Date.current + 1)
        create_gap(student: @student, essential: @essential)

        assert_equal :due, step.state
      end

      test "CA-D5: all assigned done, nothing to review: « all_done » with the count" do
        2.times do |index|
          create_exercise_session(student: @student, exercise: assign_exercise("Fait #{index}", due_on: Date.current + 1),
                                  status: "completed", score_percent: 80)
        end

        assert_equal [ :all_done, 2, 2 ], step.then { |s| [ s.state, s.done_count, s.total_count ] }
      end

      test "CA-D6: nothing assigned: « unassigned »; a withdrawn assignment is not an assignment" do
        assert_equal [ :unassigned, nil, 0 ], step.then { |s| [ s.state, s.exercise, s.total_count ] }

        assign_exercise("Retiré", due_on: Date.current + 1, status: "archived")
        assert_equal :unassigned, step.state
      end

      # Lot J (UDR accueil élève §3.2) : le choix de la carte. Une copie en cours l'emporte entre deux exercices à égalité.
      test "J: two exercises due the same day: the one already started comes first, and its session is the card's" do
        assign_exercise("Pas commencé", due_on: Date.current + 2, assigned_at: 1.day.ago)
        started = assign_exercise("Commencé", due_on: Date.current + 2, assigned_at: 4.days.ago)
        copy = create_exercise_session(student: @student, exercise: started)

        step.then do |next_step|
          assert_equal [ :due, "Commencé", copy.public_id ], [ next_step.state, next_step.exercise.title, next_step.session_public_id ]
        end
      end

      test "J: two late exercises the same day: the one started comes first; a started exercise due later does not pass the earlier one" do
        assign_exercise("Retard pas commencé", due_on: Date.current - 3, assigned_at: 5.days.ago)
        started = assign_exercise("Retard commencé", due_on: Date.current - 3, assigned_at: 6.days.ago)
        create_exercise_session(student: @student, exercise: started)
        later = assign_exercise("Retard moins ancien", due_on: Date.current - 1, assigned_at: 5.days.ago)
        create_exercise_session(student: @student, exercise: later)

        step.then { |next_step| assert_equal [ :late, "Retard commencé", 2 ], [ next_step.state, next_step.exercise.title, next_step.other_late_count ] }
      end

      test "J: the session of the card is nil when the exercise is not started" do
        assign_exercise("Neuf", due_on: Date.current + 2)

        assert_nil step.session_public_id
      end

      test "J: nothing assigned: the exercise advised for the level, with its subject, its size and nothing started" do
        advised = create_exercise(essential: @essential, title: "Conseillé", questions: 4)

        step.then do |next_step|
          assert_equal :unassigned, next_step.state
          assert_nil next_step.exercise
          assert_equal [ advised.public_id, "Conseillé", "SVT", @svt.slug, 4, nil, 0 ],
                       next_step.recommended.to_h.values_at(:public_id, :title, :material_name, :material_slug, :question_count,
                                                            :started_session_public_id, :answered_count)
          assert_nil next_step.session_public_id
        end
      end

      test "J: the advised exercise is resumed when a copy of it is in progress: the card says which question" do
        advised = create_exercise(essential: @essential, title: "Conseillé", questions: 3)
        copy = create_exercise_session(student: @student, exercise: advised, answered_count: 1)

        step.then do |next_step|
          assert_equal [ copy.public_id, 1 ], next_step.recommended.to_h.values_at(:started_session_public_id, :answered_count)
          assert_equal copy.public_id, next_step.session_public_id
        end
      end

      test "J: everything assigned is done: all done, and the exercise advised is the next one of the level" do
        done = assign_exercise("Fait", due_on: Date.current + 1)
        create_exercise_session(student: @student, exercise: done, status: "completed", score_percent: 80)
        advised = create_exercise(essential: @essential, title: "Pour continuer")

        step.then do |next_step|
          assert_equal [ :all_done, 1, 1, "Pour continuer" ], [ next_step.state, next_step.done_count, next_step.total_count, next_step.recommended.title ]
          assert_equal advised.public_id, next_step.recommended.public_id
        end
      end

      test "J: no exercise left to advise at the level: no advised exercise, the card offers the catalogue" do
        assert_nil step.recommended
        done = assign_exercise("Seul", due_on: Date.current + 1)
        create_exercise_session(student: @student, exercise: done, status: "completed", score_percent: 80)
        assert_nil step.recommended
      end

      test "J: an advised exercise is not computed while an assigned one waits, nor when a sheet is to review" do
        assign_exercise("À faire", due_on: Date.current + 1)
        create_exercise(essential: @essential, title: "Conseillé")
        assert_nil step.recommended

        Orm::ClassroomAssignment.delete_all
        create_gap(student: @student, essential: @essential)
        assert_equal [ :review, nil ], step.then { [ it.state, it.recommended ] }
      end

      test "J: the card read fails: the error is reported, the card is « failed », the rest of the home is still read" do
        create_exercise_session(student: @student, exercise: assign_exercise("Fait", due_on: Date.current + 1), status: "completed", score_percent: 80)
        reported = []
        subscriber = Class.new { define_method(:report) { |error, **context| reported << [ error.class, context[:context] ] } }.new
        Rails.error.subscribe(subscriber)

        row = StubHelper.stub_oldest_review { home }

        assert_equal [ :failed, nil, nil ], [ row.next_step.state, row.next_step.exercise, row.next_step.session_public_id ]
        assert_equal [ "Tle D 1", 1 ], [ row.classroom_name, row.assigned_exercises.size ]
        assert_equal [ [ ActiveRecord::StatementInvalid, { screen: "student_home", part: "next_step" } ] ], reported
      ensure
        Rails.error.unsubscribe(subscriber) if subscriber
      end

      test "J: « Ton premier exercice » lasts until an exercise is passed at 10/20; a failed copy does not count" do
        exercise = create_exercise(essential: @essential)
        assert_not home.activated

        create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 40)
        assert_not home.activated

        create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 50)
        assert home.activated
      end

      # Lot J (UDR §3.3) : la série de la semaine, lue dans les copies terminées ; aucun événement.
      test "J: the streak counts the days of the current week with a copy completed, the Sunday before out, the Monday in" do
        exercise = create_exercise(essential: @essential)
        today = Date.new(2026, 12, 9)
        [ "2026-12-06 23:59", "2026-12-07 00:00", "2026-12-07 18:00", "2026-12-09 08:00" ].each do |time|
          create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 80).update_columns(completed_at: Time.zone.parse(time))
        end

        streak = StudentHomeQuery.new.call(student_id: @student.id, today:).streak

        assert_equal [ 2, true ], [ streak.days, streak.visible? ]
      end

      test "J: a started copy does not count, nor does a copy of another student; a week without copy shows nothing" do
        exercise = create_exercise(essential: @essential)
        create_exercise_session(student: @student, exercise:)
        create_exercise_session(student: create_student(classroom: @classroom), exercise:, status: "completed", score_percent: 80)

        assert_not_predicate home.streak, :visible?
      end

      test "the school sigle, or nothing when the school has none" do
        @school.update!(sigle: "CM1T")
        assert_equal "CM1T", home.school_sigle

        @school.update!(sigle: nil)
        assert_nil home.school_sigle
      end

      # IL-14, IL-17 (UDR-0081 §3.5): a student without an active classroom chooses one, the DRENA and the school of their
      # last primary classroom already chosen; a removal of less than 7 days ago says why they have no classroom.
      def last(student, now: Time.current) = StudentHomeQuery.new.last_classroom(student_id: student.id, now:)

      def remove(student, classroom, at:)
        Orm::ClassroomStudent.where(student:, classroom:).update_all(left_at: at, removed_at: at, removed_by_id: create_teacher.id)
      end

      test "IL-17: the DRENA and the school of the archived primary classroom, without a removal" do
        drena = create_drena
        archived = create_classroom(school: create_school(drena:), status: "archived")
        student = create_student(classroom: archived)

        row = last(student)

        assert_equal [ drena.public_id, archived.school.public_id, nil ],
                     row.to_h.values_at(:drena_public_id, :school_public_id, :recent_removal_at)
      end

      test "IL-14: the classroom the student was removed from, and the time of a removal under 7 days old" do
        freeze_time do
          remove(@student, @classroom, at: 2.days.ago)

          row = last(@student)

          assert_equal [ @school.drena.public_id, @school.public_id, 2.days.ago ],
                       row.to_h.values_at(:drena_public_id, :school_public_id, :recent_removal_at)
          assert_equal 2.days.ago, last(@student, now: 7.days.from_now - 2.days).recent_removal_at
          assert_nil last(@student, now: 7.days.from_now - 2.days + 1.second).recent_removal_at
        end
      end

      test "the last primary classroom: an open one (archived) first, then the most recently left; secondary ones ignored" do
        earlier = create_classroom(school: create_school)
        later = create_classroom(school: create_school)
        student = create_student(classroom: earlier, joined_at: 2.years.ago)
        Orm::ClassroomStudent.where(student:, classroom: earlier).update_all(left_at: 1.year.ago)
        Orm::ClassroomStudent.create!(classroom: later, student:, primary: true, joined_at: 1.year.ago, joined_via: "standard")
        remove(student, later, at: 1.day.ago)
        Orm::ClassroomStudent.create!(classroom: create_classroom, student:, primary: false, joined_at: 1.hour.ago,
                                      joined_via: "standard")

        assert_equal later.school.public_id, last(student).school_public_id

        archived = create_classroom(status: "archived")
        Orm::ClassroomStudent.create!(classroom: archived, student:, primary: true, joined_at: 1.hour.ago, joined_via: "standard")

        row = last(student)

        assert_equal [ archived.school.public_id, nil ], row.to_h.values_at(:school_public_id, :recent_removal_at)
      end

      test "a removal followed by a departure elsewhere is not recent news; a student who never had a classroom: nothing" do
        remove(@student, @classroom, at: 3.days.ago)
        other = create_classroom(status: "archived")
        Orm::ClassroomStudent.create!(classroom: other, student: @student, primary: true, joined_at: 2.days.ago, joined_via: "link")

        assert_nil last(@student).recent_removal_at
        assert_equal [ nil, nil, nil ], last(create_student).to_h.values
      end

      test "un exercice de toute la leçon assigné paraît dans les exercices à faire, et sa séance dans l'activité récente" do
        wide = create_lesson_wide_exercise(course: @course, title: "Bilan de la leçon")
        create_assignment(classroom: @classroom, assignable: wide)
        create_exercise_session(student: @student, exercise: wide, status: "completed", score_percent: 80)

        assert_includes home.assigned_exercises.map(&:title), "Bilan de la leçon"
        assert_includes StudentHomeQuery.new.recent_sessions(student_id: @student.id).map(&:exercise_title), "Bilan de la leçon"
      end
    end
  end
end
