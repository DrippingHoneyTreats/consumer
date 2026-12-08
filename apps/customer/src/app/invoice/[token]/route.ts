import { NextResponse, type NextRequest } from "next/server";
import { orderIdFromDocumentToken } from "@/server/documents";
import { env } from "@/server/env";
import { HttpError } from "@/server/http";
import { orderDocumentHtml } from "@/server/notify/templates";
import { getOrder, orderContact } from "@/server/services/orders";

/**
 * The invoice (or, once paid, the receipt) for an order staff entered. Linked
 * from the WhatsApp message / email; "Download PDF" uses the browser's print.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function notFoundPage() {
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link not found</title></head>
<body style="font-family:Helvetica,Arial,sans-serif;padding:40px 20px;text-align:center;color:#2B2B2B">
<h1 style="font-size:22px">This link isn't valid</h1>
<p>Please message Dripping Honey Treats on WhatsApp (0815 464 3603) and we'll send it again.</p></body></html>`,
    { status: 404, headers },
  );
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const orderId = orderIdFromDocumentToken(token);
  if (!orderId) return notFoundPage();
  try {
    const order = await getOrder(orderId);
    if (order.source !== "admin") return notFoundPage();
    const customer = await orderContact(order);
    const html = orderDocumentHtml(
      { appUrl: env.appUrl, adminUrl: env.adminUrl, logoUrl: env.emailLogoUrl || undefined },
      {
        kind: order.paidAt ? "receipt" : "invoice",
        order,
        customer,
        url: `${env.appUrl}/invoice/${token}`,
      },
      { web: true },
    );
    return new NextResponse(html, { headers });
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return notFoundPage();
    throw e;
  }
}
