/**
 * Proxy a la API, resuelto en cada petición.
 *
 * Antes esto era un `rewrite` en `next.config.ts`, y no funcionaba
 * desplegado: Next resuelve los rewrites **al construir** y hornea el destino
 * en el manifiesto de rutas, así que `API_URL` en tiempo de ejecución nunca
 * se leía y todo iba al valor de respaldo. Dentro del contenedor ese valor no
 * es nada, y el síntoma era un 500 que no mencionaba ni la URL ni el rewrite.
 *
 * Un route handler corre por petición, así que la misma imagen sirve en
 * cualquier entorno: local, Azure, o donde apunte la variable.
 */
import { NextRequest } from "next/server";

// Sin `export const dynamic`: con Cache Components activado son APIs
// excluyentes, y un handler que lee la petición ya es dinámico de por sí.

async function reenviar(peticion: NextRequest, ruta: string[]) {
  const destino = process.env.API_URL ?? "http://127.0.0.1:8080";
  const url = new URL(`/${ruta.join("/")}${peticion.nextUrl.search}`, destino);

  const cabeceras = new Headers(peticion.headers);
  // El `host` del cliente no vale del otro lado, y `fetch` pone el suyo.
  cabeceras.delete("host");
  cabeceras.delete("connection");

  const llevaCuerpo = peticion.method !== "GET" && peticion.method !== "HEAD";

  const opciones: RequestInit & { duplex?: "half" } = {
    method: peticion.method,
    headers: cabeceras,
    redirect: "manual",
  };
  if (llevaCuerpo) {
    opciones.body = peticion.body;
    // Node exige declararlo al mandar un cuerpo que es un stream, que es
    // como llega la foto de un ticket sin cargarla entera en memoria.
    opciones.duplex = "half";
  }

  let respuesta: Response;
  try {
    respuesta = await fetch(url, opciones);
  } catch (fallo) {
    console.error("el proxy no alcanzó la API", destino, fallo);
    return Response.json(
      { error: "El servidor no está disponible en este momento." },
      { status: 502 },
    );
  }

  // Se devuelve tal cual: el código de estado importa tanto como el cuerpo,
  // porque la pantalla distingue un ticket ilegible de una falla del servidor.
  return new Response(respuesta.body, {
    status: respuesta.status,
    statusText: respuesta.statusText,
    headers: respuesta.headers,
  });
}

type Contexto = { params: Promise<{ ruta: string[] }> };

export async function GET(peticion: NextRequest, contexto: Contexto) {
  return reenviar(peticion, (await contexto.params).ruta);
}

export async function POST(peticion: NextRequest, contexto: Contexto) {
  return reenviar(peticion, (await contexto.params).ruta);
}
