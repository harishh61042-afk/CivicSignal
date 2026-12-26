FROM node:24-alpine AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/api/package.json backend/api/package.json
RUN npm ci --workspace @civicsignal/web --include-workspace-root=false
COPY frontend frontend
ARG VITE_API_URL=http://localhost:3000/api/v1
ARG VITE_MAP_STYLE_URL=
ENV VITE_API_URL=$VITE_API_URL VITE_MAP_STYLE_URL=$VITE_MAP_STYLE_URL
RUN npm run build --workspace @civicsignal/web

FROM nginx:1.29-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/frontend/dist /usr/share/nginx/html
EXPOSE 80
