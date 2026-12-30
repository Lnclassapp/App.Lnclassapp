# syntax=docker/dockerfile:1
# check=error=true

# L'image de l'application Node, telle que js/apps/lnclass/Dockerfile la construit, plus un seul fichier : le programme de
# la répétition. Nommée à part, « lnclass-node-repetition » : le déploiement ne connaît que « lnclass-node » et ne
# peut donc pas la servir. Aucun secret n'y entre. Construite sur le VPS (deploy/hostinger/construction.yaml).
ARG NODE_VERSION=26.15.1
# Le nom local que la recette donne à js/apps/lnclass/Dockerfile.
ARG NODE_IMAGE=lnclass-node:repetition
FROM public.ecr.aws/docker/library/node:$NODE_VERSION-slim AS build
WORKDIR /lnclass
RUN npm install --global pnpm@10.28.0
COPY js js
RUN cd js && pnpm install --frozen-lockfile --ignore-scripts --filter "@lnclass/trial-rehearsal..."
RUN cd js/trial/rehearsal && pnpm run build

FROM $NODE_IMAGE
COPY --from=build /lnclass/js/trial/rehearsal/dist/rehearsal.mjs /repetition/rehearsal.mjs
CMD ["node", "/repetition/rehearsal.mjs"]
