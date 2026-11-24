import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,

  // La API se sirve bajo el mismo origen que la app.
  //
  // Desde un telefono, `localhost` es el telefono: apuntar el navegador a la
  // API por IP obliga a exponer dos origenes, a abrir CORS, y a tunelizar dos
  // puertos para probar por HTTPS. Reenviando desde el servidor de Next hay
  // un solo origen, el navegador nunca hace peticiones cruzadas, y un solo
  // tunel cubre todo.
  async rewrites() {
    const api = process.env.API_URL ?? "http://127.0.0.1:8090";
    return [{ source: "/api/:ruta*", destination: `${api}/:ruta*` }];
  },
};

export default nextConfig;
