# Watcher + Medic image. No keys or passwords are baked in: mount a gnokey
# keybase at /keys read-write (gnokey takes a LOCK file) holding ONLY the
# reporter and lab keys (onyx-watcher, onyx-lab), never the namespace keys
# or mnemonics, and give the password through WATCHER_PASSWORD_FILE (a
# mounted secret). State (cursor, Medic queue) lives in the /state volume.
#   docker build -t antibody-watcher watcher/
#   docker run -v /path/to/watcher-keys:/keys -v antibody-state:/state \
#     -e WATCHER_PASSWORD_FILE=/keys/onyx-password -e ANTHROPIC_API_KEY \
#     -e WATCHER_ORIGINS=https://<app>.vercel.app -p 8787:8787 antibody-watcher
FROM golang:1.25-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/watcher ./cmd/watcher

FROM alpine:3.22
RUN apk add --no-cache ca-certificates && adduser -D -u 10001 watcher && mkdir /state && chown watcher /state
COPY --from=build /out/watcher /usr/local/bin/watcher
COPY config /etc/antibody
USER watcher
ENV WATCHER_LISTEN=0.0.0.0:8787 WATCHER_KEY_HOME=/keys WATCHER_STATE_DIR=/state
VOLUME /state
EXPOSE 8787
ENTRYPOINT ["watcher", "-config", "/etc/antibody/onyx.yaml"]
