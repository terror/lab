FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS source

WORKDIR /app

COPY . .

FROM source AS build

RUN bun install --frozen-lockfile && bun run build

FROM source AS dependencies

RUN bun install --frozen-lockfile --omit=dev --omit=peer --filter @lab/db --filter @lab/server

FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8

RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-client-17 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=dependencies /app/node_modules node_modules
COPY --from=dependencies /app/apps/server/node_modules apps/server/node_modules
COPY --from=dependencies /app/packages/db packages/db
COPY --from=build /app/apps/cli/dist apps/cli/dist
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist

RUN chmod +x apps/cli/dist/main.js && ln -s /app/apps/cli/dist/main.js /usr/local/bin/lab

ENV NODE_ENV=production
ENV LAB_HOST=0.0.0.0
ENV LAB_STORAGE_PATH=/data/lab.sqlite

ARG LAB_COMMIT=development
ENV RAILWAY_GIT_COMMIT_SHA=$LAB_COMMIT

EXPOSE 3000

CMD ["sh", "-c", "lab backup --before-update && bun packages/db/src/migrate.ts && exec bun apps/server/dist/server.js"]
