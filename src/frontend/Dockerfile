# Shared source and dependencies for development and production builds
FROM node:20-alpine AS development

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

# Install exact dependencies from lockfile with BuildKit npm cache
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY . .
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]

FROM development AS builder
RUN npm run build

# Minimal production runner (shares node:20-alpine base with ats-api)
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

RUN addgroup -S nodejs \
    && adduser -S -G nodejs -H nextjs

# Copy traced standalone server, static chunks, and public assets with non-root ownership
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]