# 🧠 DOMAINE · UseCases::Identity::ResetPinWithCode
# Rôle : nouveau PIN par code de récupération ; coupe toutes les sessions et lève le verrouillage
# ADR  : 0146, 0028 (exempté de policy : le visiteur n'est pas connecté), 0032, 0050, ADR-XXXX-evenements-d-usage-v2 (§4.2 : pin_reset_completed)
module UseCases
  module Identity
    class ResetPinWithCode
      # Contact inconnu, code absent, révoqué ou faux : le même message.
      INVALID = { base: [ :invalid_recovery ] }.freeze

      # event_log : Ports::Analytics::EventLogPort ; la fin du parcours s'écrit sur le compte, canal seul : ni le code, ni le numéro, ni le PIN.
      def initialize(users:, pin_recoveries:, sessions:, push_subscriptions:, login_attempts:, audit_log:, transaction:, digest_key:, clock:, devices:,
                     event_log:)
        @users = users
        @pin_recoveries = pin_recoveries
        @sessions = sessions
        @push_subscriptions = push_subscriptions
        @login_attempts = login_attempts
        @audit_log = audit_log
        @transaction = transaction
        @digest_key = digest_key
        @clock = clock
        @devices = devices
        @event_log = event_log
      end

      # dto : Dtos::Identity::PinResetInput. → success | :invalid | :expired
      def call(dto:)
        return Shared::Result.failure(:invalid, errors: dto.errors.to_hash) unless dto.valid?

        now = @clock.now
        @transaction.call { reset(dto, now) }
      end

      private

      def reset(dto, now)
        user = @users.find_by_contact(contact: dto.contact)
        code = @pin_recoveries.active_for(user_id: user.id) unless user.nil?
        return Shared::Result.failure(:invalid, errors: INVALID) if code.nil?

        case code.status(now:)
        when :expired then Shared::Result.failure(:expired)
        when :revoked then Shared::Result.failure(:invalid, errors: INVALID)
        else check(user, code, dto, now)
        end
      end

      def check(user, code, dto, now)
        unless Entities::Identity::SecretDigest.secure_compare(code.code_digest, Entities::Identity::SecretDigest.hmac(dto.code, key: @digest_key))
          @pin_recoveries.record_failure(id: code.id, at: now)
          return Shared::Result.failure(:invalid, errors: INVALID)
        end

        apply(user, code, dto, now)
        Shared::Result.success
      end

      def apply(user, code, dto, now)
        @users.update_pin(user_id: user.id, pin: dto.pin)
        @pin_recoveries.consume(id: code.id, at: now)
        @push_subscriptions.delete_for_user(user_id: user.id)
        @sessions.destroy_all_for(user_id: user.id)
        @devices.revoke_all_for(user_id: user.id)
        @login_attempts.clear_failures(contact: dto.contact)
        @audit_log.record(action: "pin.reset", actor_id: user.id, subject_type: "User", subject_id: user.id, ip: dto.ip, at: now)
        record_completion(user, now)
      end

      # Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, le PIN est changé quand même.
      def record_completion(user, now)
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "pin_reset_completed", user_id: user.id, role: user.role, occurred_at: now,
          dedup_key: "pinok:#{user.id}:#{now.utc.to_date.iso8601}", properties: { channel: Entities::Identity::PinRecoveryCode::CHANNEL }
        ))
      end
    end
  end
end
