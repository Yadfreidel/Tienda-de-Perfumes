import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <ShieldAlert className="size-12 text-destructive" />
      <h1 className="font-heading text-2xl">Sin permiso</h1>
      <p className="text-muted-foreground">
        Tu usuario no tiene acceso a esta sección. Si crees que es un error, pide al administrador que revise tus
        permisos.
      </p>
      <div className="flex gap-2">
        <Button asChild variant="outline">
          <Link href="/">Ir a la tienda</Link>
        </Button>
        <Button asChild>
          <Link href="/cuenta">Mi cuenta</Link>
        </Button>
      </div>
    </div>
  );
}
