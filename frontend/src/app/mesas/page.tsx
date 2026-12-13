import QRCode from "qrcode";
import { headers } from "next/headers";
import estilos from "./page.module.css";

// Una mesa por persona que vaya a probar.
//
// Con una sola, todos los que prueban a la vez caen en la misma orden y se
// pisan: alguien reclama un platillo y a otro le desaparece de «sin asignar»,
// lo que se lee como un error. Y despues de la primera vuelta no queda nada
// sin reclamar, asi que el siguiente no tiene que tocar.
export const instant = false;

export const metadata = { title: "Mesas para probar · DiviEat" };

export default async function PaginaMesas() {
  const cabeceras = await headers();
  const host = cabeceras.get("host") ?? "localhost:3000";
  const protocolo =
    cabeceras.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");

  const api = process.env.API_URL ?? "http://127.0.0.1:8080";
  const numeros: string[] = await fetch(`${api}/orders/`, { cache: "no-store" })
    .then((r) => r.json())
    .then((d) => d.demos ?? [])
    .catch(() => []);

  const mesas = await Promise.all(
    numeros.map(async (numero, indice) => ({
      numero,
      mesa: 7 + indice,
      svg: await QRCode.toString(`${protocolo}://${host}/orden/${numero}`, {
        type: "svg",
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#3A2E26", light: "#FFFFFF" },
      }),
    })),
  );

  return (
    <main className={estilos.hoja}>
      <h1 className={estilos.titulo}>Escanea una mesa</h1>
      <p className={estilos.instruccion}>
        Toma <strong>una mesa por persona o por equipo</strong>: cada QR abre
        una cuenta distinta, así nadie se pisa con nadie. Si quieres volver a
        empezar, hay un botón para reiniciar dentro de cada mesa.
      </p>

      <div className={estilos.rejilla}>
        {mesas.map((m) => (
          <div key={m.numero} className={estilos.tarjeta}>
            <div
              className={estilos.codigo}
              dangerouslySetInnerHTML={{ __html: m.svg }}
            />
            <p className={estilos.mesa}>Mesa {m.mesa}</p>
            <p className={estilos.orden}>Orden {m.numero}</p>
          </div>
        ))}
      </div>
    </main>
  );
}
