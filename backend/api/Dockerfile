FROM node:24-alpine AS manifests
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY backend/api/package.json backend/api/package.json
COPY frontend/package.json frontend/package.json

FROM manifests AS build
RUN npm ci --workspace @civicsignal/api --include-workspace-root=false
COPY backend/api backend/api
RUN npm run build --workspace @civicsignal/api

FROM manifests AS prod-deps
ENV NODE_ENV=production
RUN npm ci --workspace @civicsignal/api --include-workspace-root=false --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /workspace/node_modules ./node_modules
COPY --from=build /workspace/backend/api/package.json ./package.json
COPY --from=build /workspace/backend/api/dist ./dist
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
