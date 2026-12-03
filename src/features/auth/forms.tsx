"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestPasswordReset, signIn, signUp, updatePassword, type AuthState } from "./actions";

function Feedback({ state }: { state: AuthState }) {
  if (state.error) {
    return (
      <Alert variant="destructive" role="alert">
        <AlertDescription>{state.error}</AlertDescription>
      </Alert>
    );
  }
  if (state.message) {
    return (
      <Alert role="status">
        <AlertDescription>{state.message}</AlertDescription>
      </Alert>
    );
  }
  return null;
}

function Field(props: React.ComponentProps<typeof Input> & { label: string; name: string }) {
  const { label, ...rest } = props;
  return (
    <div className="grid gap-2">
      <Label htmlFor={rest.name}>{label}</Label>
      <Input id={rest.name} className="h-11" {...rest} />
    </div>
  );
}

function Submit({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <Button type="submit" size="lg" className="min-h-12 w-full" disabled={pending}>
      {pending && <Loader2 className="size-4 animate-spin" />}
      {children}
    </Button>
  );
}

export function LoginForm({ next, linkError }: { next: string; linkError?: boolean }) {
  const [state, action, pending] = useActionState(
    signIn,
    linkError ? { error: "El enlace no es válido o ya expiró." } : {},
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Feedback state={state} />
      <Field label="Correo" name="email" type="email" autoComplete="email" required />
      <Field label="Contraseña" name="password" type="password" autoComplete="current-password" required />
      <Submit pending={pending}>Ingresar</Submit>
      <div className="flex justify-between text-sm">
        <Link href="/recuperar" className="text-muted-foreground hover:text-foreground">
          ¿Olvidaste tu contraseña?
        </Link>
        <Link href="/registro" className="text-primary hover:underline">
          Crear cuenta
        </Link>
      </div>
    </form>
  );
}

export function SignUpForm() {
  const [state, action, pending] = useActionState(signUp, {});
  if (state.message) return <Feedback state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <Feedback state={state} />
      <Field label="Nombre completo" name="full_name" autoComplete="name" required />
      <Field label="Teléfono / WhatsApp" name="phone" type="tel" inputMode="tel" autoComplete="tel" required />
      <Field label="Correo" name="email" type="email" autoComplete="email" required />
      <Field
        label="Contraseña (mín. 8)"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        required
      />
      <label className="flex min-h-11 items-start gap-3 text-sm text-muted-foreground">
        <input type="checkbox" name="accept" className="mt-1 size-4 accent-[var(--primary)]" required />
        <span>
          Acepto la{" "}
          <Link href="/politicas#privacidad" className="underline" target="_blank">
            política de privacidad
          </Link>
          . Solo usamos mi nombre, teléfono y dirección para gestionar pedidos.
        </span>
      </label>
      <Submit pending={pending}>Crear cuenta</Submit>
      <p className="text-center text-sm text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link href="/ingresar" className="text-primary hover:underline">
          Ingresar
        </Link>
      </p>
    </form>
  );
}

export function ResetRequestForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <Feedback state={state} />
      <Field label="Correo" name="email" type="email" autoComplete="email" required />
      <Submit pending={pending}>Enviar enlace</Submit>
      <Link href="/ingresar" className="text-center text-sm text-muted-foreground hover:text-foreground">
        Volver a ingresar
      </Link>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <Feedback state={state} />
      <Field
        label="Nueva contraseña (mín. 8)"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        required
      />
      <Submit pending={pending}>Guardar contraseña</Submit>
    </form>
  );
}
