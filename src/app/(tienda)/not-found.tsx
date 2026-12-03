import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-20 text-center">
      <p className="text-metal font-heading text-6xl">404</p>
      <h1 className="font-heading text-2xl">No encontramos esta página</h1>
      <p className="text-muted-foreground">Puede que el producto ya no esté disponible.</p>
      <Button asChild>
        <Link href="/catalogo">Ir al catálogo</Link>
      </Button>
    </div>
  );
}
