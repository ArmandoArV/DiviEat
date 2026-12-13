import { Cuenta } from "@/components/Cuenta/Cuenta";

export const instant = false;

export default async function PaginaCuenta({
  params,
}: {
  params: Promise<{ numero: string }>;
}) {
  const { numero } = await params;
  return <Cuenta numero={numero} />;
}
