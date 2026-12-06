# Build from the repo root (the workspace shares one package-lock.json):
#   docker build -f apps/web/Dockerfile -t tgd-web .

# Stage 1: build the static React app
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
# Install only what the web app needs (plus root tooling), from the lockfile
RUN npm ci --workspace @tgd/web
COPY apps/web apps/web
RUN npm run build --workspace @tgd/web

# Stage 2: serve it with nginx (non-root image, listens on 8080 as Cloud Run expects)
FROM nginxinc/nginx-unprivileged:1.27-alpine
# Rendered at startup with the API_ORIGIN environment variable (see the template).
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
