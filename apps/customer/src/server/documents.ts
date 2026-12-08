import "server-only";
import { env } from "./env";
import { signToken, verifyToken } from "./session";

/**
 * Public, unguessable links to an order's invoice/receipt (staff orders), so
 * customers without an account can open, print or save it as a PDF.
 */
type DocToken = { doc: string; exp: number };

const TWO_YEARS_S = 2 * 365 * 24 * 60 * 60;

export function orderDocumentUrl(orderId: string): string {
  const token = signToken({ doc: orderId, exp: Math.floor(Date.now() / 1000) + TWO_YEARS_S } satisfies DocToken);
  return `${env.appUrl}/invoice/${token}`;
}

/** The order id a document link points to, or null if the link is invalid/expired. */
export function orderIdFromDocumentToken(token: string): string | null {
  return verifyToken<DocToken>(token)?.doc ?? null;
}
