# Shared by fe-datn and cms-datn; the build context is the web repository.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
# The root scripts too: `npm run build` of fe-datn runs one of them.
COPY index.html *.js *.ts tsconfig*.json ./
COPY src ./src
COPY publi[c] ./public
ARG VITE_API_BASE_URL
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL VITE_USE_MOCK=false
RUN npm run build

FROM nginx:alpine
RUN printf 'server { listen 80; root /usr/share/nginx/html; location / { try_files $uri /index.html; } }' > /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
