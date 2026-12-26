import { z } from "zod";
import { AppError } from "../../AppError.ts";
import { ProviderError } from "../../restock/infra/ResendMailer.ts";
import * as screens from "../domain/BotMessages.ts";
import type { ChannelSettings } from "../domain/ChannelSettings.ts";
import {
  addToCart,
  emptyContext,
  parseReplyId,
  type ConversationContext,
  type ReplyAction,
} from "../domain/ConversationContext.ts";
import {
  cleanName,
  isContextExpired,
  isHandoffExpired,
  MAX_INVALID_ANSWERS,
  MAX_MISSES,
  requireConversationTransition,
  textIntent,
  type ConversationState,
} from "../domain/ConversationPolicy.ts";
import type { InboundContent } from "../domain/InboundMessage.ts";
import type { OutboundMessage } from "../domain/OutboundMessage.ts";
import type { BotStore } from "./BotStore.ts";

export type BotInput = {
  conversationId: string;
  state: ConversationState;
  context: ConversationContext;
  lastActivityAt: Date;
  handoffAt: Date | null;
  lastOperatorReplyAt: Date | null;
  contact: {
    waId: string;
    profileName: string | null;
    optInAt: Date | null;
    optedOutAt: Date | null;
  };
  settings: ChannelSettings;
  content: InboundContent;
  now: Date;
};

export type BotDecision = {
  state: ConversationState;
  context: ConversationContext;
  messages: OutboundMessage[];
  /** Short machine-readable reason, stored in the audit trail. */
  trigger: string;
  orderId?: string;
  handoffReason?: string;
  contact?: { optInAt?: Date; optedOutAt?: Date | null };
};

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

/**
 * Deterministic router: buttons, list rows and a few keywords. It never
 * decides prices, stock or order state; those come from BotStore, which wraps
 * the same use cases as the website.
 */
export class BotRouter {
  constructor(private readonly store: BotStore) {}

  async decide(input: BotInput): Promise<BotDecision> {
    const { decision, from } = await this.route(input);
    if (decision.state !== from)
      requireConversationTransition(from, decision.state);
    return decision;
  }

  /** `from` is the state after policy resets (inactivity, expired handoff, opt-in). */
  private async route(
    input: BotInput
  ): Promise<{ decision: BotDecision; from: ConversationState }> {
    const { content, contact, settings, now } = input;
    const intent = content.type === "text" ? textIntent(content.text) : null;

    // Opt-out is honored in every state, handoff included.
    if (intent === "opt-out")
      return {
        from: input.state,
        decision: {
          ...stay(input, "opt-out"),
          messages: contact.optedOutAt ? [] : screens.optedOut(),
          contact: { optedOutAt: now },
        },
      };
    if (contact.optedOutAt) {
      if (intent !== "opt-in")
        return { from: input.state, decision: stay(input, "opted-out:stored") };
      return {
        from: "IDLE",
        decision: {
          state: "IDLE",
          context: emptyContext(),
          messages: screens.welcome(settings, true),
          trigger: "opt-in",
          contact: { optedOutAt: null, optInAt: now },
        },
      };
    }

    let state = effectiveState(input);
    let context = state === input.state ? input.context : emptyContext();
    if (state === "HANDOFF") {
      if (!isHandoffExpired(input.handoffAt, input.lastOperatorReplyAt, now))
        return { from: state, decision: stay(input, "handoff:stored") };
      state = "IDLE";
      context = emptyContext();
    }
    const base = { ...input, state, context };

    const firstTime = !contact.optInAt;
    const decision = await this.handle(base, intent);
    if (!firstTime) return { from: state, decision };
    // First contact: always disclose the automation before anything else.
    const greeting = screens.welcome(settings, true);
    const isMenu =
      decision.trigger === "menu" || decision.trigger === "fallback";
    return {
      from: state,
      decision: {
        ...decision,
        messages: isMenu ? greeting : [...greeting, ...decision.messages],
        contact: { ...decision.contact, optInAt: now },
      },
    };
  }

  private async handle(
    input: BotInput,
    intent: ReturnType<typeof textIntent> | null
  ): Promise<BotDecision> {
    const { content, settings } = input;
    if (content.type === "reply") {
      const action = parseReplyId(content.id);
      if (action) return this.action(input, action);
      return this.fallback(input);
    }
    if (content.type === "media")
      return this.handoff(
        input,
        "media:" + content.mediaType,
        [
          {
            kind: "text",
            text: "Recibimos tu archivo. Una persona del equipo lo revisará; los pagos solo se confirman en nuestro sistema, no por foto.",
          },
        ],
        `Envió ${content.mediaType}`
      );
    if (content.type === "unsupported") return this.fallback(input);

    // Text.
    if (input.state === "AWAITING_DETAILS" && input.context.awaiting)
      return this.answer(input, content.text);
    switch (intent) {
      case "menu":
      case "opt-in":
        return this.menu(input);
      case "human":
        return this.handoff(
          input,
          "text:human",
          screens.handoff(settings),
          "Pidió hablar con una persona"
        );
      case "complaint":
        return this.handoff(
          input,
          "text:complaint",
          screens.handoff(settings),
          "Posible reclamo"
        );
      default:
        return this.fallback(input);
    }
  }

  private menu(input: BotInput): BotDecision {
    return {
      state: "IDLE",
      context: { ...input.context, misses: 0 },
      messages: screens.welcome(input.settings, false),
      trigger: "menu",
    };
  }

  private fallback(input: BotInput): BotDecision {
    const misses = input.context.misses + 1;
    if (misses >= MAX_MISSES)
      return this.handoff(
        input,
        "fallback:handoff",
        screens.handoff(input.settings),
        "El bot no entendió varios mensajes"
      );
    return {
      state: input.state,
      context: { ...input.context, misses },
      messages: screens.fallback(),
      trigger: "fallback",
    };
  }

  private handoff(
    input: BotInput,
    trigger: string,
    messages: OutboundMessage[],
    reason: string,
    orderId?: string
  ): BotDecision {
    return {
      state: "HANDOFF",
      context: {
        ...input.context,
        misses: 0,
        awaiting: undefined,
        invalidAnswers: 0,
      },
      messages,
      trigger,
      handoffReason: reason,
      ...(orderId ? { orderId } : {}),
    };
  }

  private async action(
    input: BotInput,
    action: ReplyAction
  ): Promise<BotDecision> {
    const context = { ...input.context, misses: 0 };
    const next = (
      state: ConversationState,
      messages: OutboundMessage[],
      trigger: string,
      ctx: ConversationContext = context
    ): BotDecision => ({ state, context: ctx, messages, trigger });
    switch (action.type) {
      case "menu":
        return this.menu(input);
      case "human":
        return this.handoff(
          input,
          "button:human",
          screens.handoff(input.settings),
          "Pidió hablar con una persona"
        );
      case "orders":
        return next(
          input.state === "AWAITING_DETAILS" ? "IDLE" : input.state,
          screens.orders(await this.store.recentOrders(input.contact.waId)),
          "orders"
        );
      case "catalog":
        return next(
          "BROWSING",
          screens.categories(await this.store.categories()),
          "catalog"
        );
      case "category": {
        const page = await this.store.products(action.slug, action.page);
        return next(
          "BROWSING",
          screens.products(page.items, action.slug, action.page, page.hasMore),
          "category"
        );
      }
      case "product": {
        const found = await this.store.product(action.productId, action.page);
        if (!found)
          return next(
            "BROWSING",
            [screens.menuOnly("Esta prenda ya no está disponible.")],
            "product:missing"
          );
        return next(
          "VARIANT_SELECT",
          screens.product(found.detail, action.page, found.hasMore),
          "product"
        );
      }
      case "variant": {
        const variant = await this.store.variant(action.variantId);
        if (!variant)
          return next(
            "BROWSING",
            [screens.menuOnly("Esa talla se acaba de agotar.")],
            "variant:sold-out"
          );
        return next(
          "VARIANT_SELECT",
          screens.quantity(variant.label, variant.stock),
          "variant",
          { ...context, pendingVariantId: action.variantId }
        );
      }
      case "quantity": {
        const variantId = context.pendingVariantId;
        const variant = variantId ? await this.store.variant(variantId) : null;
        if (!variantId || !variant)
          return next(
            "BROWSING",
            [screens.menuOnly("Elige de nuevo la prenda, por favor.")],
            "quantity:stale"
          );
        if (action.quantity > variant.stock)
          return next(
            "VARIANT_SELECT",
            screens.quantity(variant.label, variant.stock),
            "quantity:over-stock"
          );
        const added = addToCart(context, {
          variantId,
          quantity: action.quantity,
          label: variant.label,
        });
        if (added === "full" || added === "too-many")
          return this.showCart(
            input,
            context,
            added === "full"
              ? "Tu bolsa ya tiene el máximo de prendas distintas."
              : "No puedes apartar más piezas de esa prenda."
          );
        return this.showCart(input, added, "Agregamos la prenda a tu bolsa.");
      }
      case "cart": {
        if (action.action === "view") return this.showCart(input, context);
        if (action.action === "more")
          return next(
            "BROWSING",
            screens.categories(await this.store.categories()),
            "cart:more"
          );
        if (action.action === "clear")
          return this.showCart(
            input,
            {
              ...context,
              cart: [],
              cartVersion: context.cartVersion + 1,
              pendingVariantId: undefined,
            },
            "Vaciamos tu bolsa."
          );
        // hold: reconfirm stock and price before asking how to pay.
        const checked = await this.reconcile(context);
        if (!checked.context.cart.length || checked.changed)
          return this.showCart(input, checked.context, checked.note);
        return next(
          "CART",
          screens.payChoice(this.store.onlinePayments),
          "cart:hold",
          checked.context
        );
      }
      case "pay": {
        // An old payment button tapped while browsing reconfirms the cart first.
        if (
          !["CART", "AWAITING_DETAILS"].includes(input.state) ||
          !context.cart.length
        )
          return this.showCart(input, context);
        if (action.method === "STRIPE" && !this.store.onlinePayments)
          return next("CART", screens.payChoice(false), "pay:unavailable");
        return this.checkout(input, {
          ...context,
          payWith: action.method,
          invalidAnswers: 0,
        });
      }
    }
  }

  /** Clamps the cart to the current stock; sold-out lines are removed. */
  private async reconcile(context: ConversationContext) {
    const lines = await this.store.cartLines(context.cart);
    const cart = lines
      .map((l) => ({
        variantId: l.variantId,
        label: l.label,
        quantity: Math.min(l.quantity, l.stock),
      }))
      .filter((l) => l.quantity > 0);
    const changed =
      cart.length !== context.cart.length ||
      cart.some((l, i) => l.quantity !== context.cart[i]?.quantity);
    return {
      changed,
      note: changed
        ? "Ajustamos tu bolsa a las existencias actuales. Revísala antes de apartar."
        : undefined,
      context: changed
        ? { ...context, cart, cartVersion: context.cartVersion + 1 }
        : context,
    };
  }

  private async showCart(
    input: BotInput,
    context: ConversationContext,
    note?: string
  ): Promise<BotDecision> {
    const lines = await this.store.cartLines(context.cart);
    return {
      state: context.cart.length ? "CART" : "BROWSING",
      context: { ...context, awaiting: undefined, misses: 0 },
      messages: screens.cart(lines, note),
      trigger: "cart",
    };
  }

  private async answer(input: BotInput, raw: string): Promise<BotDecision> {
    const context = input.context;
    const field = context.awaiting!;
    if (textIntent(raw) === "menu") return this.menu(input);
    const value =
      field === "name" ? cleanName(raw) : (email.safeParse(raw).data ?? null);
    if (!value) {
      const invalidAnswers = context.invalidAnswers + 1;
      if (invalidAnswers >= MAX_INVALID_ANSWERS)
        return this.handoff(
          input,
          "details:handoff",
          screens.handoff(input.settings),
          "No pudo capturar " + (field === "name" ? "su nombre" : "su correo")
        );
      return {
        state: "AWAITING_DETAILS",
        context: { ...context, invalidAnswers },
        messages: screens.invalidAnswer(field),
        trigger: "details:invalid",
      };
    }
    return this.checkout(input, {
      ...context,
      ...(field === "name" ? { clientName: value } : { clientEmail: value }),
      awaiting: undefined,
      invalidAnswers: 0,
    });
  }

  /** Asks for whatever is missing, then holds the stock. */
  private async checkout(
    input: BotInput,
    context: ConversationContext
  ): Promise<BotDecision> {
    const method = context.payWith ?? "WHATSAPP";
    const name =
      context.clientName ??
      (input.contact.profileName ? cleanName(input.contact.profileName) : null);
    if (!name)
      return {
        state: "AWAITING_DETAILS",
        context: { ...context, awaiting: "name" },
        messages: screens.askName(),
        trigger: "details:name",
      };
    if (method === "STRIPE" && !context.clientEmail)
      return {
        state: "AWAITING_DETAILS",
        context: { ...context, clientName: name, awaiting: "email" },
        messages: screens.askEmail(),
        trigger: "details:email",
      };
    let order;
    try {
      order = await this.store.hold({
        conversationId: input.conversationId,
        waId: input.contact.waId,
        clientName: name,
        clientEmail: method === "STRIPE" ? context.clientEmail : undefined,
        method,
        cart: context.cart,
        cartVersion: context.cartVersion,
      });
    } catch (e) {
      if (e instanceof AppError && e.status === 409) {
        // Sold out between the cart and the hold: adjust and reconfirm.
        const checked = await this.reconcile(context);
        return this.showCart(
          input,
          { ...checked.context, payWith: undefined },
          "Una prenda ya no tiene suficientes existencias. Ajustamos tu bolsa; revísala antes de apartar."
        );
      }
      throw e;
    }
    const after: ConversationContext = {
      ...context,
      clientName: name,
      cart: [],
      cartVersion: context.cartVersion + 1,
      pendingVariantId: undefined,
      payWith: undefined,
      awaiting: undefined,
      invalidAnswers: 0,
      misses: 0,
    };
    if (method === "WHATSAPP")
      return this.handoff(
        { ...input, context: after },
        "hold:in-person",
        screens.inPersonOrder(order, input.settings),
        `Pago en persona del pedido #${order.orderNumber}`,
        order.id
      );
    try {
      const url = await this.store.checkoutUrl(order);
      return {
        state: "PAYMENT_PENDING",
        context: after,
        messages: screens.onlineOrder(order, url),
        trigger: "hold:online",
        orderId: order.id,
      };
    } catch (e) {
      if (!(e instanceof ProviderError || e instanceof AppError)) throw e;
      return this.handoff(
        { ...input, context: after },
        "hold:checkout-failed",
        [
          {
            kind: "text",
            text: `Apartamos tu pedido #${order.orderNumber}, pero no pudimos generar el link de pago. Una persona del equipo te lo enviará por aquí.`,
          },
        ],
        `No se generó el link de pago del pedido #${order.orderNumber}`,
        order.id
      );
    }
  }
}

/** The state after inactivity: an abandoned conversation restarts. */
function effectiveState(input: BotInput): ConversationState {
  if (input.state === "HANDOFF") return "HANDOFF";
  return isContextExpired(input.lastActivityAt, input.now)
    ? "IDLE"
    : input.state;
}

function stay(input: BotInput, trigger: string): BotDecision {
  return {
    state: input.state,
    context: input.context,
    messages: [],
    trigger,
  };
}
