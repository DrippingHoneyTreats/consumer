/** Currency helpers — API amounts are integer kobo. */

export function formatNgn(kobo: number): string {
  const naira = (kobo ?? 0) / 100;
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(naira);
}

/**
 * Starting price of an item. With several sizes at different prices the card
 * says "From ₦lowest"; the exact price shows once a size is picked.
 */
export function itemPrice(item: { basePrice: number; variants?: { price: number }[] | null }): {
  amount: number;
  from: boolean;
} {
  const prices = (item.variants ?? []).map((v) => v.price).filter((p) => p > 0);
  if (!prices.length) return { amount: item.basePrice, from: false };
  const min = Math.min(...prices);
  return { amount: min, from: prices.some((p) => p !== min) };
}

/** "From ₦1,500" or "₦1,500" — for places with room for one line of text. */
export function itemPriceLabel(item: Parameters<typeof itemPrice>[0]): string {
  const { amount, from } = itemPrice(item);
  return from ? `From ${formatNgn(amount)}` : formatNgn(amount);
}

/** "Morning Mart" / "Afternoon Mart" / "Evening Mart" — or "Good evening" with no name. */
export function greetingForNow(name?: string | null): string {
  const hour = new Date().getHours();
  const part = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${part} ${first}` : `Good ${part.toLowerCase()}`;
}

export function titleFromSlug(slug: string): string {
  return decodeURIComponent(slug)
    .split("-")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

export function maskContact(contact: string): string {
  if (contact.includes("@")) {
    const [user, domain] = contact.split("@");
    return `${user.slice(0, 2)}***@${domain}`;
  }
  if (contact.length < 6) return contact;
  return `${contact.slice(0, 4)}***${contact.slice(-3)}`;
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    draft: "Not paid yet",
    pending_payment: "Awaiting payment",
    placed: "Order placed",
    seen: "We've got your order",
    accepted: "Accepted",
    preparing: "Being prepared",
    ready_for_delivery: "Ready for delivery",
    out_for_delivery: "On its way",
    delivered: "Delivered",
    cancelled: "Cancelled",
    payment_failed: "Payment failed",
    submitted: "Submitted",
    reviewing: "Reviewing",
    quote_sent: "Quote sent",
    confirmed: "Confirmed",
    completed: "Completed",
    available: "Available",
    few_left: "Few left",
    sold_out: "Sold out",
    pre_order: "Pre-order",
  };
  return map[status] ?? status.replaceAll("_", " ");
}

/** Placeholder numbers from templates/seed data must never reach customers. */
const PLACEHOLDER_NUMBERS = new Set(["2348000000000", "08000000000", "8000000000"]);

/** Digits-only WhatsApp number, or null if empty / too short / a placeholder. */
export function cleanWhatsapp(phone?: string | null): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10 || PLACEHOLDER_NUMBERS.has(digits)) return null;
  return digits;
}

/**
 * The business WhatsApp ("Dripping Honey Treats", 0815 464 3603), digits only.
 * Lives in code so every page agrees; the number in admin settings can still override it.
 */
export const BUSINESS_WHATSAPP = "2348154643603";
export const BUSINESS_WHATSAPP_NAME = "Dripping Honey Treats";
/** "0815 464 3603" for display. */
export const BUSINESS_WHATSAPP_DISPLAY = "0815 464 3603";
export const BUSINESS_EMAIL = "hello@drippinghoneytreats.com";

/** "Chat with us" WhatsApp link: the number from admin settings if given, else the business number. */
export function contactLink(text: string, phone?: string | null): string {
  return whatsappLink(cleanWhatsapp(phone) ?? BUSINESS_WHATSAPP, text);
}

export function whatsappLink(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, "");
  const q = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${digits}${q}`;
}
