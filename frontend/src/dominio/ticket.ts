"use client";

import { useSyncExternalStore } from "react";

import type { Centavos } from "./dinero";

/**
 * Lo que devuelve la lectura de un ticket fotografiado.
 *
 * Las llaves vienen en español porque es la forma que emite el módulo de
 * visión; se respetan tal cual para que no haya una traducción más donde algo
 * se pueda perder. El dinero viaja en centavos enteros de punta a punta.
 */
export type ProductoLeido = {
  descripcion: string;
  cantidad: number;
  importe_centavos: Centavos;
  precio_unitario_centavos?: Centavos;
  /** Baja cuando el renglón se reparó por cuadre en vez de leerse limpio. */
  confianza: number;
  linea?: number;
};

export type Cuadre = {
  suma_productos_centavos: Centavos;
  diferencia_centavos?: Centavos;
  cuadra: boolean;
};

export type TicketLeido = {
  restaurante?: string;
  fecha?: string;
  folio?: string;
  mesa?: string;
  comensales?: number;
  perfil_pos?: string;
  motor_ocr?: string;
  productos: ProductoLeido[];
  subtotal_centavos?: Centavos;
  iva_centavos?: Centavos;
  propina_centavos?: Centavos;
  total_impreso_centavos?: Centavos;
  cuadre: Cuadre;
};

export type LecturaDeTicket = {
  ticket: TicketLeido;
  needsReview: boolean;
};

/** Debajo de esto el renglón no se leyó limpio. */
export const CONFIANZA_DUDOSA = 0.8;

/**
 * Cómo presentar un renglón que el OCR no leyó limpio.
 *
 * El corrector baja la confianza de todo lo que repara, pero reparar contra
 * el total impreso y acertar no es lo mismo que no saber: si la suma termina
 * cuadrando, el papel mismo corroboró la reparación.
 *
 * Importa porque marcar los nueve renglones de un ticket en ámbar es igual a
 * no marcar ninguno — la mirada ya no tiene dónde ir primero.
 */
export type EstadoRenglon = "limpio" | "ajustado" | "dudoso";

export function estadoDeRenglon(
  producto: ProductoLeido,
  cuadra: boolean,
): EstadoRenglon {
  if (producto.confianza >= CONFIANZA_DUDOSA) return "limpio";
  return cuadra ? "ajustado" : "dudoso";
}

/**
 * La lectura vive solo en la pestaña, nunca en el servidor.
 *
 * La UI promete que la imagen se procesa y se descarta, y los productos que
 * salieron de ella merecen el mismo trato hasta que alguien los confirme:
 * `sessionStorage` muere al cerrar la pestaña.
 */
const LLAVE = "divieat:ticket-leido";

export function guardarLectura(lectura: LecturaDeTicket): void {
  sessionStorage.setItem(LLAVE, JSON.stringify(lectura));
  avisar();
}

export function olvidarLectura(): void {
  sessionStorage.removeItem(LLAVE);
  avisar();
}

// --- suscripcion, para leerlo sin efectos -----------------------------------
//
// `sessionStorage` no existe en el servidor, asi que leerlo en el render
// rompe la hidratacion y leerlo en un efecto es fijar estado durante el
// render. `useSyncExternalStore` esta hecho exactamente para esto: entrega
// null en el servidor y el valor real en el cliente, sin efecto de por medio.

const oyentes = new Set<() => void>();

function avisar(): void {
  for (const oyente of oyentes) oyente();
}

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  window.addEventListener("storage", oyente);
  return () => {
    oyentes.delete(oyente);
    window.removeEventListener("storage", oyente);
  };
}

function enElCliente(): string | null {
  return sessionStorage.getItem(LLAVE);
}

function enElServidor(): string | null {
  return null;
}

export function useLectura(): LecturaDeTicket | null {
  // Todo sale del store, nada de `typeof window` en el render: leer eso
  // directamente da false en el servidor y true en el cliente, que es
  // exactamente el desajuste de hidratacion que este hook evita. Durante la
  // hidratacion React usa el snapshot del servidor —null— y vuelve a
  // renderizar con el real en cuanto termina.
  const crudo = useSyncExternalStore(suscribir, enElCliente, enElServidor);
  if (!crudo) return null;
  try {
    return JSON.parse(crudo) as LecturaDeTicket;
  } catch {
    return null;
  }
}
