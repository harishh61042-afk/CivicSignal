FROM node:24-alpine AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
RUN npm ci --workspace @civicsignal/web --include-workspace-root=false
COPY apps/web apps/web
ARG VITE_API_URL=http://localhost:3000/api/v1
ARG VITE_MAP_STYLE_URL=
ENV VITE_API_URL=$VITE_API_URL VITE_MAP_STYLE_URL=$VITE_MAP_STYLE_URL
RUN npm run build --workspace @civicsignal/web

FROM nginx:1.29-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
EXPOSE 80
