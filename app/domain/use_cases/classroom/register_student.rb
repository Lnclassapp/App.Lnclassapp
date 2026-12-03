# 🧠 DOMAINE · UseCases::Classroom::RegisterStudent
# Rôle : un visiteur crée son compte élève (rôle imposé) et entre tout de suite dans la classe de son lien, de son code ou choisie, en une transaction
# ADR  : 0026, 0028, 0040, 0041, 0050, 0085, 0109, attribution-des-inscriptions-eleves, attribution-premier-contact, journal-evenements-analytics · UDR : 0081
module UseCases
  module Classroom
    class RegisterStudent
      Registered = Data.define(:user, :classroom, :token)
      ROLE = "student".freeze
      ALREADY_ENROLLED = { base: [ :already_enrolled ] }.freeze

      # Un refus après la création du compte traverse la transaction pour l'annuler, puis ressort en Result.
      class Aborted < StandardError
        attr_reader :result

        def initialize(result)
          @result = result
          super("inscription annulée : #{result.code}")
        end
      end

      def initialize(classrooms:, schools:, taxonomy:, registrations:, memberships:, sessions:, policy:, transaction:,
                     digest_key:, clock:, attributions:, invite_codes:, event_log: nil, users: nil)
        @designation = ClassroomDesignation.new(classrooms:, schools:, taxonomy:, clock:)
        @registrations = registrations
        @memberships = memberships
        @sessions = sessions
        @policy = policy
        @transaction = transaction
        @digest_key = digest_key
        @attributions = attributions
        @invite_codes = invite_codes
        @event_log = event_log
        @users = users
        @clock = clock
      end

      # dto : Dtos::Classroom::StudentRegistrationInput.
      # → success(Registered) | :invalid (formulaire, code inconnu, classe hors liste) | :forbidden (déjà connecté, ou raison en
      #   errors[:base]) | :conflict (numéro pris, écriture refusée)
      # origin : { source:, campaign:, visitor_id:, seen_at: } du cookie d'origine (premier contact), nil → « direct ».
      def call(actor:, dto:, ip:, user_agent:, origin: nil)
        # Inscription publique : un élève connecté change de classe ailleurs (JoinAsStudent), les autres rôles n'ont rien ici.
        return Shared::Result.failure(:forbidden, errors: actor.student? ? ALREADY_ENROLLED : {}) if actor
        return Shared::Result.failure(:invalid, errors: dto.errors.to_hash) unless dto.valid?

        @transaction.call { register(dto, ip, user_agent, origin) }
      rescue Aborted => e
        e.result
      end

      private

      # Le verrou de la classe sérialise les adhésions : l'effectif lu reste juste jusqu'au commit (ADR-0041). Résolu de
      # nouveau à l'envoi (ADR-0085 §4.1), un lien valide l'emporte sur le code et sur la classe envoyés ; inconnu, changé,
      # d'une classe archivée ou d'un établissement qui n'est pas actif, il retombe sans rien dire sur le code, puis sur la voie
      # standard. Un code l'emporte sur la classe envoyée et ne retombe pas sur elle : inconnu, il est refusé (ADR code §4.6).
      def register(dto, ip, user_agent, origin)
        destination = @designation.linked(dto.link_token) || @designation.coded_or_chosen(dto)
        return destination if destination.is_a?(Shared::Result)

        # Un compte qui vient de naître n'a jamais été retiré d'une classe.
        allowed = @policy.call(actor: nil, classroom: destination.classroom, via_link: destination.via == ClassroomDesignation::LINK, removed: false)
        return allowed if allowed.failure?

        created = @registrations.create_student(user: user_from(dto), pin: dto.pin)
        return created if created.failure?

        enroll(created.value, dto, destination, ip, user_agent, origin)
      end

      def enroll(user, dto, destination, ip, user_agent, origin)
        now = @clock.now
        added = @memberships.add_primary(classroom_id: destination.classroom.id, student_id: user.id, via: destination.via, at: now)
        raise Aborted, added if added.failure?

        attribution = source_of(dto, destination)
        attributed = @attributions.record(student_id: user.id, classroom_id: destination.classroom.id, at: now, **attribution)
        raise Aborted, attributed if attributed.failure?

        journal(user, destination, attribution[:inviter_id], Entities::Analytics::Origin.resolve(origin), now)

        Shared::Result.success(Registered.new(user:, classroom: destination.classroom, token: open_session(user, ip, user_agent, now)))
      end

      # ADR attribution §4.2 : l'invitant n'est cherché que sur la voie du lien ; un code inconnu ou d'un élève anonymisé ne désigne
      # personne et l'inscription reste ce qu'elle était (lien de l'enseignant, ou QR).
      def source_of(dto, destination)
        inviter_id = (@invite_codes.inviter_for(code: dto.invite_code) if destination.via == ClassroomDesignation::LINK && dto.invite_code)
        { source: Entities::Classroom::SignupSource.resolve(via: destination.via, qr: dto.arrival_source == Entities::Classroom::SignupSource::QR_TAG,
                                                            inviter_id:),
          inviter_id: }
      end

      # ADR attribution-premier-contact §4 : l'origine est copiée sur le compte, une fois. Le journal ne fait jamais échouer
      # l'inscription (le repository rend false, rien n'est levé).
      def journal(user, destination, inviter_id, origin, now)
        @users&.record_origin(user_id: user.id, **origin.to_h)
        return unless @event_log

        classroom = destination.classroom
        base = { user_id: user.id, visitor_id: origin.visitor_id, role: ROLE, school_id: classroom.school_id, occurred_at: now }
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "signup_completed", classroom_id: classroom.id, dedup_key: "user:#{user.id}",
          properties: { source: origin.source, campaign: origin.campaign, flow: destination.via }, **base
        ))
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "classroom_joined", classroom_id: classroom.id, dedup_key: "join:#{user.id}:#{classroom.id}",
          properties: { source: destination.via }, **base
        ))
        return unless inviter_id

        @event_log.record(event: Entities::Analytics::Event.new(
          name: "referral_signup", dedup_key: "referral:#{user.id}",
          properties: { source: origin.source, inviter_role: ROLE }, **base
        ))
      end

      def user_from(dto)
        Entities::Identity::User.new(last_name: dto.last_name, first_name: dto.first_name, contact: dto.contact,
                                     gender: dto.gender, role: ROLE)
      end

      def open_session(user, ip, user_agent, now)
        token = Entities::Identity::SecretDigest.generate_token
        @sessions.create(user_id: user.id, token_digest: Entities::Identity::SecretDigest.hmac(token, key: @digest_key),
                         ip:, user_agent:, at: now)
        token
      end
    end
  end
end
