FROM node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS build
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

FROM nginx:1.30.9-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce AS runtime
RUN apk add --no-cache busybox=1.37.0-r35 busybox-binsh=1.37.0-r35 ssl_client=1.37.0-r35 zlib=1.4-r0
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
