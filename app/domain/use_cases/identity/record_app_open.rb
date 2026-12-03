# 🧠 DOMAINE · UseCases::Identity::RecordAppOpen
# Rôle : date l'ouverture de Lnclass depuis l'icône de l'app installée, par canal, sur le compte de l'acteur ; une panne du stockage ne lève pas
# ADR  : 0026, 0028, 0082 (§4.3), 0084 (§4.6), XXXX journal d'événements (§4.3 : app_opened)
module UseCases
  module Identity
    class RecordAppOpen
      # reporter : répond à report(error, handled: true, context:) (Rails.error, injecté par le contrôleur).
      # recoverable : la ou les classes d'erreur du stockage que l'enregistrement avale (ActiveRecord::ActiveRecordError,
      # nommée par la delivery : le domaine ne connaît pas ActiveRecord). Toute autre erreur est un bogue et remonte.
      def initialize(users:, policy:, clock:, reporter:, recoverable:, event_log:)
        @event_log = event_log
        @users = users
        @policy = policy
        @clock = clock
        @reporter = reporter
        @recoverable = Array(recoverable)
      end

      # L'acteur ne marque que son propre compte. channel : :pwa (l'app installée depuis le navigateur) ou :android (la
      # coque du Play Store), comme le port. → Result(true : ouverture datée | false : panne signalée)
      # | :forbidden (ni élève ni enseignant : rien n'est écrit ; un refus n'est pas une erreur, il n'est pas signalé)
      def call(actor:, channel: :pwa)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        mark(actor, channel)
      end

      private

      def mark(actor, channel)
        now = @clock.now
        marked = @users.mark_app_opened(user_id: actor.user_id, at: now, channel:)
        journal(actor, channel, now)
        Shared::Result.success(marked)
      rescue *@recoverable => error
        # Une panne du stockage ne bloque jamais l'accueil (ADR-0082 §4.3) : elle est signalée, l'ouverture n'est pas datée.
        @reporter.report(error, handled: true, context: { user_id: actor.user_id })
        Shared::Result.success(false)
      end

      # Un fait par compte, canal et jour d'Abidjan (UTC) ; le résultat du journal n'est pas une erreur (l'adaptateur la signale).
      def journal(actor, channel, now)
        name = channel == :pwa ? "app" : channel.to_s
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "app_opened", user_id: actor.user_id, role: actor.role.to_s, school_id: actor.school_id, occurred_at: now,
          properties: { "channel" => name }, dedup_key: "open:#{actor.user_id}:#{name}:#{now.utc.to_date.iso8601}"
        ))
      end
    end
  end
end
