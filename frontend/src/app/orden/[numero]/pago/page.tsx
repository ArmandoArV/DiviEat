import { Pago } from "@/components/Pago/Pago";

export const instant = false;

export default async function PaginaPago({
  params,
}: {
  params: Promise<{ numero: string }>;
}) {
  const { numero } = await params;
  return <Pago numero={numero} />;
}
