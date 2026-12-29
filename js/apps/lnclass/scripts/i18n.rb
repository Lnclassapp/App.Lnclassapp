# Lit les textes de Rails (config/locales/**/*.fr.yml et rails-i18n), puis les écarts voulus de l'application
# (apps/lnclass/locales, mêmes chemins, qui l'emportent), et rend un JSON : { files: { chemin => arbre }, tree: arbre complet }.
require "yaml"
require "json"

ROOT = File.expand_path("../../../..", __dir__)
LOCALES = File.join(ROOT, "config/locales")
OVERRIDES = File.expand_path("../locales", __dir__)

def merge(left, right) = left.merge(right) { |_, a, b| a.is_a?(Hash) && b.is_a?(Hash) ? merge(a, b) : b }
def load_fr(path) = YAML.load_file(path, aliases: true).fetch("fr")

gem_dir = Dir.glob([ *Gem.path, *ENV["RAILS_GEMS"].to_s.split(":") ].map { "#{_1}/gems/rails-i18n-8*" }).last ||
          abort("rails-i18n introuvable : lancer avec les gems de Rails, ou RAILS_GEMS=<dossier qui contient gems/>")

def load_dir(dir) = Dir[File.join(dir, "**/*.fr.yml")].sort.to_h { |path| [ path.delete_prefix("#{dir}/").delete_suffix(".fr.yml"), load_fr(path) ] }

files = merge(load_dir(LOCALES), load_dir(OVERRIDES))
puts JSON.generate(files:, tree: files.values.reduce(load_fr("#{gem_dir}/rails/locale/fr.yml")) { |tree, file| merge(tree, file) })
