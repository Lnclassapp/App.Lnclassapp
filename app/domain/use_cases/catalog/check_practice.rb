# 🧠 DOMAINE · UseCases::Catalog::CheckPractice
# Rôle : juge l'exercice d'entraînement d'une notion (« Je m'entraîne » de la fiche) case par case et rend le corrigé ; n'écrit rien
# ADR  : 0119-entrainement-de-notion-corrige-sans-trace (§4), 0120-questions-a-plusieurs-cases-et-indice, 0028, 0035, 0126 (contexte billing, §4.6 : garde d'accès) · UDR : 0147-je-m-entraine-dans-la-fiche (§3.4)
module UseCases
  module Catalog
    # Aucun port d'écriture : l'absence de trace tient à la construction. Les réponses sont celles de la fiche, par question (clé = position
    # de la question, de 0) : { "blanks" => { "0" => "4,8" }, "ids" => ["2"], "order" => ["1", "0", "2"], "text" => "…" }. Les propositions
    # d'une liste, d'un QCM, d'un ordre ou d'un relier sont désignées par leur indice d'affichage (jamais leur identifiant), comme dans la
    # copie : la fiche et le use case mélangent avec la même graine, tirée de l'empreinte de l'entraînement.
    class CheckPractice
      TEXT_MAX = 200
      # verdicts : :correct, :wrong ou :blank, un par case ([] pour une réponse rédigée ou un cahier, qui n'ont pas de verdict) ;
      # expected : la bonne réponse de chaque case, en texte.
      QuestionResult = Data.define(:number, :kind_name, :verdicts, :expected, :explanation)
      # status : :all_correct, :some_wrong ou :incomplete (une case vide et aucune fausse) ; :done sans question corrigée.
      # practice : l'entraînement tel que la fiche le montre (CheckPractice.shown) ; notion_name : le nom de la notion.
      Check = Data.define(:questions, :status, :practice, :notion_name)

      def self.seed(digest) = digest.to_s.to_i(16) & 0x7fffffff

      # Les identifiants des propositions d'une question dans l'ordre où la fiche les montre, et où l'indice d'affichage les désigne.
      # La solution d'un ordre ou d'un relier n'est jamais donnée telle quelle.
      def self.display_ids(digest, question)
        solution = %w[ordering matching].include?(question.kind_name) ? question.ids_by_position : nil
        Entities::Assessment::AnswerShuffle.for(session_id: seed(digest), question_id: question.id, ids: question.answer_ids, avoid: solution)
      end

      # La bonne réponse de chaque case, en texte : le corrigé qui suit « Vérifier » et celui de l'équipe. → Array<String>
      def self.expected_for(question)
        case question.kind_name
        when "written", "notebook" then []
        when "ordering" then [ question.answers.sort_by(&:position).map(&:content).join(" → ") ]
        when "matching" then [ question.answers.sort_by(&:position).map { "#{it.content} → #{it.match_content}" }.join(" ; ") ]
        when "choice" then [ question.answers.select(&:correct).map(&:content).join(" ; ") ]
        else Array.new(question.blanks) { |blank| accepted(question, blank) }
        end
      end

      def self.accepted(question, blank)
        answers = question.answers.select { it.blank == blank }
        answers = answers.select(&:correct) if question.kind_name == "select"
        text = answers.map(&:content).join(" / ")
        question.unit.present? ? "#{text} #{question.unit}" : text
      end

      # L'entraînement montrable avant « Vérifier » : ni explication, ni réponse, ni `correct` (CA-3), les propositions dans l'ordre mélangé
      # que `display_ids` rend et que le use case relit pour juger.
      def self.shown(practice)
        hidden = practice.without_correction
        hidden.with(questions: hidden.questions.map do |question|
          by_id = question.answers.index_by(&:id)
          question.with(answers: display_ids(practice.digest, question).filter_map { by_id[it] })
        end)
      end

      # policy : Policies::Catalog::ReadPublishedPolicy ; level_policy : Policies::Catalog::ReadOwnLevelPolicy.
      # access : Ports::Billing::StudentAccessPort ; clock : répond à #now.
      def initialize(notions:, policy:, level_policy:, access:, clock:)
        @notions = notions
        @access = access
        @clock = clock
        @policy = policy
        @level_policy = level_policy
      end

      # audience : Entities::Catalog::LevelAudience de l'élève (nil pour un autre rôle). → Shared::Result de Check
      #   | :locked (élève bloqué : errors base [:subscription_required]) | :not_found | :conflict
      def call(actor:, audience:, course_slug:, notion_slug:, digest:, responses:)
        return Shared::Result.failure(:locked, errors: { base: [ :subscription_required ] }) if @access.call(student_id: actor.user_id, at: @clock.now).blocked?

        notion = @notions.practice_for(course_slug:, notion_slug:, statuses: actor.team? ? %w[draft published] : %w[published])
        return Shared::Result.failure(:not_found) if notion.nil? || refused?(actor, audience, notion)
        GradePractice.new.call(notion:, digest:, responses:)
      end

      private

      def refused?(actor, audience, notion)
        @policy.call(actor:, content: notion).failure? ||
          @level_policy.call(actor:, audience:, course_level: { level_id: notion.level_id, series_id: notion.series_id }).failure?
      end
    end
  end
end
