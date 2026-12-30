# syntax=docker/dockerfile:1
# check=error=true

# L'application TypeScript pour la production (deploy/hostinger/compose.yaml, services « node » et « node-role »).
# GitHub la construit et la publie sous le SHA du commit (.github/workflows/deploiement.yml) ; aucun secret n'y entre.
# À la main, depuis la racine du dépôt : docker build -f js/apps/lnclass/Dockerfile -t lnclass-node .
# L'arbre du dépôt est gardé tel quel : le serveur lit config/schemas, db/seeds/data et les leçons à leur place de Rails.
# NODE_VERSION : la même que js/.node-version. L'image vient du miroir d'AWS, comme celle de Rails.
ARG NODE_VERSION=26.15.1
FROM public.ecr.aws/docker/library/node:$NODE_VERSION-slim AS base
WORKDIR /lnclass

FROM base AS packages
RUN npm install --global pnpm@10.28.0
COPY js js

FROM packages AS build
RUN cd js && pnpm install --frozen-lockfile --ignore-scripts --filter "@lnclass/app..."
COPY . .
RUN cd js/apps/lnclass && pnpm exec vite build && node deploy/prepare/download-lessons.ts

FROM packages AS runtime
RUN cd js && pnpm install --prod --frozen-lockfile --ignore-scripts --filter "@lnclass/app..."

FROM base
LABEL org.opencontainers.image.source="https://github.com/Lnclassapp/App.Lnclassapp"
COPY --from=runtime /lnclass/js js
COPY config/schemas config/schemas
COPY db/seeds/data/drenas.yml db/seeds/data/drenas.yml
COPY --from=build /lnclass/docs/contenus docs/contenus
COPY --from=build /lnclass/js/apps/lnclass/dist js/apps/lnclass/dist

# Le volume du mot de passe prend ce propriétaire à sa création ; 1000 est aussi l'utilisateur de Rails, maître de /storage.
RUN install -d -o node -g node -m 700 /node-secrets
USER 1000:1000
WORKDIR /lnclass/js/apps/lnclass
ENV NODE_ENV=production PORT=8080 ACTIVE_STORAGE_SERVICE=local STORAGE_ROOT=/storage JOBS_ENABLED=true
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=8s --start-period=60s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/up').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["sh", "-ec", "export DATABASE_URL=\"postgresql://lnclass_js:$(cat /node-secrets/password)@db:5432/lnclass_production\"; exec node src/server/main.ts"]
