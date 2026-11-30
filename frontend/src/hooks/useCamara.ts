"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type EstadoCamara =
  | "inactiva"
  | "pidiendo"
  | "lista"
  | "denegada"
  | "sin-camara"
  | "insegura"
  | "error";

/** `torch` no esta en los typings estandar: es una extension de los navegadores. */
type Capacidades = MediaTrackCapabilities & { torch?: boolean };

/**
 * Ciclo de vida de la camara trasera. El navegador solo entrega video en un
 * contexto seguro, asi que lo detectamos antes de pedir permiso: si no, el
 * error llega como un `NotAllowedError` indistinguible de un "no permitir" y
 * manda al usuario a buscar en los ajustes algo que no esta mal.
 */
export function useCamara() {
  const streamRef = useRef<MediaStream | null>(null);
  // El stream vive en estado, no en una ref, porque quien lo consume es el
  // elemento <video> y este solo existe cuando el estado ya es "lista".
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [estado, setEstado] = useState<EstadoCamara>("inactiva");
  const [tieneLinterna, setTieneLinterna] = useState(false);
  // Lo que el navegador dijo de verdad. En un telefono no hay consola que
  // abrir, asi que el diagnostico tiene que poder salir en pantalla.
  const [diagnostico, setDiagnostico] = useState<string | null>(null);
  const [linterna, setLinterna] = useState(false);

  const detener = useCallback(() => {
    streamRef.current?.getTracks().forEach((pista) => pista.stop());
    streamRef.current = null;
    setStream(null);
    setLinterna(false);
  }, []);

  const pedir = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!window.isSecureContext) {
      setEstado("insegura");
      setDiagnostico(`contexto inseguro · ${window.location.protocol}//${window.location.host}`);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setEstado("sin-camara");
      setDiagnostico("este navegador no expone navigator.mediaDevices.getUserMedia");
      return;
    }

    setEstado("pidiendo");
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = flujo;
      // Asignarlo al <video> aqui no sirve: mientras el estado no sea
      // "lista" la pantalla muestra el permiso y el elemento no existe
      // todavia. Lo engancha un efecto cuando ambos estan presentes.
      setStream(flujo);
      const pista = flujo.getVideoTracks()[0];
      const capacidades = pista?.getCapabilities?.() as Capacidades | undefined;
      setTieneLinterna(Boolean(capacidades?.torch));
      setEstado("lista");
    } catch (error) {
      const nombre = error instanceof DOMException ? error.name : "";
      const detalle = error instanceof Error ? error.message : String(error);
      setDiagnostico(`${nombre || "error"}: ${detalle}`);
      if (nombre === "NotAllowedError" || nombre === "SecurityError") setEstado("denegada");
      else if (nombre === "NotFoundError" || nombre === "OverconstrainedError") setEstado("sin-camara");
      else setEstado("error");
    }
  }, []);

  const alternarLinterna = useCallback(async () => {
    const pista = streamRef.current?.getVideoTracks()[0];
    if (!pista) return;
    const siguiente = !linterna;
    try {
      await pista.applyConstraints({
        advanced: [{ torch: siguiente } as MediaTrackConstraintSet],
      });
      setLinterna(siguiente);
    } catch {
      setTieneLinterna(false);
    }
  }, [linterna]);

  // Soltar la camara al salir: dejarla viva mantiene el indicador encendido.
  useEffect(() => detener, [detener]);

  return {
    stream,
    estado,
    diagnostico,
    pedir,
    detener,
    tieneLinterna,
    linterna,
    alternarLinterna,
  };
}
