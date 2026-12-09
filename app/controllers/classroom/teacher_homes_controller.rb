# 🌐 DELIVERY · Classroom::TeacherHomesController
# Rôle : accueil enseignant (TR-05) : liste de démarrage, « À faire aujourd'hui », classes, cours, annonces, Historique (les devoirs de la semaine), « Inviter » ; sans école : l'écran de sortie
# ADR  : 0026, 0030, 0040, 0063, 0078, 0094, hors-connexion (§4.1, §4.6) · UDR : 0006, 0026, 0050, 0077, 0098, écrans enseignant §3.3, accueil-enseignant-a-faire-aujourd-hui
module Classroom
  class TeacherHomesController < AuthenticatedController
    include ColleagueInvitation

    allow_roles :teacher
    keep_offline only: :show # hors-connexion §4.1, Lot E : l'accueil déjà ouvert s'affiche au lancement de l'app (chantier demarrage-app) et sans réseau

    # HomeDestination tranche : l'écran de sortie, qui ne redirige jamais ici (TR-02) ; sans classe, l'accueil porte « Ajoutez vos classes ».
    def show
      return redirect_to_home unless Queries::Identity::HomeDestinationQuery.new.call(actor: current_actor) == :teacher_home

      # L'établissement courant seulement (ADR-0094 §4.6) : deux « 6ème 1 » ne se côtoient jamais.
      scope = { teacher_id: current_actor.user_id, school_id: current_actor.school_id }
      @home = Queries::Classroom::TeacherHomeQuery.new.call(**scope)
      # ux-compte-enseignant Lot A : l'Historique de l'accueil montre les devoirs de la semaine (« Cette semaine » est retirée).
      @history = Queries::Classroom::TeacherFollowUpsQuery.new.call(**scope)
      load_guidance(scope)
      @announcements = announcements
      @invite = colleague_invite
      # Seul un enseignant qui peut inviter (établissement actif) peut se porter garant : la même condition (ADR-0063).
      @pending_colleagues = Queries::School::JoinRequestsQuery.new.for_colleague(**scope) if @invite
    end

    private

    # UDR accueil-enseignant-a-faire-aujourd-hui §3.5 : la liste du jour est lue en direct ; si elle échoue (@today nil), l'erreur est
    # rapportée et seule sa section est remplacée, les autres s'affichent. Même repli pour la liste de démarrage (@getting_started nil :
    # non affichée), lue sur les événements existants.
    def load_guidance(scope)
      guidance = Repositories::Classroom::TeacherGuidanceReadRepository.new
      today = Date.current
      @getting_started = Rails.error.handle(severity: :error, context: { screen: "teacher_home_getting_started" }, fallback: -> { nil }) do
        guidance.getting_started(**scope, today:)
      end
      @today = Rails.error.handle(severity: :error, context: { screen: "teacher_home_today" }, fallback: -> { nil }) do
        guidance.today(**scope, today:)
      end
    end

    # UDR-0077 §3.1 : le carrousel de l'élève, par la règle de lecture, en un nombre fixe de requêtes (ADR-0067).
    def announcements
      reader = Queries::Communication::ReadableMessages.new.reader_for(actor: current_actor)
      Queries::Communication::InboxQuery.new.carousel(reader:, now: Time.current)
    end
  end
end
