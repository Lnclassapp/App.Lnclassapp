# 🧠 DOMAINE · UseCases::Analytics::ListUsers
# Rôle : une page de l'onglet « Utilisateurs » : lignes, total, établissements et classes proposés ; un filtre inconnu est ignoré
# ADR  : XXXX (temps passé et suivi des entretiens) · lecture seule, appelé par Teams::Cockpit::UsersController#index
module UseCases
  module Analytics
    class ListUsers
      PER = 50
      Value = Data.define(:role, :filters, :rows, :total, :page, :pages, :measured_since, :schools, :classrooms)

      # users : Ports::Analytics::UserUsageReadPort ; policy : Policies::Analytics::ReadCockpitPolicy.
      def initialize(users:, policy:)
        @users = users
        @policy = policy
      end

      # filters : { school:, classroom:, segment:, app: } déjà nettoyés (textes ou symboles) ; page ≥ 1. → Result(Value) | :forbidden
      def call(actor:, role:, filters:, page:, today:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        schools = @users.schools(role:)
        school = known(schools, filters[:school])
        classrooms = school && role == :students ? @users.classrooms(school_public_id: school) : []
        classroom = role == :students ? known(classrooms, filters[:classroom]) : nil
        effective = filters.merge(school:, classroom:)
        result = read(role, effective, page, today)
        total = result.fetch(:total)
        pages = [ (total.to_f / PER).ceil, 1 ].max
        Shared::Result.success(Value.new(role:, filters: effective, rows: result.fetch(:rows), total:, page: result.fetch(:page), pages:,
                                         measured_since: @users.measured_since, schools:, classrooms:))
      end

      private

      def known(choices, public_id) = (public_id if choices.any? { it[:public_id] == public_id })

      # Une page au-delà de la dernière retombe sur la dernière (le total n'est connu qu'à la lecture).
      def read(role, filters, page, today)
        result = @users.page(role:, filters:, page:, per: PER, today:)
        last = [ (result.fetch(:total).to_f / PER).ceil, 1 ].max
        return result.merge(page:) if page <= last

        result = @users.page(role:, filters:, page: last, per: PER, today:)
        result.merge(page: last)
      end
    end
  end
end
