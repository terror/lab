FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8

WORKDIR /app

COPY . .

RUN bun install --frozen-lockfile && bun run build

ENV NODE_ENV=production
ENV LAB_HOST=0.0.0.0
ENV LAB_STORAGE_PATH=/data/lab.sqlite

EXPOSE 3000

CMD ["sh", "-c", "bun run db:migrate && exec bun apps/server/dist/server.js"]
