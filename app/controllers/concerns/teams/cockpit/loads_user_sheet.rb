# 🌐 DELIVERY · Teams::Cockpit::LoadsUserSheet
# Rôle : lit la fiche d'une personne (use case ShowUser) pour la fiche elle-même et pour son re-rendu en 422 après un suivi refusé
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit) §3 fiche
module Teams
  module Cockpit
    module LoadsUserSheet
      extend ActiveSupport::Concern

      private

      # Pose @sheet (ShowUser::Value) et @today ; renvoie le Result. Une lecture en échec laisse @sheet vide et @failed vrai (500, UDR états).
      def load_sheet(public_id)
        @today = Date.current
        result = nil
        guarded_read { result = show_user.call(actor: current_actor, public_id:, today: @today) }
        @sheet = result.value if result&.success?
        result
      end

      def show_user
        UseCases::Analytics::ShowUser.new(users: Repositories::Analytics::UserUsageReadRepository.new, interviews: Repositories::Analytics::UserInterviewRepository.new,
                                          names: Repositories::Analytics::UserNameRepository.new, policy: Policies::Analytics::ReadCockpitPolicy.new)
      end

      def guarded_read
        yield
      rescue ActiveRecord::ActiveRecordError => error
        Rails.error.report(error, handled: true, context: { screen: "cockpit_user_sheet" })
        @failed = true
      end
    end
  end
end
