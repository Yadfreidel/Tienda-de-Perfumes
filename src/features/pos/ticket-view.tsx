/**
 * Ticket para impresora térmica (58 u 80 mm). Blanco y negro, letra monoespaciada
 * y sin depender del tema: así sale igual en cualquier impresora.
 */
/* eslint-disable @next/next/no-img-element -- el logo se imprime tal cual, sin optimizador */
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { formatPhone } from "@/lib/format/phone";
import type { TicketData } from "./ticket-data";
import { PAYMENT_METHODS, qtyLabel } from "./ticket-math";

export function TicketView({ data, width }: { data: TicketData; width: 58 | 80 }) {
  const { invoice: inv, items, payments, settings } = data;
  const money = (v: number | string) => formatMoney(v, settings.currency_symbol);
  const small = width === 58;
  const discounts = Number(inv.line_discount_total) + Number(inv.invoice_discount);

  return (
    <article
      className="ticket mx-auto bg-white font-mono text-black"
      style={{
        width: `${width}mm`,
        padding: small ? "2mm" : "3mm",
        fontSize: small ? "10px" : "11.5px",
        lineHeight: 1.35,
      }}
    >
      <header className="text-center">
        {data.logoUrl && (
          <img src={data.logoUrl} alt="" className="mx-auto mb-1 grayscale" style={{ maxHeight: small ? 40 : 56 }} />
        )}
        <p className="font-bold uppercase" style={{ fontSize: "1.15em" }}>
          {settings.business_name}
        </p>
        {settings.rnc && <p>RNC: {settings.rnc}</p>}
        {settings.address && <p>{settings.address}</p>}
        {(settings.phone || settings.whatsapp_number) && (
          <p>Tel.: {formatPhone(settings.phone ?? settings.whatsapp_number)}</p>
        )}
      </header>

      <Rule />
      <p className="text-center font-bold">
        {inv.status === "voided" ? "FACTURA ANULADA" : "FACTURA"} {inv.code}
      </p>
      <p className="text-center" style={{ fontSize: "0.9em" }}>
        Comprobante interno, sin valor fiscal
      </p>
      <Rule />
      <Row label="Fecha" value={formatDateTime(inv.created_at, settings.timezone)} />
      <Row label="Cajero" value={data.cashierName} />
      <Row label="Cliente" value={inv.customer_name} />
      {inv.customer_rnc && <Row label="RNC/Céd." value={inv.customer_rnc} />}
      {inv.price_list === "wholesale" && <Row label="Precio" value="Mayorista" />}
      <Rule />

      <ul>
        {items.map((it) => (
          <li key={it.line_no} className="mb-1">
            <p className="font-bold">{it.product_name}</p>
            <p>{it.variant_label}</p>
            <div className="flex justify-between gap-2">
              <span>
                {qtyLabel(it.sale_unit, it.quantity)} × {money(it.unit_price)}
              </span>
              <span>{money(Number(it.line_total) + Number(it.discount))}</span>
            </div>
            {Number(it.discount) > 0 && <Row label="  Descuento" value={`-${money(it.discount)}`} />}
            {Number(it.returned_quantity) > 0 && (
              <p style={{ fontSize: "0.9em" }}>Devuelto: {qtyLabel(it.sale_unit, it.returned_quantity)}</p>
            )}
          </li>
        ))}
      </ul>
      <Rule />

      <Row label="Subtotal" value={money(Number(inv.subtotal) + Number(inv.line_discount_total))} />
      {discounts > 0 && <Row label="Descuentos" value={`-${money(discounts)}`} />}
      {Number(inv.shipping_cost) > 0 && <Row label="Envío" value={money(inv.shipping_cost)} />}
      <Row
        label={`ITBIS ${Number(inv.tax_rate)}%${inv.prices_include_tax ? " (incluido)" : ""}`}
        value={money(inv.tax_total)}
      />
      <div className="mt-1 flex justify-between font-bold" style={{ fontSize: "1.25em" }}>
        <span>TOTAL</span>
        <span>{money(inv.total)}</span>
      </div>
      <Rule />

      {payments.map((p, i) => (
        <Row
          key={i}
          label={`${p.kind === "refund" ? "Reembolso " : ""}${PAYMENT_METHODS[p.method]}${p.reference ? ` (${p.reference})` : ""}`}
          value={money(p.method === "cash" && p.tendered ? p.tendered : p.amount)}
        />
      ))}
      {Number(inv.change_given) > 0 && <Row label="Vuelto" value={money(inv.change_given)} />}
      {Number(inv.refunded_total) > 0 && inv.status !== "voided" && (
        <Row label="Devuelto" value={`-${money(inv.refunded_total)}`} />
      )}
      {Number(inv.balance) > 0 && (
        <div className="flex justify-between font-bold">
          <span>Pendiente (crédito)</span>
          <span>{money(inv.balance)}</span>
        </div>
      )}
      {inv.status === "voided" && inv.void_reason && <p className="mt-1">Motivo de anulación: {inv.void_reason}</p>}

      <Rule />
      <footer className="text-center">
        {settings.ticket_footer && <p>{settings.ticket_footer}</p>}
        {settings.slogan && !settings.ticket_footer?.includes(settings.slogan) && (
          <p className="italic">{settings.slogan}</p>
        )}
      </footer>
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="whitespace-pre">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

function Rule() {
  return <hr className="my-1.5 border-0 border-t border-dashed border-black" />;
}
