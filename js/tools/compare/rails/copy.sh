#!/bin/bash
# Copie le Rails du dépôt dans $REF/rails, avec les fichiers compilés du banc d'essai et les réglages du comparateur.
set -euo pipefail
. "$(dirname "$0")/env.sh"
mkdir -p "$REF/rails" "$REF/bundle"; cd "$REF/rails"
rm -rf app config db lib vendor bin script leçons test public
for dir in app config db lib vendor bin script leçons public; do cp -a "$REPO/$dir" .; done
mkdir -p test/support test/fixtures; cp -a "$REPO/test/support/factories" test/support/; cp -a "$REPO/test/fixtures/files" test/fixtures/
cp "$REPO"/{Gemfile,Gemfile.lock,config.ru,Rakefile} .
mkdir -p tmp log storage app/assets/builds; cp -a "$BENCH/rails/app/assets/builds/." app/assets/builds/; cp -a "$BENCH/rails/public/assets" public/
cp "$REPO/js/tools/compare/rails/zz_reference.rb" config/initializers/; cp "$REPO/js/tools/compare/rails/puma.rb" config/puma.rb
