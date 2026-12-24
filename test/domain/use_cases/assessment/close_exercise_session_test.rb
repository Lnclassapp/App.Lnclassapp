require "test_helper"

module UseCases
  module Assessment
    # AS-11 (ADR-0033, ADR-0043, ADR-0054) : la clôture recalcule le score depuis les tentatives, monte le badge vers un
    # palier strictement supérieur seulement, et ouvre, compte ou résout la lacune de la fiche.
    class CloseExerciseSessionTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 9, 25, 12)
      Clock = Data.define(:now)
      STUDENT = Entities::Identity::Actor.new(user_id: 7, role: :student)
      Attempt = Entities::Assessment::QuestionAttempt

      class FakeSessions
        include Ports::Assessment::ExerciseSessionRepositoryPort

        attr_reader :completed

        def initialize(attempts)
          @attempts = attempts
          @completed = []
        end

        def attempts(session_id:) = @attempts.select { it.session_id == session_id }

        def complete(id:, score_percent:, at:)
          @completed << [ id, score_percent, at ]
          true
        end
      end

      class FakeBadges
        include Ports::Assessment::BadgeRepositoryPort

        attr_reader :upserts

        def initialize(badge)
          @badge = badge
          @upserts = []
        end

        def find(student_id:, exercise_id:) = (@badge if @badge && [ @badge.student_id, @badge.exercise_id ] == [ student_id, exercise_id ])

        def upsert(badge:)
          @upserts << badge
          badge
        end
      end

      class FakeGaps
        include Ports::Assessment::KnowledgeGapRepositoryPort

        attr_reader :calls

        def initialize(gap)
          @gap = gap
          @calls = []
        end

        def pending_for(student_id:, essential_id:)
          @gap if @gap && [ @gap.student_id, @gap.essential_id ] == [ student_id, essential_id ]
        end

        def open(**args) = @calls << [ :open, args ]
        def increment(**args) = @calls << [ :increment, args ]
        def resolve(**args) = @calls << [ :resolve, args ]
      end

      def session(question_count: 100, kind: "standard", status: "started")
        Entities::Assessment::ExerciseSession.new(
          id: 5, public_id: "SeSsIoN0000005", student_id: 7, exercise_id: 40, status:, question_count:, answered_count: question_count,
          correct_count: 0, progress_percent: 100, score_percent: nil, kind:, knowledge_gap_id: (70 if kind == "remediation"),
          classroom_assignment_id: nil, started_at: NOW - 600, completed_at: nil
        )
      end

      # correct bonnes réponses sur total, plus une tentative d'une autre session qui ne doit pas compter.
      def attempts(correct, total)
        Array.new(total) { |index| Attempt.new(session_id: 5, question_id: index, selected_answer_ids: [ 1 ], correct: index < correct, answered_at: NOW) } +
          [ Attempt.new(session_id: 6, question_id: 1, selected_answer_ids: [ 1 ], correct: true, answered_at: NOW) ]
      end

      def badge(level) = Entities::Assessment::Badge.new(student_id: 7, exercise_id: 40, session_id: 1, level:, awarded_at: NOW - 86_400)
      def gap = Entities::Assessment::KnowledgeGap.new(id: 70, student_id: 7, essential_id: 9, status: "pending", failed_sessions_count: 1)

      class FakeExercises
        include Ports::Assessment::ExerciseRepositoryPort

        def initialize(questions) = @questions = questions

        def find(id:) = (Entities::Assessment::Exercise.new(id:, questions: @questions) if id == 40)
      end

      # ADR-0115 : une question de type donné, de points donnés ; ids 0, 1, 2… comme les tentatives de #attempts.
      def question(id, type: "single_choice", points: 1)
        Entities::Assessment::Question.new(id:, position: id + 1, content: "?", explanation: "Parce que.", question_type: type, answers: [],
                                           points: BigDecimal(points.to_s))
      end

      def close(correct:, total: 100, actor: STUDENT, current_badge: nil, pending_gap: nil, kind: "standard", status: "started", essential_id: 9,
                questions: Array.new(total) { question(it) }, attempts: attempts(correct, total))
        @sessions = FakeSessions.new(attempts)
        @badges = FakeBadges.new(current_badge)
        @gaps = FakeGaps.new(pending_gap)
        @transaction = FakeTransaction.new
        @push_pass = FakePushPass.new
        CloseExerciseSession.new(sessions: @sessions, exercises: FakeExercises.new(questions), badges: @badges, gaps: @gaps,
                                 policy: Policies::Assessment::SubmitAttemptPolicy.new, transaction: @transaction, clock: Clock.new(NOW),
                                 push_pass: @push_pass)
                            .call(actor:, session: session(question_count: total, kind:, status:), essential_id:)
      end

      # CA-14 : 1 + 2 + 3 points, justes aux questions de 1 et 3 points : 66 %.
      test "le score est en points : 4 points sur 6 donnent 66 %" do
        questions = [ question(0, points: 1), question(1, points: 2), question(2, points: 3) ]
        given = [ Attempt.new(session_id: 5, question_id: 0, selected_answer_ids: [ 1 ], correct: true, answered_at: NOW),
                  Attempt.new(session_id: 5, question_id: 1, selected_answer_ids: [ 1 ], correct: false, answered_at: NOW),
                  Attempt.new(session_id: 5, question_id: 2, selected_answer_ids: [ 1 ], correct: true, answered_at: NOW) ]

        row = close(correct: 0, total: 3, questions:, attempts: given).value

        assert_equal [ 66, :bronze ], [ row.score_percent, row.badge_level ]
        assert_equal [ [ 5, 66, NOW ] ], @sessions.completed
      end

      # CA-15, menace W5 : la réponse rédigée et le cahier ne comptent ni en juste ni en faux.
      test "une réponse rédigée et un cahier ne changent pas la note : 8 points sur 11 donnent 72 %" do
        questions = [ question(0, points: 3), question(1, points: 5), question(2, points: 3), question(3, type: "written", points: 4),
                      question(4, type: "notebook", points: 2) ]
        given = [ [ 0, true ], [ 1, true ], [ 2, false ], [ 3, false ], [ 4, false ] ].map do |id, correct|
          Attempt.new(session_id: 5, question_id: id, selected_answer_ids: [], correct:, answered_at: NOW, response_text: ("Non, car…" if id == 3))
        end

        assert_equal 72, close(correct: 0, total: 5, questions:, attempts: given).value.score_percent
        assert_equal 72, close(correct: 0, total: 5, questions:, attempts: given.first(3)).value.score_percent
        right = given.map { it.question_id == 3 ? it.with(correct: true) : it }
        assert_equal 72, close(correct: 0, total: 5, questions:, attempts: right).value.score_percent
      end

      # Menace I11 : la note ne dépend ni du compte des tentatives ni d'une tentative étrangère à l'exercice.
      test "une question sans tentative est fausse, une tentative d'une question étrangère est ignorée" do
        questions = [ question(0), question(1) ]
        given = [ Attempt.new(session_id: 5, question_id: 0, selected_answer_ids: [ 1 ], correct: true, answered_at: NOW),
                  Attempt.new(session_id: 5, question_id: 99, selected_answer_ids: [ 1 ], correct: true, answered_at: NOW) ]

        assert_equal 50, close(correct: 0, total: 2, questions:, attempts: given).value.score_percent
      end

      test "un exercice sans question corrigée automatiquement donne 0, jamais une division par zéro" do
        questions = [ question(0, type: "written") ]

        assert_equal 0, close(correct: 0, total: 1, questions:, attempts: []).value.score_percent
      end

      # ADR-0106 : le palier se lit sur la note affichée (10, 14 et 16/20), le Diamant reste le sans-faute.
      test "bornes du barème : 47 Bronze (réponse donnée), 48 Bronze, 67 Bronze, 68 Argent, 77 Argent, 78 Or, 99 Or, 100 Diamant" do
        { 47 => :bronze, 48 => :bronze, 67 => :bronze, 68 => :silver, 77 => :silver, 78 => :gold, 99 => :gold, 100 => :diamond }
          .each do |score, level|
            row = close(correct: score).value

            assert_equal [ score, level ], [ row.score_percent, row.badge_level ], "score #{score}"
            assert_equal [ [ 5, score, NOW ] ], @sessions.completed
          end
      end

      test "le score vient des tentatives de la session, en division entière : 9 sur 10 donne 90 et Or, jamais Diamant" do
        row = close(correct: 9, total: 10).value

        assert_equal [ 90, :gold, true ], [ row.score_percent, row.badge_level, row.earned_now ]
        assert_equal 1, @transaction.calls
      end

      test "premier badge : créé, avec la session qui l'obtient" do
        row = close(correct: 80).value

        assert row.earned_now
        awarded = @badges.upserts.sole
        assert_equal [ 7, 40, 5, :gold, NOW ], [ awarded.student_id, awarded.exercise_id, awarded.session_id, awarded.level, awarded.awarded_at ]
      end

      # ADR-0147, amendement du 2026-11-27 (II) : la médaille part tout de suite, sans délai de 2 h.
      test "une médaille qui monte demande un passage de notifications ; un palier égal ou un refus, aucun" do
        close(correct: 80)
        assert_equal 1, @push_pass.requests

        close(correct: 85, current_badge: badge(:gold))
        assert_equal 0, @push_pass.requests
        close(correct: 100, actor: Entities::Identity::Actor.new(user_id: 99, role: :student))
        assert_equal 0, @push_pass.requests
      end

      test "un badge n'est remplacé que par un palier strictement supérieur" do
        assert close(correct: 100, current_badge: badge(:gold)).value.earned_now
        assert_equal [ :diamond ], @badges.upserts.map(&:level)

        assert_not close(correct: 85, current_badge: badge(:gold)).value.earned_now
        assert_not close(correct: 70, current_badge: badge(:gold)).value.earned_now
        assert_empty @badges.upserts
      end

      test "sous le seuil avec réponses, Bronze est écrit" do
        row = close(correct: 40).value

        assert_equal [ :bronze, true ], [ row.badge_level, row.earned_now ]
      end

      # ADR médailles lues à la clôture : Bronze dès une réponse donnée, même sous 48 % ; une copie vide ne donne rien.
      test "20 % avec au moins une réponse donnée : Bronze enregistré, badge monté" do
        row = close(correct: 20).value

        assert_equal [ 20, :bronze, true ], [ row.score_percent, row.badge_level, row.earned_now ]
        assert_equal [ :bronze ], @badges.upserts.map(&:level)
      end

      test "0 % avec des réponses fausses : Bronze ; copie sans aucune réponse : rien" do
        assert_equal :bronze, close(correct: 0, total: 3).value.badge_level

        blank = Array.new(3) { |index| Attempt.new(session_id: 5, question_id: index, selected_answer_ids: [], correct: false, answered_at: NOW, unanswered: true) }
        row = close(correct: 0, total: 3, attempts: blank).value

        assert_equal [ nil, false ], [ row.badge_level, row.earned_now ]
        assert_empty @badges.upserts
      end

      def partial(answered:, total:)
        Array.new(total) do |index|
          given = index < answered
          Attempt.new(session_id: 5, question_id: index, selected_answer_ids: given ? [ 1 ] : [], correct: false, answered_at: NOW, unanswered: !given)
        end
      end

      # UDR-0205 : la copie presque vide reste faite (la lacune s'ouvre), sans médaille.
      test "copie presque vide : moins de la moitié répondue, aucune médaille, mais la lacune s'ouvre" do
        row = close(correct: 0, total: 3, attempts: partial(answered: 1, total: 3)).value

        assert_equal [ 0, nil, false ], [ row.score_percent, row.badge_level, row.earned_now ]
        assert_empty @badges.upserts
        assert_equal [ :open ], @gaps.calls.map(&:first)
      end

      test "la moitié des questions répondues, même faux : Bronze" do
        row = close(correct: 0, total: 4, attempts: partial(answered: 2, total: 4)).value

        assert_equal [ 0, :bronze, true ], [ row.score_percent, row.badge_level, row.earned_now ]
        assert_equal [ :bronze ], @badges.upserts.map(&:level)
      end

      # Une session sans aucune tentative n'a rien répondu : aucune médaille (une règle « toutes répondues » sur une liste vide en donnerait une).
      test "session sans aucune tentative : aucune médaille" do
        row = close(correct: 0, total: 3, attempts: []).value

        assert_equal [ 0, nil, false ], [ row.score_percent, row.badge_level, row.earned_now ]
        assert_empty @badges.upserts
      end

      # Option prudente (journal, À trancher) : le cahier n'a aucun champ, sa tentative est unanswered ; il compte comme traité.
      test "exercice du cahier seul : la copie compte comme traitée, Bronze" do
        questions = [ question(0, type: "notebook") ]
        given = [ Attempt.new(session_id: 5, question_id: 0, selected_answer_ids: [], correct: false, answered_at: NOW, unanswered: true) ]

        row = close(correct: 0, total: 1, questions:, attempts: given).value

        assert_equal [ 0, :bronze ], [ row.score_percent, row.badge_level ]
      end

      test "Bronze sous 48 % ne remplace pas une médaille déjà détenue" do
        row = close(correct: 20, current_badge: badge(:silver)).value

        assert_equal [ :bronze, false ], [ row.badge_level, row.earned_now ]
        assert_empty @badges.upserts
      end

      test "échec sans lacune en attente : une lacune est ouverte sur la fiche" do
        close(correct: 40)

        assert_equal [ [ :open, { student_id: 7, essential_id: 9, source_session_id: 5, at: NOW } ] ], @gaps.calls
      end

      test "échec avec une lacune en attente : elle compte un échec de plus" do
        close(correct: 47, pending_gap: gap)

        assert_equal [ [ :increment, { id: 70 } ] ], @gaps.calls
      end

      # Décision du porteur (2026-11-09) : Bronze et Argent sont en remédiation ; la note affichée sur 20 décide.
      test "49 % s'affiche 10/20 (Bronze) : une lacune est ouverte, ou compte un échec de plus" do
        close(correct: 49)
        assert_equal %i[open], @gaps.calls.map(&:first)

        close(correct: 49, pending_gap: gap)
        assert_equal %i[increment], @gaps.calls.map(&:first)
      end

      test "74 % s'affiche 15/20 (Argent) : une lacune est ouverte" do
        close(correct: 74)

        assert_equal [ [ :open, { student_id: 7, essential_id: 9, source_session_id: 5, at: NOW } ] ], @gaps.calls
      end

      test "77 % (Argent) en remédiation : la lacune en attente compte un échec de plus, elle n'est pas levée" do
        close(correct: 77, pending_gap: gap, kind: "remediation")

        assert_equal [ [ :increment, { id: 70 } ] ], @gaps.calls
      end

      test "copie sans aucune réponse : aucune médaille, aucune lacune ouverte ni comptée" do
        blank = Array.new(3) { |index| Attempt.new(session_id: 5, question_id: index, selected_answer_ids: [], correct: false, answered_at: NOW, unanswered: true) }
        close(correct: 0, total: 3, attempts: blank)
        assert_empty @gaps.calls

        close(correct: 0, total: 3, attempts: blank, pending_gap: gap)
        assert_empty @gaps.calls
      end

      test "réussite d'une remédiation à l'Or (78 %) : la lacune est remédiée" do
        close(correct: 78, pending_gap: gap, kind: "remediation")

        assert_equal [ [ :resolve, { id: 70, status: "remediated", session_id: 5, at: NOW } ] ], @gaps.calls
      end

      test "réussite d'une session standard à l'Or (78 %) : la lacune est auto-corrigée" do
        close(correct: 78, pending_gap: gap)

        assert_equal [ [ :resolve, { id: 70, status: "self_corrected", session_id: 5, at: NOW } ] ], @gaps.calls
      end

      test "réussite sans lacune : rien sur les lacunes" do
        close(correct: 100)

        assert_empty @gaps.calls
      end

      # ADR-0113 §4.2, CA-22 : un exercice de toute la leçon n'a pas de notion, donc pas de lacune à ouvrir ni à lever.
      test "CA-22 : un exercice de toute la leçon raté ouvre aucune lacune, mais note et badge restent" do
        row = close(correct: 40, essential_id: nil).value

        assert_equal [ 40, :bronze ], [ row.score_percent, row.badge_level ]
        assert_empty @gaps.calls
        assert_equal [ [ 5, 40, NOW ] ], @sessions.completed
      end

      test "CA-22 : un exercice de toute la leçon réussi ne lève et n'incrémente aucune lacune" do
        close(correct: 100, essential_id: nil, pending_gap: gap)
        assert_empty @gaps.calls

        close(correct: 40, essential_id: nil, pending_gap: gap)
        assert_empty @gaps.calls
      end

      test "refus : un autre élève, ou une session déjà close, ne termine rien" do
        other = Entities::Identity::Actor.new(user_id: 8, role: :student)

        assert_equal :forbidden, close(correct: 100, actor: other).code
        assert_equal :forbidden, close(correct: 100, status: "completed").code
        assert_empty @sessions.completed
        assert_equal 0, @transaction.calls
      end
    end
  end
end
