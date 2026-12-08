/** How a staff-entered order was paid (shown on the customer's receipt). */
export const PAYMENT_METHODS = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cash", label: "Cash" },
  { value: "pos", label: "POS" },
  { value: "card", label: "Card / payment link" },
  { value: "other", label: "Other" },
] as const;

export const paymentMethodLabel = (m?: string | null) => PAYMENT_METHODS.find((p) => p.value === m)?.label ?? m ?? "";
