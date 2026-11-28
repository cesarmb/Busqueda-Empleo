# Imagen del portal (research R13): Node LTS, código compilado, usuario sin privilegios y volumen para SQLite.
# OCC se lee sin navegador (no hizo falta la excepción de FR-024a), así que la imagen no lleva Chromium.

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.base.json tsconfig.json tsconfig.client.json ./
COPY src ./src
RUN npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/data/job-search.sqlite
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY public ./public
COPY --from=build /app/public/js ./public/js
RUN mkdir -p /data && chown node:node /data
# El script deja /data al usuario node y corre el sitio como node, también cuando el volumen llega como root.
COPY --chmod=755 deploy/entrypoint.sh /usr/local/bin/entrypoint.sh
VOLUME ["/data"]
EXPOSE 3000
# Detrás de Caddy el sitio exige HTTPS; la prueba de salud se presenta como si viniera por HTTPS.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/login',{headers:{'x-forwarded-proto':'https'}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "dist/src/main.js"]
