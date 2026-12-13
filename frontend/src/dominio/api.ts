/**
 * Cliente de la API de DiviEat (Go).
 *
 * El frontend habla con un solo backend. El lector de tickets vive detras de
 * el como servicio interno, asi que desde aqui no se nota que existe.
 */
import type { Centavos } from "./dinero";
import type { LecturaDeTicket } from "./ticket";
import type { Orden } from "./orden";

// Mismo origen: `next.config.ts` reenvia /api al backend desde el servidor.
// Asi el telefono solo necesita alcanzar una direccion.
const BASE = "/api";

export type EstadoCobro = "pending" | "paid" | "expired";

export type CobroCreado = {
  id: string;
  order: string;
  diner: string;
  cents: Centavos;
  amount: string;
  status: EstadoCobro;
  qrString: string;
  qrImage?: string;
  expiresInSeconds: number;
};

/**
 * Un fallo del backend, con dos textos distintos a proposito.
 *
 * `message` es tecnico y va al log; `paraLaPersona` es lo que ve quien esta
 * sentado en la mesa. El backend habla en ingles y menciona variables de
 * entorno —correcto para quien lo opera, inutil para un comensal— asi que la
 * traduccion a algo accionable ocurre aqui, que es donde se sabe quien lee.
 */
export class ErrorDeApi extends Error {
  readonly paraLaPersona: string;

  constructor(mensaje: string, readonly estado: number) {
    super(mensaje);
    this.name = "ErrorDeApi";
    this.paraLaPersona = mensajeParaLaPersona(estado, mensaje);
  }
}

function mensajeParaLaPersona(estado: number, tecnico: string): string {
  switch (estado) {
    case 0:
      return "No pudimos contactar al servidor. Revisa tu conexión.";
    case 503:
      return "Los pagos no están disponibles en este momento. Avísale al mesero.";
    case 502:
      return "El banco no respondió. Inténtalo de nuevo en un momento.";
    case 422:
      // El backend distingue dos cosas distintas con el mismo código: un
      // ticket que no se dejó leer —y ahí su texto YA es accionable y va en
      // español— y el freno de pruebas de pagos, que no lo es.
      return tecnico.startsWith("test mode")
        ? process.env.NODE_ENV === "development"
          ? `Rechazado por el backend: ${tecnico}`
          : "No pudimos generar este cobro. Avísale al mesero."
        : tecnico;
    default:
      return "Algo salió mal al generar tu cobro. Inténtalo de nuevo.";
  }
}

async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE}${ruta}`, init);
  } catch {
    // Caida de red o backend apagado: hay que distinguirlo de un rechazo,
    // porque lo que puede hacer la persona es distinto en cada caso.
    throw new ErrorDeApi("fetch failed: the API is unreachable", 0);
  }

  if (!respuesta.ok) {
    // El backend manda `{error}`; si no, nos quedamos con el código.
    const cuerpo = await respuesta.json().catch(() => null);
    throw new ErrorDeApi(
      cuerpo?.error ?? `El servidor respondió ${respuesta.status}`,
      respuesta.status,
    );
  }
  return respuesta.json() as Promise<T>;
}

export function crearCobro(datos: {
  orden: string;
  comensal: string;
  centavos: Centavos;
  concepto?: string;
}): Promise<CobroCreado> {
  return pedir<CobroCreado>("/codi/charges", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      order: datos.orden,
      diner: datos.comensal,
      cents: datos.centavos,
      concept: datos.concepto,
    }),
  });
}

export function cobrosDeOrden(orden: string): Promise<CobroCreado[]> {
  return pedir<CobroCreado[]>(`/codi/orders/${encodeURIComponent(orden)}/charges`);
}


/**
 * Manda la foto del ticket a leer.
 *
 * El frontend solo conoce esta API: el lector vive detras de ella como
 * servicio interno, asi que desde aqui no se nota que es otro proceso.
 * Tarda segundos —es reconocimiento de imagen, no una consulta— y la pantalla
 * tiene que decirlo mientras tanto.
 */
export function leerTicket(foto: Blob, nombre = "ticket.jpg"): Promise<LecturaDeTicket> {
  const cuerpo = new FormData();
  cuerpo.append("foto", foto, nombre);
  // Sin `content-type` a mano: el navegador tiene que poner el boundary del
  // multipart, y fijarlo rompe el parseo del otro lado.
  return pedir<LecturaDeTicket>("/tickets/read", { method: "POST", body: cuerpo });
}


// --- la orden ---------------------------------------------------------------

export function obtenerOrden(numero: string): Promise<Orden> {
  return pedir<Orden>(`/orders/${encodeURIComponent(numero)}`);
}

export function unirseAMesa(
  numero: string,
  nombre: string,
): Promise<{ orden: Orden; comensal: string }> {
  return pedir(`/orders/${encodeURIComponent(numero)}/diners`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nombre }),
  });
}

/**
 * Toma o suelta un renglón.
 *
 * Que alguien más ya lo tenga no es un conflicto: eso es un compartido, y se
 * divide entre quienes lo pidieron.
 */
export function reclamar(
  numero: string,
  item: string,
  comensal: string,
  soltar = false,
): Promise<Orden> {
  return pedir<Orden>(
    `/orders/${encodeURIComponent(numero)}/items/${encodeURIComponent(item)}/claim`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ comensal, soltar }),
    },
  );
}


/**
 * Devuelve la mesa a como empezó.
 *
 * Sin esto una mesa es de un solo uso: tras una vuelta todo está reclamado y
 * el siguiente no tiene qué tocar. Redesplegar para limpiarla no es opción
 * delante de nadie.
 */
export function reiniciarOrden(numero: string): Promise<Orden> {
  return pedir<Orden>(`/orders/${encodeURIComponent(numero)}/reset`, {
    method: "POST",
  });
}
