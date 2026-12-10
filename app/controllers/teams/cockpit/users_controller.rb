# 🌐 DELIVERY · Teams::Cockpit::UsersController
# Rôle : onglet « Utilisateurs » du Cockpit : liste par rôle, filtres, « 10 personnes à appeler », fiche d'une personne ; nettoie les paramètres, lit les use cases, ne calcule rien
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit) §3
module Teams
  module Cockpit
    class UsersController < BaseController
      include LoadsUserSheet

      APPS = %i[installed not_installed].freeze
      MAX_PAGE_DIGITS = 6
      MAX_ID_LENGTH = 14

      # Une lecture en échec laisse l'en-tête, les onglets et les filtres : la phrase d'erreur prend la place de la carte et de la liste (UDR §3, états).
      def index
        @role = role_param
        @filters = filters_param
        @today = Date.current
        @list = @call_list = nil
        guarded { read }
        return render_not_found if @denied

        render status: @failed ? :internal_server_error : :ok
      end

      # Inconnue, anonymisée ou de l'équipe : 404, comme un compte hors équipe.
      def show
        result = load_sheet(params[:public_id])
        return render_not_found if result&.failure?

        render status: @failed ? :internal_server_error : :ok
      end

      private

      def read
        listed = list_users.call(actor: current_actor, role: @role, filters: @filters, page: page_param, today: @today)
        return @denied = true if listed.failure?

        @list = listed.value
        @filters = @list.filters
        call_list = build_call_list.call(actor: current_actor, role: @role, today: @today)
        return @denied = true if call_list.failure?

        @call_list = call_list.value
      end

      def repository = Repositories::Analytics::UserUsageReadRepository.new

      def list_users = UseCases::Analytics::ListUsers.new(users: repository, policy: Policies::Analytics::ReadCockpitPolicy.new)

      def build_call_list = UseCases::Analytics::BuildCallList.new(users: repository, policy: Policies::Analytics::ReadCockpitPolicy.new)

      # Un texte parmi les rôles permis ; tout le reste (inconnu, tableau, hash) retombe sur les élèves.
      def role_param
        value = params[:role]
        return :students unless value.is_a?(String)

        Ports::Analytics::UserUsageReadPort::ROLES.find { it.to_s == value } || :students
      end

      def filters_param
        { school: id_param(:school), classroom: id_param(:classroom), segment: Entities::Analytics::UserSegments.parse(params[:segment]), app: app_param }
      end

      def id_param(key)
        value = params[key]
        value if value.is_a?(String) && value.present? && value.length <= MAX_ID_LENGTH
      end

      def app_param
        value = params[:app]
        APPS.find { value.is_a?(String) && it.to_s == value }
      end

      # Un entier positif court ; tout le reste vaut la première page.
      def page_param
        value = params[:page]
        return 1 unless value.is_a?(String) && value.match?(/\A\d{1,#{MAX_PAGE_DIGITS}}\z/)

        [ value.to_i, 1 ].max
      end

      def guarded
        yield
      rescue ActiveRecord::ActiveRecordError => error
        Rails.error.report(error, handled: true, context: { screen: "cockpit_users" })
        @failed = true
      end
    end
  end
end
