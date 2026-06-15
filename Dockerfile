# ─── Build stage ───
FROM node:22-alpine AS builder

# Install build tools for native modules (argon2, better-sqlite3)
RUN apk add --no-cache python3 make g++

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Copy workspace config and package.json files
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY shared/package.json ./shared/
COPY frontend/package.json ./frontend/
COPY backend/package.json ./backend/

# Install all dependencies
RUN pnpm install --frozen-lockfile

# Copy source code
COPY shared/ ./shared/
COPY frontend/ ./frontend/
COPY backend/ ./backend/

# Build frontend (tsc + vite build)
RUN pnpm --filter frontend build

# Build backend (tsc)
RUN pnpm --filter backend build

# Prune devDependencies to keep only production dependencies
RUN pnpm prune --prod

# ─── Production stage ───
FROM node:22-alpine AS production

RUN apk add --no-cache wget

WORKDIR /app

# Copy workspace config
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY shared/package.json ./shared/
COPY frontend/package.json ./frontend/
COPY backend/package.json ./backend/

# Copy pruned node_modules from builder (production deps only, native modules already compiled)
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/shared/node_modules ./shared/node_modules
COPY --from=builder /app/frontend/node_modules ./frontend/node_modules
COPY --from=builder /app/backend/node_modules ./backend/node_modules

# Copy shared source (needed for runtime)
COPY shared/ ./shared/

# Copy built frontend
COPY --from=builder /app/frontend/dist ./frontend/dist

# Copy built backend
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/migrations ./backend/migrations

# Create data directory for SQLite, add non-root user
RUN mkdir -p /app/backend/db && \
    addgroup -S arcane && adduser -S arcane -G arcane && \
    chown -R arcane:arcane /app

USER arcane

# Environment defaults
ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_URL=/app/backend/db/arcane.db

EXPOSE 3000

WORKDIR /app/backend

CMD ["node", "dist/index.js"]
