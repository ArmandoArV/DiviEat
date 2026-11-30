import { notFound } from "next/navigation";
import { Pago } from "@/components/Pago/Pago";
import { buscarOrden } from "@/dominio/orden";

export const instant = false;

export default async function PaginaPago({
  params,
}: {
  params: Promise<{ numero: string }>;
}) {
  const { numero } = await params;
  const orden = buscarOrden(numero);
  if (!orden) notFound();
  return <Pago orden={orden} />;
}
