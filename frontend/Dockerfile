# syntax=docker/dockerfile:1
#
# Sin montajes de cache a proposito: el builder de ACR Tasks no es
# BuildKit, y `RUN --mount=type=cache` lo revienta con un error que
# no menciona a ACR. La cache de capas entre construcciones sigue
# funcionando; lo que se pierde es compartir el cache de paquetes.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# La URL de la API se resuelve en el servidor, no en el navegador, asi que no
# hace falta hornearla aqui: entra como variable de entorno al arrancar.
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000

# `standalone` trae el servidor con sus dependencias resueltas; lo estatico y
# lo publico van aparte porque el empaquetado no los incluye.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public

# node:alpine ya trae el usuario `node`; nada aqui necesita root.
USER node
EXPOSE 3000
CMD ["node", "server.js"]
