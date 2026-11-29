FROM node:24-alpine AS manifests
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

FROM manifests AS build
RUN npm ci --workspace @civicsignal/api --include-workspace-root=false
COPY apps/api apps/api
RUN npm run build --workspace @civicsignal/api

FROM manifests AS prod-deps
ENV NODE_ENV=production
RUN npm ci --workspace @civicsignal/api --include-workspace-root=false --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /workspace/node_modules ./node_modules
COPY --from=build /workspace/apps/api/package.json ./package.json
COPY --from=build /workspace/apps/api/dist ./dist
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
