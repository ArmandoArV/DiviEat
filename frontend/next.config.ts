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

};

export default nextConfig;
