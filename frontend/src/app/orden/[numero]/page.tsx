import { Unirse } from "@/components/Unirse/Unirse";

export const instant = false;

export default async function PaginaOrden({
  params,
}: {
  params: Promise<{ numero: string }>;
}) {
  const { numero } = await params;
  return <Unirse numero={numero} />;
}
