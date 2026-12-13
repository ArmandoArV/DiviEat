"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/Avatar/Avatar";
import { Badge } from "@/components/Badge/Badge";
import { Button } from "@/components/Button/Button";
import { Pantalla, TituloPantalla } from "@/components/Pantalla/Pantalla";
import { reclamar, reiniciarOrden } from "@/dominio/api";
import { pesos } from "@/dominio/dinero";
import { colorPorEstado, loTuyo, type Producto } from "@/dominio/orden";
import { useComensal, useOrden } from "@/dominio/useOrden";
import estilos from "./Cuenta.module.css";

export function Cuenta({ numero }: { numero: string }) {
  const { orden, cargando, setOrden } = useOrden(numero);
  const yo = useComensal(numero);
  const [tocando, setTocando] = useState<string | null>(null);
  const [reiniciando, setReiniciando] = useState(false);

  if (cargando || !orden) return null;

  const avance = Math.round((orden.cobrado / orden.total) * 100);
  const mio = yo ? loTuyo(orden, yo) : 0;

  async function reiniciar() {
    if (!orden) return;
    setReiniciando(true);
    try {
      setOrden(await reiniciarOrden(orden.numero));
    } catch (fallo) {
      console.error("no se pudo reiniciar", fallo);
    } finally {
      setReiniciando(false);
    }
  }

  async function alternar(producto: Producto) {
    if (!yo || !orden) return;
    const loTengo = producto.de.includes(yo);
    setTocando(producto.id);
    try {
      // La respuesta trae la mesa completa, así que lo que entra en pantalla
      // es lo que quedó en el servidor y no una suposición del cliente.
      setOrden(await reclamar(orden.numero, producto.id, yo, loTengo));
    } catch (fallo) {
      console.error("no se pudo reclamar", fallo);
    } finally {
      setTocando(null);
    }
  }

  const pagados = orden.productos.filter((p) =>
    p.de.length > 0 &&
    p.de.every((id) => orden.comensales.find((c) => c.id === id)?.estado === "pagado"),
  );
  const resto = orden.productos.filter((p) => !pagados.includes(p));

  return (
    <Pantalla
      encabezado={
        <>
          <TituloPantalla>Mesa {orden.mesa}</TituloPantalla>
          <Badge color="exito">En vivo</Badge>
        </>
      }
      barraInferior={
        mio > 0 ? (
          <Link href={`/orden/${orden.numero}/pago`}>
            <Button>Pagar lo mío · {pesos(mio)}</Button>
          </Link>
        ) : (
          <Button disabled>Toca lo que consumiste</Button>
        )
      }
    >
      <section className={estilos.resumen}>
        <p className={estilos.cifra}>
          <span className={estilos.cobrado}>{pesos(orden.cobrado)}</span>
          <span className={estilos.deTotal}>de {pesos(orden.total)}</span>
        </p>
        <div
          className={estilos.barra}
          role="progressbar"
          aria-valuenow={avance}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Avance del cobro de la mesa"
        >
          <div className={estilos.avance} style={{ width: `${avance}%` }} />
        </div>
        <p className={estilos.faltan}>
          Faltan {pesos(orden.porCobrar)} por cobrar
          {orden.sinAsignar > 0
            ? ` · ${pesos(orden.sinAsignar)} que nadie ha tomado`
            : ""}
        </p>
      </section>

      <section className={estilos.comensales}>
        {orden.comensales.map((comensal) => {
          const eresTu = comensal.id === yo;
          return (
            <div key={comensal.id} className={estilos.comensal}>
              <Avatar
                nombre={comensal.nombre}
                medida={44}
                color={colorPorEstado(comensal, yo)}
              />
              <span className={`${estilos.comoVa} ${eresTu ? estilos.tu : ""}`}>
                {eresTu ? "tú" : { pagado: "pagó", pagando: "pagando", pendiente: "pendiente" }[comensal.estado]}
              </span>
            </div>
          );
        })}
      </section>

      {pagados.length > 0 && (
        <>
          <h2 className={`${estilos.seccion} ${estilos.seccionPagado}`}>Ya pagado</h2>
          <div className={estilos.lista}>
            {pagados.map((producto) => (
              <Renglon
                key={producto.id}
                producto={producto}
                orden={orden}
                yo={yo}
                pagado
              />
            ))}
          </div>
        </>
      )}

      <h2 className={estilos.seccion}>
        {yo ? "Toca lo que consumiste" : "Sin pagar"}
      </h2>
      <div className={estilos.lista}>
        {resto.map((producto) => (
          <Renglon
            key={producto.id}
            producto={producto}
            orden={orden}
            yo={yo}
            ocupado={tocando === producto.id}
            alTocar={yo ? () => alternar(producto) : undefined}
          />
        ))}
      </div>

      {/* Discreto: le sirve a quien prueba, no a quien está cenando. */}
      <button
        type="button"
        className={estilos.reiniciar}
        onClick={reiniciar}
        disabled={reiniciando}
      >
        {reiniciando ? "Reiniciando…" : "Reiniciar esta mesa para la siguiente persona"}
      </button>
    </Pantalla>
  );
}

function Renglon({
  producto,
  orden,
  yo,
  ocupado,
  pagado,
  alTocar,
}: {
  producto: Producto;
  orden: import("@/dominio/orden").Orden;
  yo: string | null;
  ocupado?: boolean;
  pagado?: boolean;
  alTocar?: () => void;
}) {
  const mio = yo !== null && producto.de.includes(yo);
  // El copy cambia segun si estas dentro: «De tú» no es castellano, y en una
  // mesa lo primero que busca cada quien es cual es lo suyo.
  const otros = orden.comensales
    .filter((c) => producto.de.includes(c.id) && c.id !== yo)
    .map((c) => c.nombre);

  let meta: string;
  if (producto.de.length === 0) {
    meta = producto.cantidad > 1
      ? `${producto.cantidad} piezas · nadie lo ha tomado`
      : "Nadie lo ha tomado";
  } else if (!mio) {
    meta = otros.length > 1
      ? `Compartido entre ${otros.join(", ")}`
      : `De ${otros[0]}`;
  } else if (otros.length === 0) {
    meta = "Lo tomaste tú";
  } else {
    meta = `Lo compartes con ${listar(otros)}`;
  }

  const contenido = (
    <>
      <span className={estilos.cantidadCaja}>{producto.cantidad}</span>
      <span className={estilos.info}>
        <span className={estilos.nombre}>{producto.nombre}</span>
        <span className={estilos.meta}>{meta}</span>
      </span>
      <span className={estilos.precio}>{pesos(producto.importe)}</span>
    </>
  );

  const clases = [
    estilos.renglonItem,
    mio ? estilos.mio : "",
    ocupado ? estilos.ocupado : "",
    pagado ? estilos.pagadoRenglon : "",
  ]
    .filter(Boolean)
    .join(" ");

  return alTocar ? (
    <button type="button" className={clases} onClick={alTocar} disabled={ocupado}>
      {contenido}
    </button>
  ) : (
    <div className={clases}>{contenido}</div>
  );
}

/** «Ana y Luis», no «Ana, Luis»: se lee en voz alta en una mesa. */
function listar(nombres: string[]): string {
  if (nombres.length <= 1) return nombres[0] ?? "";
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}
