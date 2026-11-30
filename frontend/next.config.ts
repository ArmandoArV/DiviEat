import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,

  // Empaqueta el servidor con solo las dependencias que de verdad usa, en vez
  // de copiar node_modules entero a la imagen.
  output: "standalone",

  // Probar desde el telefono significa entrar por un tunel, y el servidor de
  // desarrollo rechaza lo que venga de un origen que no reconoce. El rechazo
  // sale como algo que el tunel no sabe interpretar, asi que en los logs
  // parece que el origen esta caido cuando en realidad esta diciendo que no.
  allowedDevOrigins: ["*.trycloudflare.com", "*.ngrok-free.app", "*.loca.lt"],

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
