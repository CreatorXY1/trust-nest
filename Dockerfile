FROM node:20-slim AS build

# Accept build-time arguments for Vite
# These must match the names in your Render Dashboard Environment Variables
ARG VITE_CHATBOT_API_URL
ARG VITE_API_BASE

# Set them as environment variables so 'npm run build' can see them
ENV VITE_CHATBOT_API_URL=$VITE_CHATBOT_API_URL
ENV VITE_API_BASE=$VITE_API_BASE
ENV NODE_ENV=production

WORKDIR /app

# Copy only dependency files first to leverage Docker layer caching
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

# Production Stage
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production

# Copy only what is needed to run the server
COPY --from=build /app/package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.cjs ./
COPY --from=build /app/backend ./backend
# Release controls (S6-03): server.cjs loads the frozen release manifest and hashes the
# referenced migration artifacts during verify-only startup. These must be present in the
# image even though they are never executed at runtime (verify mode is read-only; the
# artifact .sql files are only used for SHA-256 checksum comparison).
COPY --from=build /app/scripts/release/release-manifest.cjs ./scripts/release/release-manifest.cjs
COPY --from=build /app/scripts/migrations ./scripts/migrations
COPY --from=build /app/scripts/production-smoke.cjs ./scripts/production-smoke.cjs

EXPOSE 4000
HEALTHCHECK --interval=5s --timeout=5s --start-period=10s --retries=12 CMD node -e "fetch('http://127.0.0.1:4000/api/health').then((response) => { if (!response.ok) process.exit(1); }).catch(() => process.exit(1))"
CMD ["node", "server.cjs"]
