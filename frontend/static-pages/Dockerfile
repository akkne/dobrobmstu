FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY admin/package.json admin/
COPY static-pages/package.json static-pages/
RUN npm ci --no-fund --no-audit
COPY admin/ admin/
COPY static-pages/ static-pages/
ARG PORTAL_API_ORIGIN=http://api-gateway:8080
ENV PORTAL_API_ORIGIN=$PORTAL_API_ORIGIN NEXT_TELEMETRY_DISABLED=1
RUN npm run build --workspace @potok/portal

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/static-pages/.next/standalone ./
COPY --from=build --chown=node:node /app/static-pages/.next/static ./static-pages/.next/static
COPY --from=build --chown=node:node /app/static-pages/public ./static-pages/public
USER node
EXPOSE 3000
CMD ["node", "static-pages/server.js"]
