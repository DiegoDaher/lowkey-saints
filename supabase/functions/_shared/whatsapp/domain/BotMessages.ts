import type { ChannelSettings } from "./ChannelSettings.ts";
import { replyId } from "./ConversationContext.ts";
import {
  buttons,
  ctaUrl,
  image,
  list,
  text,
  type ListRow,
  type OutboundMessage,
} from "./OutboundMessage.ts";

/** Rows per list page: the tenth row is "Ver más". */
export const PAGE_ROWS = 9;

type Money = { toString(): string };

export function formatMoney(value: Money, currency = "MXN") {
  const amount = Number(value.toString());
  return (
    "$" +
    amount.toLocaleString("es-MX", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) +
    " " +
    currency
  );
}

export function formatDeadline(date: Date) {
  return date.toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const mainButtons = [
  { id: replyId.catalog, title: "Ver catálogo" },
  { id: replyId.orders, title: "Mi pedido" },
  { id: replyId.human, title: "Hablar con alguien" },
];

export function welcome(
  settings: ChannelSettings,
  firstTime: boolean
): OutboundMessage[] {
  const body = firstTime
    ? `${settings.greeting}\n\nEscribe BAJA cuando quieras dejar de recibir mensajes.`
    : "¿Qué te gustaría hacer?";
  return [buttons(body, mainButtons, settings.storeName)];
}

export const menuOnly = (body: string): OutboundMessage =>
  buttons(body, mainButtons);

export function categories(
  items: { slug: string; name: string }[]
): OutboundMessage[] {
  const rows: ListRow[] = [
    { id: replyId.category(null), title: "Todo el catálogo" },
    ...items.slice(0, PAGE_ROWS).map((c) => ({
      id: replyId.category(c.slug),
      title: c.name,
    })),
  ];
  return [list("Elige una categoría:", "Ver categorías", "Categorías", rows)];
}

export function products(
  items: { id: string; name: string; price: Money }[],
  slug: string | null,
  page: number,
  hasMore: boolean
): OutboundMessage[] {
  if (!items.length)
    return [
      menuOnly(
        page > 1
          ? "Ya no hay más prendas en esta lista."
          : "Por ahora no hay prendas disponibles aquí."
      ),
    ];
  const rows: ListRow[] = items.map((p) => ({
    id: replyId.product(p.id),
    title: p.name,
    description: formatMoney(p.price),
  }));
  if (hasMore)
    rows.push({
      id: replyId.category(slug, page + 1),
      title: "Ver más",
      description: "Siguiente página",
    });
  return [
    list("Estas prendas están disponibles:", "Ver prendas", "Prendas", rows),
  ];
}

export type ProductDetail = {
  id: string;
  name: string;
  description: string;
  price: Money;
  /** Only JPEG or PNG: WhatsApp image messages reject WebP. */
  imageUrl: string | null;
  /** Product page on the website; its preview shows the photo. */
  pageUrl: string | null;
  variants: { id: string; size: string; color: string; stock: number }[];
};

export function product(
  detail: ProductDetail,
  page: number,
  hasMore: boolean
): OutboundMessage[] {
  const out: OutboundMessage[] = [];
  const summary = `*${detail.name}*\n${formatMoney(detail.price)}${
    detail.description ? "\n\n" + detail.description.slice(0, 300) : ""
  }`;
  if (page === 1)
    out.push(
      detail.imageUrl
        ? image(detail.imageUrl, summary)
        : detail.pageUrl
          ? text(`${summary}\n\nFotos y medidas: ${detail.pageUrl}`, true)
          : text(summary)
    );
  if (!detail.variants.length) {
    out.push(menuOnly("Esta prenda se agotó en todas sus tallas."));
    return out;
  }
  const rows: ListRow[] = detail.variants.map((v) => ({
    id: replyId.variant(v.id),
    title: `${v.size} · ${v.color}`,
    description: v.stock <= 3 ? `Últimas ${v.stock} piezas` : "Disponible",
  }));
  if (hasMore)
    rows.push({
      id: replyId.product(detail.id, page + 1),
      title: "Ver más",
      description: "Más tallas y colores",
    });
  out.push(
    list("Elige talla y color:", "Ver tallas", "Tallas y colores", rows)
  );
  return out;
}

export function quantity(label: string, stock: number): OutboundMessage[] {
  const options = [1, 2, 3].filter((n) => n <= stock);
  return [
    buttons(
      `¿Cuántas piezas de ${label}?`,
      options.map((n) => ({
        id: replyId.quantity(n),
        title: n === 1 ? "1 pieza" : `${n} piezas`,
      }))
    ),
  ];
}

export function cart(
  lines: { label: string; quantity: number; unitPrice: Money }[],
  note?: string
): OutboundMessage[] {
  if (!lines.length)
    return [
      buttons(
        note ? note + "\n\nTu bolsa está vacía." : "Tu bolsa está vacía.",
        [{ id: replyId.catalog, title: "Ver catálogo" }]
      ),
    ];
  const total = lines.reduce(
    (sum, l) => sum + Number(l.unitPrice.toString()) * l.quantity,
    0
  );
  const body = [
    ...(note ? [note, ""] : []),
    "*Tu bolsa*",
    ...lines.map(
      (l) => `${l.quantity} × ${l.label} — ${formatMoney(l.unitPrice)}`
    ),
    "",
    `Total estimado: ${formatMoney(total)}`,
    "El precio y las existencias se confirman al apartar.",
  ].join("\n");
  return [
    buttons(body, [
      { id: replyId.cart("hold"), title: "Apartar" },
      { id: replyId.cart("more"), title: "Seguir comprando" },
      { id: replyId.cart("clear"), title: "Vaciar bolsa" },
    ]),
  ];
}

export function payChoice(onlineAvailable: boolean): OutboundMessage[] {
  const options = [
    ...(onlineAvailable
      ? [{ id: replyId.pay("STRIPE"), title: "Pagar en línea" }]
      : []),
    { id: replyId.pay("WHATSAPP"), title: "Pagar en persona" },
    { id: replyId.cart("view"), title: "Ver mi bolsa" },
  ];
  return [
    buttons(
      "¿Cómo quieres pagar? Apartamos tus prendas por 24 horas." +
        (onlineAvailable ? " En línea aceptamos tarjeta y SPEI." : ""),
      options
    ),
  ];
}

export const askName = (): OutboundMessage[] => [
  text("¿A nombre de quién apartamos el pedido? Escribe tu nombre."),
];
export const askEmail = (): OutboundMessage[] => [
  text("Escribe tu correo para enviarte el recibo del pago en línea."),
];
export const invalidAnswer = (field: "name" | "email"): OutboundMessage[] => [
  text(
    field === "email"
      ? "Ese correo no parece válido. Revísalo e inténtalo de nuevo."
      : "Escribe solo tu nombre, por favor."
  ),
];

type OrderSummary = {
  orderNumber: number;
  totalAmount: Money;
  currency: string;
  expiresAt: Date;
};

export function onlineOrder(
  order: OrderSummary,
  checkoutUrl: string
): OutboundMessage[] {
  return [
    ctaUrl(
      `Apartamos tu pedido #${order.orderNumber} por ${formatMoney(
        order.totalAmount,
        order.currency
      )}.\nPaga antes del ${formatDeadline(
        order.expiresAt
      )}; después las prendas se liberan.`,
      "Pagar ahora",
      checkoutUrl
    ),
  ];
}

export function inPersonOrder(
  order: OrderSummary,
  settings: ChannelSettings
): OutboundMessage[] {
  return [
    text(
      `Apartamos tu pedido #${order.orderNumber} por ${formatMoney(
        order.totalAmount,
        order.currency
      )} hasta el ${formatDeadline(order.expiresAt)}.\n\n${
        settings.handoffMessage
      }\nHorario: ${settings.businessHours}.`
    ),
  ];
}

export function orders(
  items: {
    orderNumber: number;
    status: string;
    paymentStatus: string;
    totalAmount: Money;
    currency: string;
    expiresAt: Date;
  }[]
): OutboundMessage[] {
  if (!items.length)
    return [menuOnly("No encontramos pedidos hechos desde este número.")];
  const label = (o: (typeof items)[number]) => {
    if (o.status === "PENDING_PAYMENT")
      return o.paymentStatus === "AWAITING_TRANSFER"
        ? "esperando tu transferencia"
        : `apartado hasta el ${formatDeadline(o.expiresAt)}`;
    if (o.status === "CONFIRMED") return "pagado, en preparación";
    if (o.status === "SHIPPED") return "entregado o en camino";
    return "cancelado";
  };
  return [
    menuOnly(
      "*Tus pedidos recientes*\n" +
        items
          .map(
            (o) =>
              `#${o.orderNumber} · ${formatMoney(o.totalAmount, o.currency)} · ${label(o)}`
          )
          .join("\n")
    ),
  ];
}

export const handoff = (settings: ChannelSettings): OutboundMessage[] => [
  text(`${settings.handoffMessage}\nHorario: ${settings.businessHours}.`),
];

export const optedOut = (): OutboundMessage[] => [
  text(
    "Listo, ya no te enviaremos mensajes automáticos. Escribe ALTA si quieres volver a usarlos."
  ),
];

export const fallback = (): OutboundMessage[] => [
  menuOnly("No entendí tu mensaje. Usa los botones para continuar:"),
];

export function paymentNotice(
  outcome: "PAID" | "FAILED",
  orderNumber: number
): OutboundMessage[] {
  return [
    outcome === "PAID"
      ? text(
          `¡Recibimos tu pago! Tu pedido #${orderNumber} está confirmado. Te avisaremos cuando esté listo para entrega.`
        )
      : menuOnly(
          `El pago del pedido #${orderNumber} no se completó y el apartado se liberó.`
        ),
  ];
}
