FROM golang:1.24.8-alpine@sha256:3d78beb141d98f42337f1252ecf2a5f20374109929a4c3f6817f9e4179cc0ae5 AS build
WORKDIR /source
ADD --checksum=sha256:29db22500374169a43951c7cef09daf19e7291ea5ba00ac10f321371b0a35b32 https://codeload.github.com/minio/mc/tar.gz/refs/tags/RELEASE.2025-08-13T08-35-41Z /tmp/mc.tar.gz
RUN tar xzf /tmp/mc.tar.gz --strip-components=1 && \
    CGO_ENABLED=0 GOMEMLIMIT=1GiB go build -mod=readonly -p 2 -trimpath -ldflags="-s -w" -o /mc . && \
    cp LICENSE /MC-LICENSE

FROM alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f
LABEL org.opencontainers.image.source="https://github.com/minio/mc" \
      org.opencontainers.image.revision="d6541ea280b73a834b64d4097e21f2be77676104" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
COPY --from=build /mc /usr/local/bin/mc
COPY --from=build /MC-LICENSE /usr/share/licenses/mc/LICENSE
COPY setup.sh /usr/local/bin/setup-news-bucket
ENV HOME=/tmp
USER 10001:10001
ENTRYPOINT ["/bin/sh", "/usr/local/bin/setup-news-bucket"]
