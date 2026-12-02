# One image holds every service; the container's command picks which one runs. The gateway also
# serves the web app's production build from /app/web (WEB_DIR).

# The web app. It builds to static files, so the platform doesn't matter: build it natively.
# Types and lint are checked in CI; here it's only the Vite build.
FROM --platform=$BUILDPLATFORM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npx vite build

# Go 1.26 to match CI (the fast JSON library falls back to the standard one on 1.27).
FROM --platform=$BUILDPLATFORM golang:1.26 AS build
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/...

# No shell or package manager in the final image: less to patch, less for an attacker to use.
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/ /app/
COPY --from=web /web/dist/ /app/web/
USER nonroot
