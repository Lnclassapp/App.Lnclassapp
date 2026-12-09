require "test_helper"

module Queries
  module Analytics
    # Pilotage produit, vague 2 Lot G : exercices à corriger, indicateurs et couverture du programme, lus dans exercise_sessions
    # et le catalogue publié. Seuils éprouvés aux bornes : 19 / 20 séances, 30 % de bonnes réponses, 30 % d'abandon.
    class ContentStatsQueryTest < ActiveSupport::TestCase
      FROM = Date.new(2026, 11, 7)
      TO = Date.new(2026, 12, 6)
      INSIDE = Time.zone.local(2026, 11, 20, 10)

      setup do
        @student = create_student
      end

      # `completed` séances terminées (score, réponses, bonnes réponses), `abandoned` séances abandonnées.
      def sessions(exercise, completed: 0, abandoned: 0, score: 80, answered: 10, correct: 8, at: INSIDE)
        completed.times { add_session(exercise, "completed", score_percent: score, answered_count: answered, correct_count: correct, at:) }
        abandoned.times { add_session(exercise, "abandoned", score_percent: nil, answered_count: 0, correct_count: 0, at:) }
      end

      def add_session(exercise, status, score_percent:, answered_count:, correct_count:, at:)
        Orm::ExerciseSession.create!(student: @student, exercise:, status:, question_count: 10, answered_count:, correct_count:,
                                     progress_percent: status == "completed" ? 100 : 0, score_percent:, started_at: at,
                                     completed_at: (at if status == "completed"))
      end

      def weak(limit: 50) = ContentStatsQuery.new.weak_exercises(from: FROM, to: TO, limit:)

      def totals(from: FROM, to: TO) = ContentStatsQuery.new.totals(from:, to:)

      def coverage = ContentStatsQuery.new.coverage(from: FROM, to: TO)

      test "an exercise done 19 times is not judged, done 20 times it is" do
        few = create_exercise(title: "Dix-neuf")
        enough = create_exercise(title: "Vingt")
        sessions(few, abandoned: 19)
        sessions(enough, abandoned: 20)

        result = weak

        assert_equal [ enough.public_id ], result[:rows].pluck(:exercise_id)
        assert_equal 1, result[:total]
      end

      test "exactly 30 percent of correct answers is not weak, 29 percent is" do
        border = create_exercise(title: "Pile 30")
        under = create_exercise(title: "29 pour cent")
        sessions(border, completed: 20, answered: 10, correct: 3) # 60 / 200
        sessions(under, completed: 20, answered: 100, correct: 29) # 580 / 2000

        assert_equal [ under.public_id ], weak[:rows].pluck(:exercise_id)
        assert_in_delta 29.0, weak[:rows].sole[:correct_rate]
      end

      test "exactly 30 percent of abandonment is not weak, 35 percent is" do
        border = create_exercise(title: "Pile 30")
        over = create_exercise(title: "35 pour cent")
        sessions(border, completed: 14, abandoned: 6)
        sessions(over, completed: 13, abandoned: 7)

        assert_equal [ over.public_id ], weak[:rows].pluck(:exercise_id)
        row = weak[:rows].sole

        assert_in_delta 35.0, row[:abandonment_rate]
        assert_equal 20, row[:sessions]
      end

      test "a row carries the title, the sessions, both rates and the lost sessions" do
        exercise = create_exercise(title: "Calcul intégral")
        sessions(exercise, completed: 10, score: 20, answered: 10, correct: 2) # perdues : sous 30 %
        sessions(exercise, completed: 3, score: 90, answered: 10, correct: 9)
        sessions(exercise, abandoned: 7)

        row = weak[:rows].sole

        assert_equal({ exercise_id: exercise.public_id, title: "Calcul intégral", sessions: 20, lost_sessions: 17 },
                     row.slice(:exercise_id, :title, :sessions, :lost_sessions))
        assert_in_delta(47 * 100.0 / 130, row[:correct_rate]) # 20 + 27 bonnes sur 130 réponses
        assert_in_delta 35.0, row[:abandonment_rate]
      end

      test "an exercise without any answer has no correct rate and is weak by its abandonment" do
        exercise = create_exercise
        sessions(exercise, abandoned: 20)

        row = weak[:rows].sole

        assert_nil row[:correct_rate]
        assert_in_delta 100.0, row[:abandonment_rate]
      end

      test "rows are sorted by lost sessions, most first, and limited; total counts every row" do
        small = create_exercise(title: "Petit")
        big = create_exercise(title: "Grand")
        middle = create_exercise(title: "Moyen")
        sessions(small, abandoned: 20)
        sessions(big, abandoned: 25)
        sessions(middle, abandoned: 22)

        result = weak(limit: 2)

        assert_equal [ big.public_id, middle.public_id ], result[:rows].pluck(:exercise_id)
        assert_equal 3, result[:total]
      end

      test "a draft exercise, an open session and a session outside the period are not counted" do
        draft = create_exercise(status: "draft")
        open_one = create_exercise
        old = create_exercise
        late = create_exercise
        sessions(draft, abandoned: 20)
        sessions(open_one, abandoned: 19)
        Orm::ExerciseSession.create!(student: create_student, exercise: open_one, status: "started", question_count: 10, started_at: INSIDE)
        sessions(old, abandoned: 20, at: FROM.in_time_zone - 1.second)
        sessions(late, abandoned: 20, at: (TO + 1).in_time_zone)

        assert_equal({ rows: [], total: 0 }, weak)
      end

      test "the first and the last second of the period are inside" do
        first = create_exercise
        last = create_exercise
        sessions(first, abandoned: 20, at: FROM.in_time_zone)
        sessions(last, abandoned: 20, at: TO.in_time_zone.end_of_day)

        assert_equal [ first.public_id, last.public_id ].sort, weak[:rows].pluck(:exercise_id).sort
      end

      test "totals count the exercises done at least 20 times, pool the abandonment and count the lessons never practised" do
        done = create_exercise(title: "Fait")
        other = create_exercise(title: "Peu fait")
        sessions(done, completed: 15, abandoned: 5)
        sessions(other, completed: 10, abandoned: 10) # 20 séances aussi
        sessions(create_exercise, completed: 5, abandoned: 0) # 5 séances : hors des 20 mais dans l'abandon

        result = totals

        assert_equal 2, result[:exercises_done_enough]
        assert_in_delta(15 * 100.0 / 45, result[:abandonment_rate])
        assert_instance_of Float, result[:abandonment_rate] # le port promet un Float, pas un BigDecimal de SUM()
      end

      test "totals without any closed session answer nil, not 0 percent" do
        create_exercise

        assert_equal({ exercises_done_enough: 0, abandonment_rate: nil, lessons_without_practice: 1 }, totals)
      end

      test "a published lesson with no completed session is without practice, a draft one is not counted" do
        practised = create_exercise
        create_course(status: "draft")
        create_course
        sessions(practised, completed: 1)

        assert_equal 1, totals[:lessons_without_practice] # le cours de l'exercice a été pratiqué, le brouillon ignoré
      end

      test "an abandoned session alone does not make an exercise done" do
        exercise = create_exercise
        sessions(exercise, abandoned: 3)

        assert_equal 1, totals[:lessons_without_practice]
      end

      test "coverage counts, per level and material, published lessons with at least one exercise done" do
        level = create_level(name: "3ème", position: 5)
        maths = create_material(name: "Mathématiques", shortname: "Maths")
        french = create_material(name: "Français", shortname: "Français")
        practised = create_course(level:, material: maths)
        create_course(level:, material: maths)
        create_course(level:, material: french)
        create_course(level:, material: french, status: "draft")
        sessions(create_exercise(course: practised, lesson_wide: true), completed: 2)
        sessions(create_exercise(course: practised, lesson_wide: true), completed: 1)

        expected = [ { level: level.slug, material: french.slug, done: 0, published: 1 },
                     { level: level.slug, material: maths.slug, done: 1, published: 2 } ]

        assert_equal expected.sort_by { it[:material] },
                     coverage.map { it.slice(:level, :material, :done, :published) }.sort_by { it[:material] }
      end

      test "a material absent from a level has no coverage row" do
        level = create_level
        create_course(level:, material: create_material)
        other = create_level
        create_course(level: other, material: create_material)

        assert_equal 2, coverage.size
        assert_equal 1, coverage.count { it[:level] == level.slug }
      end

      test "the labels give the levels and the materials in program order" do
        low = create_level(name: "6ème", position: 1)
        high = create_level(name: "Tle", position: 9)
        maths = create_material(name: "Mathématiques", shortname: "Maths")
        unknown = create_material(name: "Zèbre", shortname: "Zèbre", position: nil)

        labels = ContentStatsQuery.new.labels

        assert_equal [ low.slug, high.slug ], labels[:levels].pluck(:slug).select { [ low.slug, high.slug ].include?(it) }
        assert_equal({ slug: maths.slug, name: "Maths" }, labels[:materials].find { it[:slug] == maths.slug })
        assert_equal unknown.slug, labels[:materials].last[:slug]
      end

      test "the coverage is read once for the lifetime of the query, however many times it is asked" do
        create_course
        query = ContentStatsQuery.new

        ActiveRecord::Base.uncached do
          assert_queries_count(1) { 2.times { query.coverage(from: FROM, to: TO) } }
          assert_queries_count(1) { query.totals(from: FROM, to: TO) } # la couverture est déjà lue ; reste la passe sur les séances
        end
      end

      test "each read is a bounded number of queries, never one per exercise" do
        5.times { sessions(create_exercise, abandoned: 20) }

        ActiveRecord::Base.uncached do
          assert_queries_count(1) { weak }
          assert_queries_count(1) { coverage }
          assert_queries_count(2) { totals }
        end
      end
    end
  end
end
