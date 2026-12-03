import { formatMoney } from "@/lib/format/money";
import { cn } from "@/lib/utils";

export function Price({
  amount,
  compareAt,
  symbol,
  from = false,
  className,
}: {
  amount: number;
  compareAt?: number | null;
  symbol?: string;
  from?: boolean;
  className?: string;
}) {
  const onSale = compareAt != null && compareAt > amount;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}>
      <span className="font-semibold tabular-nums">
        {from && <span className="mr-1 text-xs font-normal text-muted-foreground">Desde</span>}
        {formatMoney(amount, symbol)}
      </span>
      {onSale && (
        <span className="text-xs text-muted-foreground tabular-nums line-through">
          {formatMoney(compareAt, symbol)}
        </span>
      )}
    </span>
  );
}
