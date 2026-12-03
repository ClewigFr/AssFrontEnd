# syntax=docker/dockerfile:1
# Layers go from what changes least to what changes most, so a change only rebuilds from
# its own layer down: a source edit reuses node_modules, a dependency bump reuses the
# base images, and editing tests, docs, CI or nginx.conf never reruns the build.

# The built site is plain files, so it's built on the build machine's platform
# and served by nginx (a few MB of RAM) on the target one (arm64 for the Raspberry Pi).
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /src
# Dependencies: only the manifests, so this layer survives every source change.
# The npm cache mount makes a lockfile change download only what changed.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
# Only what the build reads (not tests, e2e, docs, CI or nginx.conf)
COPY vite.config.js index.html ./
COPY build build
COPY en en
COPY public public
COPY src src
# Build settings last: changing SITE_URL rebuilds the site, not the dependencies.
# The API address is required; the dashboard's public address is optional
# (canonical links, link previews, sitemap.xml).
ARG BACKEND_URL
ARG SITE_URL
RUN test -n "$BACKEND_URL" || (echo 'Set --build-arg BACKEND_URL=https://api.example.com' && exit 1); \
    BACKEND_URL=$BACKEND_URL SITE_URL=$SITE_URL npm run build

# Unprivileged image: nginx runs as user 101, not root. It still listens on 80
# (Docker lets non-root processes bind low ports inside the container), so the
# Compose port mapping and the Cloudflare tunnel's dashboard:80 stay unchanged.
FROM nginxinc/nginx-unprivileged:1.29-alpine
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
# The CSP only lets the page call the API it was built for
ARG BACKEND_URL
USER root
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN sed -i "s|__BACKEND_URL__|${BACKEND_URL%/}|" /etc/nginx/conf.d/default.conf
# The site last: it changes with every commit, so it's the only layer most pushes ship
COPY --from=build /src/dist /usr/share/nginx/html
USER 101
