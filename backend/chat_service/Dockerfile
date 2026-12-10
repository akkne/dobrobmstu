FROM golang:1.26.12-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY src/ ./src/
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/chat-service ./src

FROM alpine:3.22
RUN apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=build /out/chat-service ./chat-service
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/app/chat-service"]
