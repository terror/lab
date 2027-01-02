FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS source

WORKDIR /app

COPY . .

FROM source AS build

RUN bun install --frozen-lockfile --filter '!@lab/extension' --filter '!@lab/mobile'

ARG RAILWAY_GIT_COMMIT_SHA
ARG SENTRY_AUTH_TOKEN
ARG SENTRY_ORG
ARG SENTRY_PROJECT

RUN bun run build

FROM source AS dependencies

RUN bun install --frozen-lockfile --omit=dev --omit=peer --filter @lab/db --filter @lab/server

FROM node:26-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS computer

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    chromium-headless-shell \
    curl \
    file \
    fonts-crosextra-caladea \
    fonts-crosextra-carlito \
    fonts-dejavu-core \
    fonts-liberation \
    fonts-noto-cjk \
    fonts-noto-color-emoji \
    fonts-noto-core \
    git \
    imagemagick \
    jq \
    less \
    libreoffice-calc-nogui \
    libreoffice-impress-nogui \
    libreoffice-writer-nogui \
    ocrmypdf \
    pandoc \
    poppler-utils \
    procps \
    python-is-python3 \
    python3 \
    python3-bs4 \
    python3-docx \
    python3-matplotlib \
    python3-numpy \
    python3-openpyxl \
    python3-pandas \
    python3-pip \
    python3-pymupdf \
    python3-pypdf \
    python3-reportlab \
    python3-requests \
    python3-seaborn \
    python3-venv \
    python3-xlsxwriter \
    python3-yaml \
    qpdf \
    ripgrep \
    rsync \
    sqlite3 \
    unzip \
    weasyprint \
    wget \
    xz-utils \
    zip \
  && pip install --break-system-packages --no-cache-dir \
    pdfplumber==0.11.11 \
    python-pptx==1.0.2 \
  && npm install --global --no-audit --no-fund playwright-core@1.66.1 \
  && rm -rf /var/lib/apt/lists/* /home/node /root/.npm

COPY --from=source /usr/local/bin/bun /usr/local/bin/bun
COPY --from=build /app/apps/computer/dist /opt/lab
COPY apps/computer/image/matplotlibrc /etc/matplotlibrc
COPY apps/computer/image/apt apps/computer/image/apt-get apps/computer/image/sudo /usr/local/bin/

RUN mkdir --mode 700 /run/computer

CMD ["bun", "/opt/lab/main.js"]

FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8

RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-client-17 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=dependencies /app/node_modules node_modules
COPY --from=dependencies /app/apps/server/node_modules apps/server/node_modules
COPY --from=dependencies /app/packages/db packages/db
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist

RUN chmod +x apps/server/dist/terminal.js && ln -s /app/apps/server/dist/terminal.js /usr/local/bin/lab

ENV NODE_ENV=production
ENV LAB_HOST=0.0.0.0
ENV LAB_STORAGE_PATH=/data/lab.sqlite

ARG LAB_COMMIT=development
ENV RAILWAY_GIT_COMMIT_SHA=$LAB_COMMIT

EXPOSE 3000

CMD ["sh", "-c", "lab backup --before-update && bun packages/db/src/migrate.ts && exec bun apps/server/dist/server.js"]
