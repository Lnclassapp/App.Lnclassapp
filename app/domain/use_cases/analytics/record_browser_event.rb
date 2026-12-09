# 🧠 DOMAINE · UseCases::Analytics::RecordBrowserEvent
# Rôle : écrit les faits que seul le navigateur connaît (pwa_installed, push_opened, la copie ou le QR d'un lien : class_link_shared) : nom fermé, envoi vérifié, jamais de corps libre
# ADR  : XXXX (journal d'événements, §4.3), ADR-XXXX-evenements-d-usage-v2 (§4.1) · sans policy : n'écrit que sur le compte de l'acteur, ou sans compte (exemption de test/architecture/use_case_policies_test.rb)
module UseCases
  module Analytics
    class RecordBrowserEvent
      NAMES = %w[pwa_installed push_opened class_link_shared].freeze
      KINDS = %w[classroom school].freeze
      # Canaux d'un geste du navigateur : la copie (par défaut) et l'ouverture du QR de la classe (lot E4) ; les autres canaux passent par le serveur.
      CHANNELS = %w[copy qr].freeze
      # Le genre « school » (lien de l'établissement) n'est partagé que par la direction ; l'enseignant ne partage que sa classe.
      SHARER_KINDS = { "teacher" => %w[classroom], "school_admin" => %w[classroom school] }.freeze
      PLATFORMS = %w[android ios other].freeze
      MAX_DELIVERY_REF = 120

      # deliveries : Ports::Communication::PushDeliveryRepositoryPort (#find_delivered) ; event_log : Ports::Analytics::EventLogPort.
      def initialize(event_log:, deliveries:, clock:)
        @event_log = event_log
        @deliveries = deliveries
        @clock = clock
      end

      # actor : nil si personne n'est connecté. delivery : la clé d'envoi lue dans l'URL de la notification (texte, jamais crue :
      # elle n'écrit que si l'envoi est celui de l'acteur). platform : android, ios ou other, déduit par la delivery.
      # → Result(true : écrit ou déjà écrit | false : rien à écrire, sans le dire au navigateur) | :invalid (nom non autorisé)
      def call(actor:, name:, delivery: nil, platform: nil, visitor_id: nil, kind: nil, channel: nil)
        case name
        when "pwa_installed" then Shared::Result.success(installed(actor, platform, visitor_id))
        when "push_opened" then Shared::Result.success(opened(actor, delivery))
        when "class_link_shared" then Shared::Result.success(shared(actor, kind, channel))
        else Shared::Result.failure(:invalid)
        end
      end

      private

      # Sans compte, l'installation se rattache au visiteur du cookie d'origine (une fois par visiteur) ; sans cookie lisible, rien
      # ne s'écrit : sans clé, chaque appel anonyme serait une ligne de plus.
      def installed(actor, platform, visitor_id)
        platform = "other" unless PLATFORMS.include?(platform)
        return false if actor.nil? && visitor_id.nil?

        write("pwa_installed", actor, { "platform" => platform }, actor ? "install:#{actor.user_id}" : "install:v:#{visitor_id}", visitor_id: actor ? nil : visitor_id)
      end

      # ADR-XXXX-evenements-d-usage-v2 §4.1 : la copie du code ou du lien (canal copy) ou l'ouverture du QR (canal qr) par un enseignant ou
      # une direction ; genre et canal fermés (canal absent : copy) ; sans compte, élève, genre ou canal inconnu, rien ne s'écrit.
      def shared(actor, kind, channel)
        channel = "copy" if channel.nil?
        return false unless actor && CHANNELS.include?(channel) && KINDS.include?(kind) && SHARER_KINDS.fetch(actor.role.to_s, []).include?(kind)

        @event_log.record(event: Entities::Analytics::Event.link_shared(user_id: actor.user_id, role: actor.role.to_s, school_id: actor.school_id,
                                                                         kind:, channel:, at: @clock.now))
        true
      end

      def opened(actor, delivery)
        return false if actor.nil? || !delivery.is_a?(String) || delivery.empty? || delivery.length > MAX_DELIVERY_REF

        sent = @deliveries.find_delivered(user_id: actor.user_id, object_key: delivery)
        return false unless sent

        write("push_opened", actor, { "motive" => sent.fetch(:motive) }, "pushopen:#{sent.fetch(:id)}")
      end

      # Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, le geste continue.
      def write(name, actor, properties, dedup_key, visitor_id: nil)
        @event_log.record(event: Entities::Analytics::Event.new(
          name:, user_id: actor&.user_id, visitor_id:, role: actor&.role&.to_s, school_id: actor&.school_id, occurred_at: @clock.now, properties:, dedup_key:
        ))
        true
      end
    end
  end
end
