"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Badge } from "@/components/Badge/Badge";
import { Button } from "@/components/Button/Button";
import { Pantalla, TituloPantalla } from "@/components/Pantalla/Pantalla";
import { crearCobro, ErrorDeApi, type CobroCreado } from "@/dominio/api";
import { pesos } from "@/dominio/dinero";
import { propina, PROPINA_SUGERIDA } from "@/dominio/propina";
import { loTuyo } from "@/dominio/orden";
import { useComensal, useOrden } from "@/dominio/useOrden";
import estilos from "./Pago.module.css";

const PASOS = [
  "Se abre tu app del banco con el cobro ya cargado.",
  "Autorizas con tu huella o NIP.",
  "La mesa se actualiza al instante para todos.",
];

export function Pago({ numero }: { numero: string }) {
  const { orden, cargando } = useOrden(numero);
  const idComensal = useComensal(numero);

  const [cobro, setCobro] = useState<CobroCreado | null>(null);
  const [imagenQR, setImagenQR] = useState<string | null>(null);
  const [cobrando, setCobrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // El QR se dibuja de la cadena que emitio Banxico, no de una imagen que
  // hayamos inventado: lo que escanea el banco es exactamente eso.
  useEffect(() => {
    if (!cobro) return;
    QRCode.toDataURL(cobro.qrString, { margin: 1, width: 520 })
      .then(setImagenQR)
      .catch(() => setError("Generamos el cobro pero no pudimos dibujar el QR."));
  }, [cobro]);

  const yo = orden?.comensales.find((c) => c.id === idComensal);
  const consumo = orden && idComensal ? loTuyo(orden, idComensal) : 0;
  const laPropina = propina(consumo, PROPINA_SUGERIDA);
  const total = consumo + laPropina;

  async function pagar() {
    setCobrando(true);
    setError(null);
    try {
      if (!orden || !idComensal) return;
      setCobro(
        await crearCobro({
          orden: orden.numero,
          comensal: idComensal,
          centavos: total,
          concepto: `DiviEat · Mesa ${orden.mesa} · ${yo?.nombre ?? ""}`,
        }),
      );
    } catch (fallo) {
      // El texto tecnico va a la consola, no a la pantalla: a quien esta en
      // la mesa le sirve saber que hacer, no que variable falta configurar.
      console.error("cobro rechazado", fallo);
      setError(
        fallo instanceof ErrorDeApi
          ? fallo.paraLaPersona
          : "No pudimos generar el cobro. Inténtalo de nuevo.",
      );
    } finally {
      setCobrando(false);
    }
  }

  if (cargando || !orden) return null;

  if (cobro) {
    return (
      <Pantalla
        encabezado={
          <>
            <TituloPantalla>Paga {pesos(total)}</TituloPantalla>
            <Badge color="info">Esperando</Badge>
          </>
        }
      >
        <div className={estilos.qrCaja}>
          <p className={estilos.qrMonto}>{pesos(total)}</p>
          {imagenQR ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={imagenQR} alt="Código QR de CoDi para pagar tu parte" />
          ) : (
            <p className={estilos.qrAyuda}>Dibujando el código…</p>
          )}
          <p className={estilos.qrAyuda}>
            Abre tu app del banco y escanea este código para pagar tu parte.
          </p>
          <p className={estilos.vence}>
            Vence en {Math.round(cobro.expiresInSeconds / 60)} minutos
          </p>
        </div>
      </Pantalla>
    );
  }

  return (
    <Pantalla
      encabezado={<TituloPantalla>Pagar {pesos(total)}</TituloPantalla>}
      barraInferior={
        <Button onClick={pagar} disabled={cobrando}>
          {cobrando ? "Generando el cobro…" : `Pagar ${pesos(total)} con CoDi`}
        </Button>
      }
    >
      <section className={estilos.desglose}>
        <div className={estilos.renglon}>
          <span className={estilos.etiqueta}>Tu consumo</span>
          <span className={estilos.monto}>{pesos(consumo)}</span>
        </div>
        <div className={estilos.renglon}>
          <span className={estilos.etiqueta}>
            Propina {Math.round(PROPINA_SUGERIDA * 100)}%
          </span>
          <span className={estilos.monto}>{pesos(laPropina)}</span>
        </div>
        <div className={estilos.linea} />
        <div className={estilos.renglon}>
          <span className={estilos.totalEtiqueta}>Total a pagar</span>
          <span className={estilos.totalMonto}>{pesos(total)}</span>
        </div>
      </section>

      <h2 className={estilos.seccion}>Vas a pagar con</h2>
      <div className={estilos.metodo}>
        <div>
          <p className={estilos.metodoNombre}>CoDi</p>
          <p className={estilos.metodoDetalle}>Transferencia desde tu banco</p>
        </div>
        <Badge color="exito">Sin comisión</Badge>
      </div>

      <h2 className={estilos.seccion}>Qué va a pasar</h2>
      <div className={estilos.pasos}>
        {PASOS.map((texto, i) => (
          <div key={texto} className={estilos.paso}>
            <span className={estilos.num}>{i + 1}</span>
            <span className={estilos.pasoTexto}>{texto}</span>
          </div>
        ))}
      </div>

      <p className={estilos.seguridad}>
        Tu banco autoriza el cobro. DiviEat nunca ve ni guarda tus datos
        bancarios.
      </p>

      {error ? (
        <p className={estilos.error} role="alert">
          {error}
        </p>
      ) : null}
    </Pantalla>
  );
}
