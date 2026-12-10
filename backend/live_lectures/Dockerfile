FROM golang:1.26.12-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY src/ ./src/
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/live-lectures ./src

FROM alpine:3.22
RUN apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=build /out/live-lectures ./live-lectures
USER 65532:65532
EXPOSE 8080
EXPOSE 8444/udp
ENTRYPOINT ["/app/live-lectures"]
