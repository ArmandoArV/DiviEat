"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Avatar } from "@/components/Avatar/Avatar";
import { Badge } from "@/components/Badge/Badge";
import { Button } from "@/components/Button/Button";
import { Pantalla } from "@/components/Pantalla/Pantalla";
import { ErrorDeApi, unirseAMesa } from "@/dominio/api";
import { recordarComensal } from "@/dominio/orden";
import { useOrden } from "@/dominio/useOrden";
import { useAuth } from "@/hooks/useAuth";
import estilos from "./Unirse.module.css";

/**
 * Lo único que pedimos para entrar es el nombre: sin correo, sin contraseña
 * y sin descargar nada. Sirve para que los demás te identifiquen en la mesa.
 *
 * Quien ya tenga sesión iniciada lo encuentra prellenado, pero puede
 * cambiarlo: el nombre es cómo te ven en ESTA mesa, no quién eres en la app.
 */
export function Unirse({ numero }: { numero: string }) {
  const router = useRouter();
  const { orden, cargando } = useOrden(numero);
  const { usuario } = useAuth();
  const [nombreEditado, setNombreEditado] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const nombre = nombreEditado ?? usuario?.name.slice(0, 24) ?? "";
  const listo = nombre.trim().length > 0;

  async function entrar() {
    if (!listo || !orden) return;
    setEntrando(true);
    setError(null);
    try {
      const { comensal } = await unirseAMesa(orden.numero, nombre);
      recordarComensal(orden.numero, comensal);
      router.push(`/orden/${orden.numero}/cuenta`);
    } catch (fallo) {
      console.error("no se pudo entrar", fallo);
      setError(
        fallo instanceof ErrorDeApi
          ? fallo.paraLaPersona
          : "No pudimos entrar a la mesa. Inténtalo de nuevo.",
      );
      setEntrando(false);
    }
  }

  if (cargando) return null;

  if (!orden) {
    return (
      <Pantalla
        barraInferior={
          <Button onClick={() => router.push("/codigo")}>
            Escribir el número de orden
          </Button>
        }
      >
        <h1 className={estilos.titulo}>No encontramos esa mesa</h1>
        <p className={estilos.lugar}>
          Puede que la cuenta ya se haya cerrado. Pídele el número al mesero.
        </p>
      </Pantalla>
    );
  }

  return (
    <Pantalla
      barraInferior={
        <>
          <Button onClick={entrar} disabled={!listo || entrando}>
            {entrando ? "Entrando…" : "Ver la cuenta"}
          </Button>
          <p className={estilos.pie}>
            No necesitas descargar nada. Tu pago se procesa con tu banco.
          </p>
        </>
      }
    >
      <p className={estilos.marca}>DiviEat</p>

      <h1 className={estilos.titulo}>Estás en la Mesa {orden.mesa}</h1>
      <p className={estilos.lugar}>
        {orden.restaurante} · {orden.direccion}
      </p>

      <section className={estilos.tarjeta}>
        <div className={estilos.tarjetaTop}>
          <div>
            <p className={estilos.estado}>Cuenta abierta</p>
            <p className={estilos.desde}>Se abrió a las {orden.abiertaDesde}</p>
          </div>
          <Badge color="exito">En vivo</Badge>
        </div>
        <div className={estilos.dentro}>
          <div className={estilos.avatares}>
            {orden.comensales.map((comensal) => (
              <Avatar
                key={comensal.id}
                nombre={comensal.nombre}
                color={comensal.color}
              />
            ))}
          </div>
          <p className={estilos.cuantos}>
            {orden.comensales.length}{" "}
            {orden.comensales.length === 1 ? "persona ya está" : "personas ya están"}{" "}
            dentro
          </p>
        </div>
      </section>

      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          entrar();
        }}
      >
        <label className={estilos.etiqueta} htmlFor={id}>
          ¿Cómo te llamas?
        </label>
        <input
          id={id}
          className={estilos.entrada}
          value={nombre}
          onChange={(evento) => setNombreEditado(evento.target.value)}
          placeholder="Tu nombre"
          autoComplete="given-name"
          enterKeyHint="go"
          maxLength={24}
        />
        <p className={estilos.ayuda}>
          Así te verán los demás en la mesa. No pedimos correo ni contraseña.
        </p>
        {error ? (
          <p className={estilos.ayuda} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Pantalla>
  );
}
