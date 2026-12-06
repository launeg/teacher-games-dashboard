# Build from the repo root (the workspace shares one package-lock.json):
#   docker build -f apps/api/Dockerfile --build-arg APP_VERSION=$(git rev-parse HEAD) -t tgd-api .

# Stage 1: bundle the API and its dependencies into one file
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @tgd/api
COPY apps/api apps/api
RUN npm run build --workspace @tgd/api

# Stage 2: run it on a minimal image: Node and nothing else (no shell, no package manager),
# as a non-root user. The bundle needs no node_modules.
FROM gcr.io/distroless/nodejs22-debian12:nonroot
WORKDIR /app
COPY --from=build /repo/apps/api/dist ./dist
# SQL migrations, applied by the API at startup (src/db/migrate.ts).
COPY --from=build /repo/apps/api/drizzle ./drizzle
ARG APP_VERSION=unknown
ENV APP_VERSION=$APP_VERSION \
    NODE_ENV=production \
    PORT=8080
EXPOSE 8080
CMD ["--enable-source-maps", "dist/server.js"]
