require "test_helper"

# Chantier mp-fiches-invitees, lot 0 (ADR-0152 « Adresse de publication ») : test de garde. Chaque premier segment d'une
# route de l'application est un chemin réservé : aucune adresse courte ne peut le prendre. Ajouter une route à un nouveau
# premier segment fait échouer ce test tant qu'on ne l'ajoute pas à RevisionShortPath::RESERVED ; avant, vérifier par une
# requête qu'aucune adresse courte publiée ne l'utilise déjà (ce test ne lit pas la base de production).
class RevisionCampaignRoutesTest < ActionDispatch::IntegrationTest
  def first_segments
    Rails.application.routes.routes.filter_map do |route|
      segment = route.path.spec.to_s.split("/")[1].to_s.sub(/\(.*\z/, "")
      segment unless segment.empty? || segment.start_with?(":", "*")
    end.uniq
  end

  test "every first segment of a route is a reserved path" do
    missing = first_segments.select { Entities::Catalog::RevisionShortPath.normalize(it).match?(Entities::Catalog::RevisionShortPath::FORMAT) }
                            .reject { Entities::Catalog::RevisionShortPath::RESERVED.include?(it) }

    assert_empty missing, "Premier segment de route absent de RevisionShortPath::RESERVED : #{missing.join(', ')}"
  end

  test "every folder served from public/ is a reserved path" do
    folders = Dir.children(Rails.public_path).select { File.directory?(Rails.public_path.join(it)) }

    assert_empty folders.reject { Entities::Catalog::RevisionShortPath::RESERVED.include?(it) }
  end

  # Seules les routes des moteurs du framework (turbo-rails, /rails/…) viennent après : leur premier segment est réservé, aucune
  # adresse courte ne peut les prendre, et la contrainte de l'alias laisse passer un chemin absent de la base.
  test "the root short path is the last route of the application, so an application route always wins" do
    routes = Rails.application.routes.routes.to_a
    alias_index = routes.index { it.path.spec.to_s == "/:short_path" }
    assert_equal "catalog/revision_campaigns", routes[alias_index].defaults[:controller]
    after = routes[(alias_index + 1)..].map { it.path.spec.to_s.split("/")[1].to_s.sub(/\(.*\z/, "") }.uniq
    assert_empty after.reject { Entities::Catalog::RevisionShortPath::RESERVED.include?(it) }
    assert_routing "/r/r1", controller: "catalog/revision_campaigns", action: "show", short_path: "r1"
    assert_routing "/r/r1/groupe", controller: "catalog/revision_campaign_groups", action: "show", short_path: "r1"
  end

  test "the root short path never recognizes a reserved path, whatever its case" do
    %w[/login /LOGIN /classroom-codes /teams /r].each do |path|
      request = ActionDispatch::Request.new(Rack::MockRequest.env_for(path))
      Rails.application.routes.router.recognize(request) do |route, _|
        assert_not_equal "/:short_path", route.path.spec.to_s, path
      end
    end
  end
end
