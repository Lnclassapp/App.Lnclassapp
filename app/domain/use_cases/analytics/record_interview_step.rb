# 🧠 DOMAINE · UseCases::Analytics::RecordInterviewStep
# Rôle : une étape du suivi d'entretien d'une personne (contactée, entretien fait, notes) écrite au nom de l'équipier ; notes de 2 000 caractères au plus
# ADR  : XXXX (temps passé et suivi des entretiens) §4 · appelé par Teams::Cockpit::UserInterviewsController#update
module UseCases
  module Analytics
    class RecordInterviewStep
      STEPS = %w[contacted interviewed notes].freeze

      # users : Ports::Analytics::UserUsageReadPort ; interviews : Ports::Analytics::UserInterviewPort ;
      # policy : Policies::Analytics::ReadCockpitPolicy ; clock : répond à #now.
      def initialize(users:, interviews:, policy:, clock:)
        @users = users
        @interviews = interviews
        @policy = policy
        @clock = clock
      end

      # expected_updated_at : le updated_at lu à l'ouverture de la fiche (nil : pas de ligne) ; périmé : :conflict, rien d'écrit (errors[:base] == :conflict).
      # → Result(UserInterview) | :forbidden | :conflict | :invalid (étape inconnue, étape notes sans texte, ou errors[:notes] == :too_long ; "" efface les notes) | :not_found
      # Rien n'est écrit tant que tout n'est pas valide : « entretien fait » avec des notes trop longues n'écrit pas non plus la date.
      def call(actor:, public_id:, step:, notes:, expected_updated_at: Ports::Analytics::UserInterviewPort::ANY_VERSION)
        denied = @policy.call(actor:)
        return denied if denied.failure?
        return Shared::Result.failure(:invalid, errors: { step: :unknown }) unless STEPS.include?(step)
        return Shared::Result.failure(:invalid, errors: { step: :notes_required }) if step == "notes" && !notes.is_a?(String)

        now = @clock.now
        usage = @users.find(public_id:, today: now.to_date)
        return Shared::Result.failure(:not_found) unless usage

        current = @interviews.find(user_id: usage.user_id) || Entities::Analytics::UserInterview.new(user_id: usage.user_id)
        updated = apply(current, step:, notes:, at: now, by: actor.user_id)
        return updated if updated.failure?

        saved = @interviews.save(interview: updated.value, expected_updated_at:)
        saved ? Shared::Result.success(saved) : Shared::Result.failure(:conflict, errors: { base: :conflict })
      end

      private

      # Le texte saisi dans la zone de notes du même formulaire est écrit aussi, quand il diffère des notes connues.
      def contacted(interview, notes:, at:, by:)
        contact = interview.contact(at:, by:)
        return Shared::Result.success(contact) unless notes.is_a?(String) && notes.present? && notes != interview.notes

        contact.write_notes(notes, at:, by:)
      end

      def apply(interview, step:, notes:, at:, by:)
        case step
        when "contacted" then contacted(interview, notes:, at:, by:)
        when "interviewed" then notes.present? ? interview.interview(at:, by:).write_notes(notes, at:, by:) : Shared::Result.success(interview.interview(at:, by:))
        else interview.write_notes(notes, at:, by:)
        end
      end
    end
  end
end
