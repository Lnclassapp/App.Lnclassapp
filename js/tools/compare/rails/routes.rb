# Les routes de l'application en JSON : { method, path, name, controller, action }, dans l'ordre où Rails les essaie.
routes = Rails.application.routes.routes.filter_map do |route|
  next if route.internal || route.defaults[:controller].nil? || route.verb.blank?

  route.verb.split("|").map do |method|
    { method:, path: route.path.spec.to_s.sub("(.:format)", ""), name: route.name, controller: route.defaults[:controller], action: route.defaults[:action] }
  end
end
File.write(ARGV[0], JSON.pretty_generate(routes.flatten))
