# The Ochno game server. Built from the repository root so it can use the shared packages:
#   docker build -t ochno-server .
FROM node:22-slim AS deps
WORKDIR /app
RUN corepack enable
# Workspace manifests first, so dependencies are cached until one of them changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/mobile/package.json apps/mobile/
COPY packages/engine/package.json packages/engine/
COPY packages/protocol/package.json packages/protocol/
COPY packages/ludo/package.json packages/ludo/
COPY packages/dominoes/package.json packages/dominoes/
COPY packages/fight/package.json packages/fight/
RUN pnpm install --frozen-lockfile --prod --filter "@ochno/server..."

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=2567
COPY --from=deps /app/node_modules ./node_modules
# pnpm links the workspace packages (@ochno/protocol, @ochno/engine) from each package's own
# node_modules, so those come along too; the sources below fill in the rest.
COPY --from=deps /app/apps/server/node_modules ./apps/server/node_modules
COPY --from=deps /app/packages ./packages
COPY package.json pnpm-workspace.yaml ./
COPY packages/engine packages/engine
COPY packages/protocol packages/protocol
COPY packages/ludo packages/ludo
COPY packages/dominoes packages/dominoes
COPY packages/fight packages/fight
COPY apps/server/package.json apps/server/
COPY apps/server/src apps/server/src
COPY apps/server/tsconfig.json apps/server/
COPY tsconfig.base.json ./
# Release name for error reports, e.g. the git commit (set by the deploy).
ARG RELEASE=unknown
ENV RELEASE=$RELEASE
USER node
EXPOSE 2567
WORKDIR /app/apps/server
CMD ["node", "--import", "tsx", "src/index.ts"]
