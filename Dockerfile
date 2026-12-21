FROM node:26-slim AS builder

# better-sqlite3 may need a native build fallback when no prebuilt binary matches.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
RUN SESSION_SECRET=build-only-session-secret-0123456789abcdef \
  APP_URL=http://localhost:3000 \
  npm run build

FROM node:26-slim AS runner

WORKDIR /app
ENV NODE_ENV=production \
  PORT=3000 \
  HOSTNAME=0.0.0.0 \
  DATABASE_PATH=/data/site.db \
  NEXT_TELEMETRY_DISABLED=1

COPY --chown=node:node --from=builder /app/.next/standalone ./
COPY --chown=node:node --from=builder /app/.next/static ./.next/static
COPY --chown=node:node --from=builder /app/public ./public
COPY --chown=node:node --from=builder /app/drizzle ./drizzle
COPY --chown=node:node --from=builder /app/scripts/migrate.mjs /app/scripts/seed.mjs /app/scripts/admin-reset.mjs ./scripts/
COPY --chown=node:node --from=builder /app/src/seed ./src/seed
COPY --chown=node:node --from=builder /app/src/auth/password-policy.ts ./src/auth/password-policy.ts
COPY --chown=node:node --from=builder /app/package.json ./package.json

RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
