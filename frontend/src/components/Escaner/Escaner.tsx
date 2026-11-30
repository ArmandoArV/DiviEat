"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button/Button";
import { leerTicket, ErrorDeApi } from "@/dominio/api";
import { ordenDelQR } from "@/dominio/qr";
import { guardarLectura } from "@/dominio/ticket";
import { useCamara } from "@/hooks/useCamara";
import { useLectorQR } from "@/hooks/useLectorQR";
import { PermisoCamara } from "@/components/PermisoCamara/PermisoCamara";
import estilos from "./Escaner.module.css";

type Modo = "qr" | "ticket";

export function Escaner({ modoInicial = "qr" }: { modoInicial?: Modo }) {
  const router = useRouter();
  const {
    stream,
    estado,
    diagnostico,
    pedir,
    detener,
    tieneLinterna,
    linterna,
    alternarLinterna,
  } = useCamara();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [modo, setModo] = useState<Modo>(modoInicial);
  const [aviso, setAviso] = useState<string | null>(null);
  const [foto, setFoto] = useState<{ url: string; blob: Blob } | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const reintento = useRef<number | undefined>(undefined);

  // La vista previa usa un object URL; soltarlo evita que la foto siga en
  // memoria despues de descartarla, que es lo que promete la pantalla.
  function descartarFoto() {
    setFoto((previa) => {
      if (previa) URL.revokeObjectURL(previa.url);
      return null;
    });
  }

  // Engancha el stream cuando el <video> ya existe. Hacerlo al obtenerlo
  // fallaba en silencio: mientras el permiso no estuviera dado, la pantalla
  // mostraba otra cosa y el elemento no estaba montado.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    // iOS puede rechazar el play() y hay que enterarse: un video negro sin
    // error es lo que hace que esto parezca «no abre la cámara».
    video.play().catch((fallo) => {
      console.error("el video no arrancó", fallo);
      setAviso("Toca la pantalla para activar la cámara.");
    });
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  useEffect(() => () => window.clearTimeout(reintento.current), []);

  const alLeer = useCallback(
    (texto: string) => {
      const numero = ordenDelQR(texto);
      if (numero) {
        detener();
        router.push(`/orden/${numero}`);
        return;
      }
      // Un QR legible que no es de una orden abierta: lo decimos y seguimos
      // escaneando, en vez de dejar la camara muda.
      setAviso("Ese código no corresponde a una orden abierta");
      reintento.current = window.setTimeout(() => setAviso(null), 2200);
    },
    [detener, router],
  );

  useLectorQR(videoRef, modo === "qr" && estado === "lista" && aviso === null, alLeer);

  function tomarFoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const lienzo = document.createElement("canvas");
    lienzo.width = video.videoWidth;
    lienzo.height = video.videoHeight;
    lienzo.getContext("2d")?.drawImage(video, 0, 0);
    // Blob y no dataURL: lo que sube es el archivo, y un base64 lo infla un
    // tercio justo cuando se manda por la red del restaurante.
    lienzo.toBlob(
      (blob) => blob && setFoto({ url: URL.createObjectURL(blob), blob }),
      "image/jpeg",
      0.92,
    );
  }

  function usarArchivo(archivo: File | undefined) {
    if (!archivo) return;
    detener();
    setFoto({ url: URL.createObjectURL(archivo), blob: archivo });
  }

  async function leer() {
    if (!foto) return;
    setLeyendo(true);
    setAviso(null);
    try {
      guardarLectura(await leerTicket(foto.blob));
      descartarFoto();
      router.push("/ticket/revisar");
    } catch (fallo) {
      console.error("lectura fallida", fallo);
      setAviso(
        fallo instanceof ErrorDeApi
          ? fallo.paraLaPersona
          : "No pudimos leer el ticket. Inténtalo de nuevo.",
      );
      setLeyendo(false);
    }
  }

  // La foto de archivo no necesita camara, asi que la pantalla de permiso no
  // debe bloquear el camino: en un iPhone sin contexto seguro, elegir la foto
  // sigue siendo una salida valida.
  if (estado !== "lista" && !foto) {
    return (
      <PermisoCamara
        estado={estado}
        diagnostico={diagnostico}
        alReintentar={pedir}
        alElegirArchivo={usarArchivo}
      />
    );
  }

  if (foto) {
    return (
      <div className={estilos.escaner}>
        <div className={estilos.previa}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={estilos.previaImagen} src={foto.url} alt="Foto de tu ticket" />
          <div className={estilos.previaPie}>
            <Button onClick={leer} disabled={leyendo}>
              {leyendo ? "Leyendo tu ticket…" : "Leer este ticket"}
            </Button>
            <Button color="blanco" onClick={descartarFoto} disabled={leyendo}>
              Repetir la foto
            </Button>
            {aviso ? (
              <p className={estilos.aviso} role="alert">
                {aviso}
              </p>
            ) : (
              <p className={estilos.previaNota}>
                Revisa que se lea el total antes de continuar. La imagen se
                procesa y se descarta.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const esQR = modo === "qr";

  return (
    <div className={estilos.escaner}>
      <video
        ref={videoRef}
        className={estilos.video}
        playsInline
        muted
        autoPlay
        onClick={() => videoRef.current?.play().catch(() => {})}
      />
      <div className={estilos.velo} />

      <div className={estilos.capa}>
        <div className={estilos.barraSuperior}>
          <button
            type="button"
            className={estilos.iconoBtn}
            onClick={() => {
              detener();
              router.push("/");
            }}
            aria-label="Cerrar la cámara"
          >
            <Equis />
          </button>
          <span className={estilos.titulo}>
            {esQR ? "Escanea el QR de tu mesa" : "Toma foto de tu ticket"}
          </span>
          <button
            type="button"
            className={`${estilos.iconoBtn} ${linterna ? estilos.iconoActivo : ""}`}
            onClick={alternarLinterna}
            disabled={!tieneLinterna}
            aria-pressed={linterna}
            aria-label="Encender la linterna"
          >
            <Rayo />
          </button>
        </div>

        <div className={estilos.centro}>
          {esQR ? (
            <div className={estilos.visorQR}>
              <span className={`${estilos.esquina} ${estilos.ne}`} />
              <span className={`${estilos.esquina} ${estilos.no}`} />
              <span className={`${estilos.esquina} ${estilos.se}`} />
              <span className={`${estilos.esquina} ${estilos.so}`} />
              <span className={estilos.linea} />
            </div>
          ) : (
            <div className={estilos.visorTicket} />
          )}

          {aviso ? (
            <p className={estilos.aviso} role="status">
              {aviso}
            </p>
          ) : (
            <p className={`${estilos.pista} ${esQR ? "" : estilos.pistaPildora}`}>
              {esQR
                ? "Apunta al código del portamenús o al QR impreso en tu ticket"
                : "Encuadra todo el ticket, incluido el total"}
            </p>
          )}
        </div>

        <div className={estilos.barraInferior}>
          <div className={estilos.modos} role="tablist">
            {(["qr", "ticket"] as const).map((valor) => (
              <button
                key={valor}
                type="button"
                role="tab"
                aria-selected={modo === valor}
                className={`${estilos.modo} ${modo === valor ? estilos.modoActivo : ""}`}
                onClick={() => {
                  setAviso(null);
                  setModo(valor);
                }}
              >
                {valor === "qr" ? "QR de la mesa" : "Foto del ticket"}
              </button>
            ))}
          </div>

          {esQR ? (
            <button
              type="button"
              className={estilos.enlace}
              onClick={() => {
                detener();
                router.push("/codigo");
              }}
            >
              Escribir número de orden
            </button>
          ) : (
            <div className={estilos.controles}>
              {/* Un input de archivo abre la camara nativa del telefono y no
                  necesita getUserMedia: es la salida cuando el navegador no
                  entrega la camara, que en iOS pasa sin HTTPS. */}
              <label className={estilos.iconoBtn} aria-label="Elegir una foto">
                <Galeria />
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(evento) => usarArchivo(evento.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                className={estilos.disparador}
                onClick={tomarFoto}
                aria-label="Tomar la foto"
              />
              <span className={estilos.iconoBtn} aria-hidden="true" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Equis() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        d="M2 2l14 14M16 2L2 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Galeria() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <rect x="1" y="3" width="16" height="12" rx="2" fill="none"
        stroke="currentColor" strokeWidth="1.8" />
      <circle cx="6" cy="7" r="1.4" fill="currentColor" />
      <path d="M2 13l4-4 3 3 3-3 4 4" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function Rayo() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M10 1L3 10h4l-1 7 7-9H9l1-7z" fill="currentColor" />
    </svg>
  );
}
