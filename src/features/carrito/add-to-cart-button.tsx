"use client";

import { Plus, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CartItem } from "./cart-math";
import { useCart } from "./store";

export function AddToCartButton({
  item,
  className,
  size = "default",
  label = "Agregar",
  openCart = true,
}: {
  item: CartItem;
  className?: string;
  size?: "default" | "sm" | "lg";
  label?: string;
  openCart?: boolean;
}) {
  const add = useCart((s) => s.add);
  const setOpen = useCart((s) => s.setOpen);

  return (
    <Button
      type="button"
      size={size}
      className={cn("min-h-11 gap-1.5", className)}
      aria-label={`${label}: ${item.name} ${item.variantLabel}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        add(item);
        if (openCart) setOpen(true);
        else toast.success(`${item.name} agregado al carrito`);
      }}
    >
      {size === "lg" ? <ShoppingBag className="size-4" /> : <Plus className="size-4" />}
      {label}
    </Button>
  );
}
