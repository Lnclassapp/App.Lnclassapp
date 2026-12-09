require "test_helper"

# ADR-0028: every use case authorizes its actor. The policy is injected (`policy:`, a Policies:: object wired by
# the controller or the job), or read from the import registry, whose every kind names its Policies:: class.
# An import adapter has no actor: RunImport authorizes it through the registry entry of its KIND, whose policy
# the adapter must reference as POLICY.
class UseCasePoliciesTest < ActiveSupport::TestCase
  USE_CASES_ROOT = Rails.root.join("app/domain/use_cases")
  # The only exemptions (ADR-0028): no actor exists yet when they run.
  EXEMPT = {
    "UseCases::Identity::Authenticate" => "connexion : l'acteur n'existe pas encore",
    "UseCases::Identity::EnterByNumber" => "entrée numéro d'abord (/login, /student) : le visiteur n'est pas connecté, l'acteur naît de l'entrée ; débit, plafond des codes faux et verrouillage par numéro (ADR-0028, ADR-0141, ADR-0148)",
    "UseCases::Identity::ResetPinWithCode" => "PIN oublié : la personne n'est pas connectée",
    "UseCases::Identity::AcceptInvitation" => "invitation : le compte n'existe pas encore",
    "UseCases::Analytics::RecordBrowserEvent" => "installation et clic de notification : visiteur possiblement non connecté ; n'écrit que sur le compte de l'acteur, un envoi vérifié lui appartenir, deux noms fermés (dashboard-aarrr, Lot D)",
    "UseCases::Identity::AuthenticateOnKnownDevice" => "connexion par code sur un appareil reconnu : le visiteur n'est pas connecté ; protégée par le code, le verrou et les limites de tentatives (appareil-reconnu)",
    "UseCases::Identity::RememberDeviceAccount" => "agit sur l'appareil porteur du cookie, pour le compte déjà connecté qui vient de s'authentifier (appareil-reconnu)",
    "UseCases::Identity::ForgetDeviceAccount" => "agit sur l'appareil porteur du cookie : oublier un compte ne touche que la liste de cet appareil (appareil-reconnu)",
    "UseCases::Identity::ListDeviceAccounts" => "lecture de la liste des comptes de l'appareil porteur du cookie, avant toute connexion (appareil-reconnu)",
    "UseCases::Identity::PurgeKnownDevices" => "job sans acteur : purge des appareils reconnus périmés (appareil-reconnu)",
    "UseCases::Communication::PublishScheduledMessages" => "job sans acteur : droit vérifié à la programmation, exposition bornée par la date de fin, retrait possible (ADR-0078 §6)",
    "UseCases::Communication::DeliverPushNotifications" => "job sans acteur : lit les motifs prêts, droit porté par la coupure de l'élève (notifications-push)",
    "UseCases::Communication::PurgePushData" => "job sans acteur : purge de données périmées (notifications-push)",
    "UseCases::Catalog::ResolveRevisionCampaign" => "fiche invitée ouverte sans compte depuis une vidéo : lecture seule d'une campagne publiée dont la notion et la fiche de cours sont publiées (ADR-0152)",
    "UseCases::Classroom::CloseStudyRoomSession" => "job sans acteur : fige les copies à l'échéance de la séance ; l'heure serveur décide, la clôture est idempotente (ADR-0153)",
    "UseCases::Classroom::PurgeStudyRoomResults" => "job sans acteur : purge des rendus des années scolaires révolues, conservation jusqu'à la fin de l'année scolaire (ADR-0153)",
    "UseCases::School::GrantSecondCycle" => "réparation unique lancée en console (schools:grant_second_cycle), sans acteur ; n'ajoute que les classes du second cycle (import-second-cycle-force)"
  }.freeze
  # Modules shared by use cases, not use cases: the adapter contract of the import engine, the session renewal of the
  # profile (ADR-0055), the classroom a student designates (ADR-0085 §4.2: RegisterStudent and JoinAsStudent, which
  # both inject JoinPolicy, call it).
  CONTRACTS = %w[UseCases::Catalog::Importer UseCases::Identity::SessionRenewal UseCases::Classroom::ClassroomDesignation].freeze
  REGISTRY = [ "Entities::Catalog::ImportKind.fetch(", ".authorize(actor:" ].freeze

  def use_cases
    USE_CASES_ROOT.glob("**/*.rb").to_h do |path|
      [ "UseCases::#{path.relative_path_from(USE_CASES_ROOT).sub_ext('').to_s.camelize}", path.read ]
    end.except(*CONTRACTS)
  end

  def authorized?(name, source)
    klass = name.constantize
    injected = klass.instance_method(:initialize).parameters.include?([ :keyreq, :policy ])
    injected || registered_importer?(klass) || REGISTRY.all? { source.include?(it) }
  end

  def registered_importer?(klass)
    return false unless klass.include?(UseCases::Catalog::Importer) && klass.const_defined?(:KIND, false)
    return false unless Entities::Catalog::ImportKind.valid?(klass::KIND)

    klass.const_defined?(:POLICY, false) && klass::POLICY == Entities::Catalog::ImportKind.fetch(klass::KIND).policy
  end

  test "every use case outside the named exemptions authorizes its actor" do
    offenders = use_cases.except(*EXEMPT.keys).reject { |name, source| authorized?(name, source) }.keys

    assert_empty offenders, "ni `policy:` injectée ni ImportKind#authorize (ADR-0028)"
  end

  test "every kind of the import registry names a Policies:: class" do
    Entities::Catalog::ImportKind::ALL.each_value do |definition|
      assert_match(/\APolicies::\w+::\w+Policy\z/, definition.policy.name, definition.kind)
    end
  end

  test "a use case without policy is caught" do
    stray = Class.new { def initialize(users:) = @users = users }
    Object.const_set(:StrayUseCase, stray)

    assert_not authorized?("StrayUseCase", "class StrayUseCase; end")
    assert authorized?("StrayUseCase", "kind = Entities::Catalog::ImportKind.fetch(dto.kind)\nkind.authorize(actor:)")
  ensure
    Object.send(:remove_const, :StrayUseCase)
  end

  test "an import adapter is authorized by its registry entry, with the same policy" do
    adapter = ->(kind, policy) { Class.new { include UseCases::Catalog::Importer }.tap { it.const_set(:KIND, kind); it.const_set(:POLICY, policy) } }

    assert registered_importer?(adapter.call("schools", Policies::School::ManageSchoolPolicy))
    assert_not registered_importer?(adapter.call("schools", Policies::Catalog::ManageContentPolicy))
    assert_not registered_importer?(adapter.call("inconnu", Policies::School::ManageSchoolPolicy))
    assert_not registered_importer?(Class.new { include UseCases::Catalog::Importer })
    assert_not registered_importer?(Class.new.tap { it.const_set(:KIND, "schools") })
  end
end
