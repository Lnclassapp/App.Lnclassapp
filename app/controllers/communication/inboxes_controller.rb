# 🌐 DELIVERY · Communication::InboxesController
# Rôle : « Reçues » (enseignant, direction) et « Annonces » (élève), les annonces lisibles paginées ; l'équipe va à « Mes annonces »
# ADR  : 0078 (§4.3), ADR-XXXX-evenements-d-usage-v2 (§4.2 : announcement_viewed, écrit après l'autorisation) · UDR : 0071 (§3.7)
module Communication
  class InboxesController < AuthenticatedController
    allow_roles :student, :teacher, :school_admin, :team

    # L'équipe n'est l'audience d'aucune annonce : son onglet d'arrivée est « Mes annonces ».
    def show
      return redirect_to my_announcements_path if current_actor.team?

      reader = Queries::Communication::ReadableMessages.new.reader_for(actor: current_actor)
      @page = Queries::Communication::InboxQuery.new.page(reader:, now: Time.current, page: params[:page])
      record_views(@page.cards)
    end

    private

    # Les cartes de la page : lisibles par le lecteur, donc après l'autorisation. Le résultat n'est pas lu : la page ne dépend pas du journal.
    def record_views(cards)
      UseCases::Analytics::RecordAnnouncementViews.new(event_log: Repositories::Analytics::EventLogRepository.new,
                                                       policy: Policies::Analytics::RecordOwnUsagePolicy.new, clock: Time.zone)
                                                  .call(actor: current_actor, cards:)
    end
  end
end
