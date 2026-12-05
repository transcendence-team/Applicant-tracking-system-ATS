# Stage 1: generate Prisma client and compile TypeScript (no tests)
FROM node:22-slim AS builder

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY --from=ats_schema . /ats-schema
COPY tsconfig.json tsconfig.build.json prisma.config.ts ./
COPY scripts ./scripts
COPY src ./src

ENV ATS_SCHEMA_PATH=/ats-schema/schema.prisma
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run prisma:generate \
    && cp /ats-schema/seed.ts prisma/seed.ts \
    && npx tsc -p tsconfig.build.json

# Stage 2: minimal production runtime (no tsx, typescript, @types, or tests)
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production \
    ATS_SCHEMA_PATH=/ats-schema/schema.prisma

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev \
    && npm install --no-save prisma@7.10.0

COPY --from=ats_schema . /ats-schema
COPY --from=builder /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/dist ./dist

RUN mkdir -p /resume-uploads \
    && chown -R node:node /app /resume-uploads

USER node

EXPOSE 3000

CMD ["sh", "-c", "npx --no-install prisma migrate deploy && node dist/prisma/seed.js && exec node dist/src/server.js"]
