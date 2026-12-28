# Réglages du Rails de référence. Clés et mots de passe fictifs : base locale seulement.
SCRATCH=${LNCLASS_SCRATCH:-/tmp/claude-0/s/990960632633/scratchpad}
BENCH=$SCRATCH/bench
export REF=${LNCLASS_REF:-$SCRATCH/ref}
export REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)
unset GEM_HOME GEM_PATH RBENV_VERSION
export PATH=$BENCH/ruby/bin:$PATH LANG=C.UTF-8 LC_ALL=C.UTF-8 TZ=UTC
export BUNDLE_PATH=$BENCH/gems BUNDLE_WITHOUT=development:test BUNDLE_APP_CONFIG=$REF/bundle BUNDLE_GEMFILE=$REF/rails/Gemfile
export RAILS_ENV=production RAILS_LOG_LEVEL=${RAILS_LOG_LEVEL:-warn} RAILS_MAX_THREADS=3
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=dev-rails PGPASSWORD=dev-rails
export no_proxy=localhost,127.0.0.1,::1 NO_PROXY=localhost,127.0.0.1,::1
# Le reste (instant figé, clés, drapeaux) est partagé avec Node : settings.env.
set -a; . "$(dirname "${BASH_SOURCE[0]}")/../settings.env"; set +a
