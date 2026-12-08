"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Bike, Mail, MessageCircle, Plus, Store, Trash2 } from "lucide-react";
import { apiClient } from "@/lib/api";
import type { Order } from "@/lib/types";
import { formatNgn, statusLabel } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Input, selectClass, textareaClass } from "@/components/ui/Input";
import { toast } from "@/components/ui/Toast";
import { DetailLayout, Fields, PageHeader, Panel } from "@/components/admin/kit";
import { PAYMENT_METHODS } from "@/lib/payment-methods";

type MenuItem = {
  id: string;
  name: string;
  basePrice: number;
  active: boolean;
  status: string;
  variants: { id: string; name: string; price: number }[];
};

/** One pickable menu entry: an item, or one size of it. */
type MenuOption = { key: string; itemId: string; variantId: string | null; label: string; price: number };

type Line = { key: number; menuKey: string; name: string; price: string; qty: string; note: string };

type BankAccount = { id: string; bank: string; accountNumber: string; accountName: string };

type Channel = "whatsapp" | "email";
type Fulfillment = "delivery" | "pickup";

const START_STATUSES = ["accepted", "placed", "preparing", "ready_for_delivery", "out_for_delivery", "delivered", "completed"];

/** "4,500" / "4500.50" → kobo; NaN if not a number. */
const toKobo = (naira: string) => Math.round(Number(naira.replace(/,/g, "").trim() || "0") * 100);

let seq = 1;
const blankLine = (): Line => ({ key: seq++, menuKey: "", name: "", price: "", qty: "1", note: "" });

function Choice<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon: ReactNode }[];
}) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex min-h-12 items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-semibold transition",
            value === o.value ? "border-deep bg-deep text-white" : "border-deep/15 bg-white text-deep hover:border-deep/35",
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function NewStaffOrderPage() {
  const router = useRouter();
  const [menu, setMenu] = useState<MenuOption[]>([]);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [channel, setChannel] = useState<Channel>("whatsapp");

  const [lines, setLines] = useState<Line[]>(() => [blankLine()]);

  const [fulfillment, setFulfillment] = useState<Fulfillment>("delivery");
  const [address, setAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");

  const [status, setStatus] = useState("accepted");
  const [paid, setPaid] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("bank_transfer");
  const [paymentReference, setPaymentReference] = useState("");
  const [discount, setDiscount] = useState("");
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [bankAccountId, setBankAccountId] = useState("");

  useEffect(() => {
    apiClient
      .get<{ items: MenuItem[] }>("/admin/items")
      .then(({ items }) => {
        setMenu(
          items
            .filter((i) => i.active)
            .flatMap((i): MenuOption[] =>
              i.variants?.length
                ? i.variants.map((v) => ({ key: `${i.id}:${v.id}`, itemId: i.id, variantId: v.id, label: `${i.name} · ${v.name}`, price: v.price }))
                : [{ key: i.id, itemId: i.id, variantId: null, label: i.name, price: i.basePrice }],
            ),
        );
      })
      .catch(() => toast.error("Couldn't load the menu. You can still type items in."));
    apiClient
      .get<{ items: BankAccount[] }>("/admin/bank-accounts")
      .then(({ items }) => {
        setAccounts(items);
        setBankAccountId((cur) => cur || items[0]?.id || "");
      })
      .catch(() => toast.error("Couldn't load the bank accounts. Refresh to try again."));
  }, []);

  const menuByKey = useMemo(() => new Map(menu.map((m) => [m.key, m])), [menu]);

  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const pickMenu = (key: number, menuKey: string) => {
    const m = menuByKey.get(menuKey);
    setLine(key, m ? { menuKey, name: m.label, price: String(m.price / 100) } : { menuKey: "" });
  };

  const subtotal = lines.reduce((s, l) => s + (toKobo(l.price) || 0) * (Number(l.qty) || 0), 0);
  const fee = fulfillment === "delivery" ? toKobo(deliveryFee) || 0 : 0;
  const off = Math.min(toKobo(discount) || 0, subtotal + fee);
  const total = subtotal + fee - off;

  const contactTarget = channel === "whatsapp" ? phone.trim() : email.trim();

  async function submit() {
    if (fullName.trim().length < 2) return toast.error("Add the customer's name.");
    if (!contactTarget) return toast.error(channel === "whatsapp" ? "Add the customer's WhatsApp number." : "Add the customer's email.");
    const filled = lines.filter((l) => l.name.trim() || l.price.trim());
    if (!filled.length) return toast.error("Add at least one item.");
    for (const [i, l] of filled.entries()) {
      if (!l.name.trim()) return toast.error(`Item ${i + 1} needs a name.`);
      if (!Number.isFinite(toKobo(l.price)) || toKobo(l.price) < 0) return toast.error(`Item ${i + 1} needs a valid price.`);
      if (!(Number(l.qty) >= 1)) return toast.error(`Item ${i + 1} needs a quantity of at least 1.`);
    }
    if (fulfillment === "delivery" && !address.trim()) return toast.error("Add the delivery address.");
    if (!bankAccountId) return toast.error("Pick the account the customer should pay into.");

    try {
      const order = await apiClient.post<Order & { documentSent: boolean; sendManually: boolean }>("/admin/orders", {
        // Only the contact for the chosen channel, even if the other field was typed in before switching.
        customer: {
          fullName: fullName.trim(),
          phone: channel === "whatsapp" ? phone.trim() || undefined : undefined,
          email: channel === "email" ? email.trim() || undefined : undefined,
        },
        channel,
        items: filled.map((l) => {
          const m = menuByKey.get(l.menuKey);
          return {
            itemId: m?.itemId,
            variantId: m?.variantId ?? undefined,
            name: l.name.trim(),
            unitPrice: toKobo(l.price),
            qty: Math.round(Number(l.qty)),
            note: l.note.trim() || undefined,
          };
        }),
        fulfillment,
        address: fulfillment === "delivery" ? address.trim() : undefined,
        landmark: fulfillment === "delivery" ? landmark.trim() || undefined : undefined,
        deliveryFee: fee,
        discount: off,
        scheduledFor: date || undefined,
        notes: notes.trim() || undefined,
        status,
        paid,
        bankAccountId,
        paymentMethod: paid ? paymentMethod : undefined,
        paymentReference: paid ? paymentReference.trim() || undefined : undefined,
      });
      const via = channel === "whatsapp" ? "WhatsApp" : "email";
      const doc = paid ? "Receipt" : "Invoice";
      if (order.sendManually) toast.success(`Order ${order.orderNo} created. Now send the ${doc.toLowerCase()} on WhatsApp from the order page.`, { ms: 7000 });
      else if (order.documentSent) toast.success(`Order ${order.orderNo} created. ${doc} sent by ${via}.`);
      else toast.error(`Order ${order.orderNo} created, but the ${doc.toLowerCase()} couldn't be sent by ${via}. Use "Copy link" on the order to send it yourself.`, { ms: 9000 });
      router.push(`/orders/${order.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't create the order.");
    }
  }

  const createButton = (
    <Button variant="dark" fullWidth onClick={() => submit()}>
      {paid ? "Create order & send receipt" : "Create order & send invoice"}
    </Button>
  );

  return (
    <>
      <PageHeader
        back={{ href: "/orders", label: "Orders" }}
        title="New order"
        subtitle="For orders that came in on WhatsApp, Instagram or a call. The customer gets an invoice now, a receipt when you mark it paid, and a message when you mark it completed. Nothing else."
      />

      <DetailLayout
        main={
          <>
            <Panel title="Customer">
              <p className="mb-2 pl-1 text-sm font-semibold text-deep">Send the invoice and updates by</p>
              <Choice
                value={channel}
                onChange={setChannel}
                options={[
                  { value: "whatsapp", label: "WhatsApp", icon: <MessageCircle size={16} /> },
                  { value: "email", label: "Email", icon: <Mail size={16} /> },
                ]}
              />
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ada Okafor" autoComplete="off" />
                {channel === "whatsapp" ? (
                  <Input label="WhatsApp number" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 123 4567" inputMode="tel" autoComplete="off" />
                ) : (
                  <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ada@example.com" autoComplete="off" />
                )}
              </div>
            </Panel>

            <Panel
              title="Items"
              actions={
                <button
                  type="button"
                  onClick={() => setLines((ls) => [...ls, blankLine()])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-tea hover:text-deep"
                >
                  <Plus size={14} /> Add item
                </button>
              }
            >
              <ul className="space-y-4">
                {lines.map((l, i) => (
                  <li key={l.key} className="rounded-2xl border border-deep/10 bg-off-white/50 p-3 md:p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-deep/45">Item {i + 1}</p>
                      {lines.length > 1 ? (
                        <button
                          type="button"
                          aria-label={`Remove item ${i + 1}`}
                          onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                          className="rounded-full p-1.5 text-danger hover:bg-danger/10"
                        >
                          <Trash2 size={15} />
                        </button>
                      ) : null}
                    </div>
                    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_140px_90px]">
                      <label className="flex flex-col gap-1.5 text-sm md:col-span-3">
                        <span className="pl-1 font-semibold text-deep">From the menu</span>
                        <select className={selectClass} value={l.menuKey} onChange={(e) => pickMenu(l.key, e.target.value)}>
                          <option value="">Custom item (type below)</option>
                          {menu.map((m) => (
                            <option key={m.key} value={m.key}>
                              {m.label} · {formatNgn(m.price)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <Input label="Name" value={l.name} onChange={(e) => setLine(l.key, { name: e.target.value })} placeholder="Custom cake, 2 tiers" />
                      <Input label="Price each (₦)" value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value })} inputMode="decimal" placeholder="15000" />
                      <Input label="Qty" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} inputMode="numeric" />
                      <div className="md:col-span-3">
                        <Input label="Note (optional)" value={l.note} onChange={(e) => setLine(l.key, { note: e.target.value })} placeholder="Less sugar, name on cake…" />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Pickup or delivery">
              <Choice
                value={fulfillment}
                onChange={setFulfillment}
                options={[
                  { value: "delivery", label: "Delivery", icon: <Bike size={16} /> },
                  { value: "pickup", label: "Pickup", icon: <Store size={16} /> },
                ]}
              />
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {fulfillment === "delivery" ? (
                  <>
                    <div className="md:col-span-2">
                      <Input label="Delivery address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="12 Admiralty Way, Lekki" />
                    </div>
                    <Input label="Landmark (optional)" value={landmark} onChange={(e) => setLandmark(e.target.value)} />
                    <Input
                      label="Delivery fee (₦, optional)"
                      value={deliveryFee}
                      onChange={(e) => setDeliveryFee(e.target.value)}
                      inputMode="decimal"
                      hint="Leave empty if they pay the rider on arrival."
                    />
                  </>
                ) : null}
                <Input label={fulfillment === "pickup" ? "Pickup date (optional)" : "Delivery date (optional)"} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <label className="mt-4 flex flex-col gap-1.5 text-sm">
                <span className="pl-1 font-semibold text-deep">Order note (optional)</span>
                <textarea className={textareaClass} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the kitchen or rider should know" />
              </label>
            </Panel>
          </>
        }
        aside={
          <>
            <Panel title="Status">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="pl-1 font-semibold text-deep">Starting status</span>
                <select className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                  {START_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {statusLabel(s)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-2xl border border-deep/10 px-4 py-3 text-sm">
                <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="h-4 w-4 accent-deep" />
                <span>
                  <span className="font-semibold text-deep">Already paid</span>
                  <span className="block text-xs text-deep/55">They get a receipt instead of an invoice.</span>
                </span>
              </label>
              {paid ? (
                <div className="mt-3 grid gap-3">
                  <label className="flex flex-col gap-1.5 text-sm">
                    <span className="pl-1 font-semibold text-deep">Paid by</span>
                    <select className={selectClass} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Input label="Transaction ID (optional)" value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Bank reference" />
                </div>
              ) : null}
            </Panel>

            <Panel title="Pay into">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="pl-1 font-semibold text-deep">Bank account</span>
                <select className={selectClass} value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} disabled={!accounts.length}>
                  {!accounts.length ? <option value="">Loading…</option> : null}
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.bank} · {a.accountNumber}
                    </option>
                  ))}
                </select>
              </label>
              {accounts.find((a) => a.id === bankAccountId) ? (
                <p className="mt-2 pl-1 text-xs text-deep/55">
                  Account name: {accounts.find((a) => a.id === bankAccountId)!.accountName}. Printed on the invoice with the order number as the payment reference.
                </p>
              ) : null}
            </Panel>

            <Panel title="Summary">
              <Fields
                items={[
                  { label: "Subtotal", value: formatNgn(subtotal) },
                  ...(fulfillment === "delivery" ? [{ label: "Delivery", value: fee ? formatNgn(fee) : "Paid to rider" }] : []),
                ]}
              />
              <div className="mt-3">
                <Input label="Discount (₦, optional)" value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" />
              </div>
              <div className="mt-4 flex items-baseline justify-between border-t border-deep/10 pt-3">
                <span className="text-sm text-deep/60">{paid ? "Paid" : "Amount due"}</span>
                <span className="font-display text-xl text-deep">{formatNgn(total)}</span>
              </div>
              <div className="mt-4">{createButton}</div>
              <p className="mt-2 text-center text-xs text-deep/55">
                {contactTarget
                  ? `${paid ? "Receipt" : "Invoice"} goes to ${contactTarget} by ${channel === "whatsapp" ? "WhatsApp" : "email"}.`
                  : `Add their ${channel === "whatsapp" ? "WhatsApp number" : "email"} to send the ${paid ? "receipt" : "invoice"}.`}
              </p>
            </Panel>
          </>
        }
      />
    </>
  );
}
