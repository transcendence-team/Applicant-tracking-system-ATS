# Stage 1: install dependencies, generate Prisma client, compile TS, and strip dev bloat
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY --from=ats_schema . /ats-schema
COPY tsconfig.json tsconfig.build.json prisma.config.ts ./
COPY scripts ./scripts
COPY src ./src

ENV ATS_SCHEMA_PATH=/ats-schema/schema.prisma
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run prisma:generate \
    && cp /ats-schema/seed.ts prisma/seed.ts \
    && npx tsc -p tsconfig.build.json \
    && rm -rf \
        node_modules/@types \
        node_modules/typescript \
        node_modules/tsx \
        node_modules/socket.io-client \
        node_modules/@prisma/studio-core \
        node_modules/@prisma/dev \
        node_modules/@electric-sql \
        node_modules/react-dom \
        node_modules/@prisma/client/runtime/*mysql* \
        node_modules/@prisma/client/runtime/*sqlite* \
        node_modules/@prisma/client/runtime/*sqlserver* \
        node_modules/@prisma/client/runtime/*cockroachdb*

# Stage 2: minimal Alpine runtime (shares node:20-alpine base with frontend)
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    ATS_SCHEMA_PATH=/ats-schema/schema.prisma

RUN mkdir -p /resume-uploads && chown node:node /resume-uploads

COPY --from=ats_schema . /ats-schema
COPY package.json prisma.config.ts ./
COPY --from=builder /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

USER node

EXPOSE 3000

CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/prisma/seed.js && exec node dist/src/server.js"]
