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

EXPOSE 4000
CMD ["node", "server.cjs"]
