"use client";

import { useQuery } from "@tanstack/react-query";
import { formatMoney } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { fetchCustomerCredit } from "./queries";

export function useCustomerCredit(customerId: string | null | undefined) {
  return useQuery({
    queryKey: ["customer-credit", customerId],
    queryFn: () => fetchCustomerCredit(customerId!),
    enabled: Boolean(customerId),
    staleTime: 30_000,
  });
}

/** Línea corta con saldo y crédito disponible del cliente del ticket. */
export function CustomerCreditLine({ customerId, currencySymbol }: { customerId: string; currencySymbol: string }) {
  const { data } = useCustomerCredit(customerId);
  if (!data) return null;
  const money = (v: number) => formatMoney(v, currencySymbol);
  const parts = [
    data.balance > 0 ? `Debe ${money(data.balance)}` : "Sin saldo pendiente",
    data.limit === 0
      ? "sin crédito"
      : data.available === null
        ? "crédito sin tope"
        : `disponible ${money(data.available)}`,
  ];
  return (
    <p
      className={cn("text-xs text-muted-foreground", data.overdue > 0 && "font-medium text-destructive")}
      data-testid="customer-credit"
    >
      {parts.join(" · ")}
      {data.overdue > 0 && ` · vencido ${money(data.overdue)}`}
    </p>
  );
}
