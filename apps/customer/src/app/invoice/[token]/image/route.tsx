import { ImageResponse } from "next/og";
import { NextResponse, type NextRequest } from "next/server";
import { orderIdFromDocumentToken } from "@/server/documents";
import { env } from "@/server/env";
import { HttpError } from "@/server/http";
import { DOC_BUSINESS, dmy, money as naira } from "@/server/notify/templates";
import { getOrder, orderContact, type OrderRow } from "@/server/services/orders";

/**
 * The invoice (or, once paid, the receipt) as a PNG, so it shows straight in
 * the customer's WhatsApp chat. Same layout as the web/PDF version at
 * /invoice/[token]. Public by its unguessable link, like that page.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const W = 1080;
const C = { deep: "#3F5F46", text: "#2B2B2B", muted: "#6B6B6B", band: "#F1F1F1", border: "#DDDDDD", cream: "#F7F3EE", danger: "#B42318" };

type Font = { name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" };
let fontCache: Font[] | null = null;

/**
 * Montserrat (the site font; has ₦ and a bold weight), served from /public/fonts.
 * Kept in memory after the first load. Empty if it can't be fetched.
 */
async function fonts(): Promise<Font[]> {
  if (fontCache) return fontCache;
  try {
    const load = async (weight: 400 | 700): Promise<Font> => {
      const res = await fetch(`${env.appUrl}/fonts/montserrat-${weight}.ttf`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`font ${res.status}`);
      return { name: "Montserrat", data: await res.arrayBuffer(), weight, style: "normal" };
    };
    fontCache = await Promise.all([load(400), load(700)]);
    return fontCache;
  } catch (e) {
    console.warn("[invoice image] fonts unavailable:", (e as Error).message);
    return [];
  }
}

/** Logo as a data URL; the image still renders without it if it can't be loaded. */
async function logoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(env.emailLogoUrl || `${env.appUrl}/assets/logo/logo.png`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") || "image/png";
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div style={{ display: "flex", background: C.band, borderLeft: `1px solid ${C.border}`, borderRight: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
      <div style={{ display: "flex", flex: 1, justifyContent: "flex-end", padding: "16px 20px", fontSize: 24, fontWeight: 700, borderRight: `1px solid ${C.border}` }}>{label}</div>
      <div style={{ display: "flex", width: 260, justifyContent: "center", padding: "16px 20px", fontSize: bold ? 27 : 24, fontWeight: 700 }}>{value}</div>
    </div>
  );
}

function render(
  order: OrderRow,
  customer: { fullName?: string | null; phone?: string | null; email?: string | null },
  logo: string | null,
  hasFonts: boolean,
) {
  // The fallback font has no ₦ sign.
  const money = (kobo: number) => (hasFonts ? naira(kobo) : naira(kobo).replace("₦", "NGN "));
  const paid = Boolean(order.paidAt);
  const kind = paid ? "Receipt" : "Invoice";
  const pickup = order.fulfillment === "pickup";
  const snap = order.addressSnapshot ?? {};
  const address = typeof snap.formattedAddress === "string" ? snap.formattedAddress.replace(/^Pickup · /, "") : "";
  const to = [customer.fullName, customer.phone, customer.email, pickup ? "Pickup" : address].filter(Boolean) as string[];
  const payTo = !paid ? order.payTo : null;
  const totals: [string, string][] = [["Sub Total", money(order.subtotal)]];
  if (!pickup) totals.push(["Delivery", order.deliveryFee ? money(order.deliveryFee) : "Paid to rider"]);
  if (order.discount) totals.push(["Discount", `−${money(order.discount)}`]);
  const channel = order.contactChannel === "email" ? "by email" : "on WhatsApp";
  const closing = paid
    ? `Thank you! We've received your payment. We'll keep in touch with you ${channel} about your order.`
    : payTo
      ? `Please pay into the account above and use ${order.orderNo} as your payment reference.`
      : `To pay, message Dripping Honey Treats on WhatsApp (${DOC_BUSINESS.whatsapp}) for our account details.`;

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#FFFFFF", padding: "56px 60px", color: C.text, fontFamily: hasFonts ? "Montserrat" : "sans-serif" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- next/og renders plain <img> */}
          {logo ? <img src={logo} width={96} height={96} style={{ borderRadius: 20 }} alt="" /> : null}
          <div style={{ display: "flex", marginTop: 12, fontSize: 32, fontWeight: 700, color: C.deep }}>Dripping Honey Treats</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <div
            style={{
              display: "flex",
              padding: "8px 22px",
              border: `3px solid ${paid ? C.deep : C.danger}`,
              borderRadius: 10,
              fontSize: 26,
              fontWeight: 800,
              letterSpacing: 4,
              color: paid ? C.deep : C.danger,
            }}
          >
            {paid ? "PAID" : "UNPAID"}
          </div>
          <div style={{ display: "flex", marginTop: 16, fontSize: 24, fontWeight: 700 }}>Dripping Honey Treats</div>
          {[DOC_BUSINESS.address, `WhatsApp: ${DOC_BUSINESS.whatsapp}`, DOC_BUSINESS.email, DOC_BUSINESS.site].map((l) => (
            <div key={l} style={{ display: "flex", marginTop: 4, fontSize: 20, color: C.muted }}>
              {l}
            </div>
          ))}
        </div>
      </div>

      {/* Number + dates */}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 34, padding: "26px 30px", background: C.band }}>
        <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>{`${kind} #${order.orderNo}`}</div>
        <div style={{ display: "flex", marginTop: 10, fontSize: 23 }}>{`Invoice Date: ${dmy(order.createdAt)}`}</div>
        {paid ? <div style={{ display: "flex", marginTop: 6, fontSize: 23 }}>{`Payment Date: ${dmy(order.paidAt!)}`}</div> : null}
      </div>

      {/* Invoiced to / Pay to */}
      <div style={{ display: "flex", marginTop: 34, gap: 24 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", fontSize: 24, fontWeight: 700 }}>{paid ? "Received From" : "Invoiced To"}</div>
          {to.map((l) => (
            <div key={l} style={{ display: "flex", marginTop: 6, fontSize: 22 }}>
              {l}
            </div>
          ))}
        </div>
        {payTo ? (
          <div style={{ display: "flex", flexDirection: "column", width: 430, padding: "20px 24px", background: C.cream, border: `1px solid #ECE6DE` }}>
            <div style={{ display: "flex", fontSize: 24, fontWeight: 700 }}>Pay To</div>
            <div style={{ display: "flex", marginTop: 6, fontSize: 22 }}>{payTo.bank}</div>
            <div style={{ display: "flex", marginTop: 4, fontSize: 38, fontWeight: 700, letterSpacing: 1 }}>{payTo.accountNumber}</div>
            <div style={{ display: "flex", marginTop: 4, fontSize: 22 }}>{payTo.accountName}</div>
            <div style={{ display: "flex", marginTop: 6, fontSize: 20, color: C.muted }}>{`Reference: ${order.orderNo}`}</div>
          </div>
        ) : null}
      </div>

      {/* Items */}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
        <div style={{ display: "flex", background: C.band, border: `1px solid ${C.border}` }}>
          <div style={{ display: "flex", flex: 1, justifyContent: "center", padding: "16px 20px", fontSize: 24, fontWeight: 700, borderRight: `1px solid ${C.border}` }}>Description</div>
          <div style={{ display: "flex", width: 260, justifyContent: "center", padding: "16px 20px", fontSize: 24, fontWeight: 700 }}>Total</div>
        </div>
        {order.items.map((i) => (
          <div key={i.id} style={{ display: "flex", borderLeft: `1px solid ${C.border}`, borderRight: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "16px 20px", borderRight: `1px solid ${C.border}` }}>
              <div style={{ display: "flex", fontSize: 23 }}>{`${i.nameSnapshot} × ${i.qty}`}</div>
              {i.note ? <div style={{ display: "flex", marginTop: 4, fontSize: 19, color: C.muted }}>{i.note}</div> : null}
            </div>
            <div style={{ display: "flex", width: 260, justifyContent: "center", padding: "16px 20px", fontSize: 23 }}>{money(i.unitPrice * i.qty)}</div>
          </div>
        ))}
        {totals.map(([k, v]) => (
          <Row key={k} label={k} value={v} />
        ))}
        <Row label={paid ? "Total Paid" : "Total Due"} value={money(order.total)} bold />
      </div>

      <div style={{ display: "flex", marginTop: 30, fontSize: 22, lineHeight: 1.5 }}>{closing}</div>
      <div style={{ display: "flex", marginTop: "auto", justifyContent: "center", fontSize: 19, color: C.muted }}>
        {`Generated on ${dmy(new Date())} · ${DOC_BUSINESS.site}`}
      </div>
    </div>
  );
}

/** Tall enough for every row, so nothing is cut off and there's little blank space. */
function heightFor(order: OrderRow): number {
  const paid = Boolean(order.paidAt);
  const notes = order.items.filter((i) => i.note).length;
  const totalRows = 2 + (order.fulfillment === "pickup" ? 0 : 1) + (order.discount ? 1 : 0);
  const toBlock = paid ? 230 : 300;
  return 112 + 210 + 34 + (paid ? 180 : 140) + 34 + toBlock + 34 + 64 + order.items.length * 66 + notes * 28 + totalRows * 64 + 40 + 70;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const orderId = orderIdFromDocumentToken(token);
  if (!orderId) return new NextResponse("Not found", { status: 404 });
  try {
    const order = await getOrder(orderId);
    if (order.source !== "admin") return new NextResponse("Not found", { status: 404 });
    const [customer, logo, loaded] = await Promise.all([orderContact(order), logoDataUrl(), fonts()]);
    const name = `${order.paidAt ? "Receipt" : "Invoice"}-${order.orderNo}.png`;
    return new ImageResponse(render(order, customer, logo, loaded.length > 0), {
      width: W,
      height: heightFor(order),
      fonts: loaded.length ? loaded : undefined,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
        "Content-Disposition": `inline; filename="${name}"`,
        // The admin app (another origin) fetches it to share or download.
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return new NextResponse("Not found", { status: 404 });
    throw e;
  }
}
