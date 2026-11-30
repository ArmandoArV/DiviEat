"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/Button/Button";
import { Pantalla, TituloPantalla } from "@/components/Pantalla/Pantalla";
import { pesos } from "@/dominio/dinero";
import { estadoDeRenglon, olvidarLectura, useLectura } from "@/dominio/ticket";
import estilos from "./RevisarTicket.module.css";

/**
 * El paso obligatorio del camino B.
 *
 * Leer un ticket introduce error, asi que nadie abre una cuenta con estos
 * numeros sin mirarlos. Lo que esta pantalla tiene que lograr es que la
 * mirada vaya primero a los renglones que el OCR no leyo limpio.
 */
export function RevisarTicket() {
  const router = useRouter();
  const lectura = useLectura();

  if (!lectura) {
    return (
      <Pantalla
        encabezado={<TituloPantalla>Revisa lo detectado</TituloPantalla>}
        barraInferior={
          <Button onClick={() => router.push("/escanear")}>Tomar la foto</Button>
        }
      >
        <p className={estilos.vacio}>
          No hay ningún ticket leído en esta sesión.
        </p>
      </Pantalla>
    );
  }

  const { ticket } = lectura;
  const cuadra = ticket.cuadre.cuadra;
  const estados = ticket.productos.map((p) => estadoDeRenglon(p, cuadra));
  const dudosos = estados.filter((e) => e === "dudoso").length;
  const ajustados = estados.filter((e) => e === "ajustado").length;
  const total = ticket.total_impreso_centavos;
  const suma = ticket.cuadre.suma_productos_centavos;

  return (
    <Pantalla
      encabezado={<TituloPantalla>Revisa lo detectado</TituloPantalla>}
      barraInferior={
        <>
          <div
            className={`${estilos.cuadre} ${ticket.cuadre.cuadra ? "" : estilos.cuadreMal}`}
          >
            {ticket.cuadre.cuadra
              ? `Suma ${pesos(suma)} y coincide con el total del ticket`
              : `Suma ${pesos(suma)}${total ? ` y el ticket dice ${pesos(total)}` : ""}. Revisa los renglones marcados.`}
          </div>
          <div style={{ height: "var(--space-3)" }} />
          <Button
            onClick={() => {
              olvidarLectura();
              router.push("/");
            }}
          >
            Abrir cuenta de la mesa
          </Button>
        </>
      }
    >
      <p className={`${estilos.aviso} ${dudosos === 0 ? estilos.avisoOk : ""}`}>
        {dudosos > 0
          ? `Leímos ${ticket.productos.length} productos. ${dudosos} ${
              dudosos === 1 ? "necesita" : "necesitan"
            } que los confirmes antes de abrir la cuenta.`
          : ajustados > 0
            ? `Leímos ${ticket.productos.length} productos. Ajustamos ${ajustados} para que la suma diera el total del ticket; revísalos.`
            : `Leímos ${ticket.productos.length} productos y todo cuadró. Revísalos de todos modos.`}
      </p>

      <div className={estilos.lista}>
        {ticket.productos.map((producto, indice) => {
          const estado = estados[indice];
          const unitario = producto.precio_unitario_centavos;
          return (
            <div
              key={`${producto.descripcion}-${indice}`}
              className={`${estilos.renglon} ${
                estado === "dudoso"
                  ? estilos.dudoso
                  : estado === "ajustado"
                    ? estilos.ajustado
                    : ""
              }`}
            >
              <span className={estilos.cantidad}>{producto.cantidad}</span>
              <span className={estilos.info}>
                <span className={estilos.nombre}>{producto.descripcion}</span>
                <span
                  className={`${estilos.meta} ${
                    estado === "dudoso" ? estilos.metaDudoso : ""
                  }`}
                >
                  {estado === "dudoso"
                    ? "No lo leímos bien · confírmalo"
                    : estado === "ajustado"
                      ? "Ajustado al total del ticket"
                      : unitario
                        ? `${pesos(unitario)} c/u`
                        : ""}
                </span>
              </span>
              <span className={estilos.precio}>
                {pesos(producto.importe_centavos)}
              </span>
            </div>
          );
        })}
      </div>

      <p className={estilos.origen}>
        {[ticket.restaurante, ticket.perfil_pos, ticket.motor_ocr]
          .filter(Boolean)
          .join(" · ")}
        <br />
        La imagen se procesó y se descartó.
      </p>
    </Pantalla>
  );
}
