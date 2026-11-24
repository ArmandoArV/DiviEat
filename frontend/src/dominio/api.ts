/**
 * Cliente de la API de DiviEat (Go).
 *
 * El frontend habla con un solo backend. El lector de tickets vive detras de
 * el como servicio interno, asi que desde aqui no se nota que existe.
 */
import type { Centavos } from "./dinero";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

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
      // En producción no deberia llegar aqui: es el freno de pruebas, y el
      // texto crudo ayuda a quien esta desarrollando a entender por que.
      return process.env.NODE_ENV === "development"
        ? `Rechazado por el backend: ${tecnico}`
        : "No pudimos generar este cobro. Avísale al mesero.";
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
