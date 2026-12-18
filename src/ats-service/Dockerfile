# Stage 1: Install dependencies, generate Prisma client, compile TypeScript, and strip dev-only packages
FROM node:20-alpine AS builder

WORKDIR /app

# Install all dependencies (including devDependencies needed for tsc and prisma generate)
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

# Copy shared Prisma schema context and TypeScript source
COPY --from=ats_schema . /ats-schema
COPY tsconfig.json tsconfig.build.json prisma.config.ts ./
COPY scripts ./scripts
COPY src ./src

# Generate Prisma client, copy seed script, compile TS -> JS, and remove build-only packages
ENV ATS_SCHEMA_PATH=/ats-schema/schema.prisma
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run prisma:generate \
    && cp /ats-schema/seed.ts prisma/seed.ts \
    && npx tsc -p tsconfig.build.json \
    && npm uninstall --no-save \
        tsx \
        socket.io-client \
        @types/cors \
        @types/express \
        @types/jsonwebtoken \
        @types/multer \
        @types/node \
        @types/pg

# Stage 2: Minimal Alpine production runtime (shares node:20-alpine base with frontend)
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    ATS_SCHEMA_PATH=/ats-schema/schema.prisma

# Pre-create upload mount point owned by non-root `node` user
RUN mkdir -p /resume-uploads && chown node:node /resume-uploads

# Copy runtime schema, migrations, compiled JS, and production node_modules
COPY --from=ats_schema --chown=node:node . /ats-schema
COPY --chown=node:node package.json prisma.config.ts ./
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist

USER node

EXPOSE 3000

# Run pending DB migrations, seed initial data, replace shell with Node -PID 1-
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/prisma/seed.js && exec node dist/src/server.js"]