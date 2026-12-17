FROM node:24.22.1-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV VITE_API_BASE_URL=/api/v1
ENV VITE_USE_MOCKS=false
ARG VITE_AI_DISCOVERY_ENABLED=false
ENV VITE_AI_DISCOVERY_ENABLED=${VITE_AI_DISCOVERY_ENABLED}
ARG VITE_AI_SEARCH_ENABLED=false
ARG VITE_AI_FOR_YOU_ENABLED=true
RUN npm run build

FROM nginx:1.30.8-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
