import { Badge } from "@/components/ui/badge";
import { isOrderStatus, ORDER_STATUS_CLASSES, ORDER_STATUS_LABELS } from "@/features/pedidos/status";
import { cn } from "@/lib/utils";

export function OrderStatusBadge({ status, className }: { status: string; className?: string }) {
  if (!isOrderStatus(status)) return <Badge variant="outline">{status}</Badge>;
  return (
    <Badge variant="outline" className={cn(ORDER_STATUS_CLASSES[status], className)}>
      {ORDER_STATUS_LABELS[status]}
    </Badge>
  );
}
