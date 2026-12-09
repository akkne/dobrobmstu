FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends janus ca-certificates && rm -rf /var/lib/apt/lists/*
RUN sed -i 's/admin_http = false/admin_http = true/' /etc/janus/janus.transport.http.jcfg
COPY --chmod=755 janus-entrypoint.sh /usr/local/bin/lecture-janus
ENTRYPOINT ["/usr/local/bin/lecture-janus"]
