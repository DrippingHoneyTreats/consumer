"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Copy, Download, FileText, MessageCircle, Share2 } from "lucide-react";
import { apiClient } from "@/lib/api";
import type { Order } from "@/lib/types";
import { orderStatusLabel, timeAgo, whatsappLink } from "@/lib/format";
import { PAYMENT_METHODS, paymentMethodLabel } from "@/lib/payment-methods";
import { Button } from "@/components/ui/Button";
import { Input, selectClass } from "@/components/ui/Input";
import { toast } from "@/components/ui/Toast";

const STATUSES = ["placed", "accepted", "preparing", "ready_for_delivery", "out_for_delivery", "delivered", "completed", "cancelled"];

type StaffOrder = Order & {
  documentUrl?: string;
  /** PNG of the invoice/receipt. */
  documentImageUrl?: string;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  payTo?: { bank: string; accountNumber: string; accountName: string } | null;
  /** WhatsApp isn't sending automatically yet: staff send these themselves. */
  whatsappManual?: boolean;
  whatsappMessages?: { document: string; completed: string };
};

/**
 * Controls for orders staff entered from a DM. The customer gets the invoice
 * when it's created, a receipt when it's marked paid, and a message when it's
 * marked completed. Other status changes are for the team only.
 */
export function StaffOrderStatus({ order, phone, onUpdated }: { order: StaffOrder; phone?: string | null; onUpdated: () => void }) {
  const [next, setNext] = useState(order.status);
  const [paying, setPaying] = useState(false);
  const [method, setMethod] = useState("bank_transfer");
  const [reference, setReference] = useState("");
  const via = order.contactChannel === "email" ? "email" : "WhatsApp";
  const paid = Boolean(order.paidAt);
  const doc = paid ? "receipt" : "invoice";
  const manual = Boolean(order.whatsappManual && order.whatsappMessages);
  const completed = order.status === "completed";
  // What the customer should get next by hand: the completion note once done, else the invoice/receipt.
  const manualText = manual ? (completed ? order.whatsappMessages!.completed : order.whatsappMessages!.document) : "";
  const manualWhat = completed ? "completion message" : doc;
  // The invoice/receipt goes as an image; the completion note is text only.
  const withImage = manual && !completed && Boolean(order.documentImageUrl);
  const fileName = `${paid ? "Receipt" : "Invoice"}-${order.orderNo}.png`;
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [canShareFile, setCanShareFile] = useState(false);

  // Fetch the image up front: phones only allow sharing straight from a tap,
  // so it must be ready before the admin taps Share.
  useEffect(() => {
    if (!withImage || !order.documentImageUrl) return;
    let cancelled = false;
    fetch(order.documentImageUrl)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => {
        if (cancelled) return;
        const file = new File([blob], fileName, { type: "image/png" });
        setImageFile(file);
        setCanShareFile(typeof navigator !== "undefined" && Boolean(navigator.canShare?.({ files: [file] })));
      })
      .catch(() => {
        /* Download/Share stay disabled; the link in the message still works */
      });
    return () => {
      cancelled = true;
    };
  }, [withImage, order.documentImageUrl, fileName]);

  const shareImage = async () => {
    if (!imageFile) return;
    try {
      await navigator.share({ files: [imageFile], text: manualText });
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("Couldn't open sharing. Download the image instead.");
    }
  };

  const downloadImage = () => {
    if (!imageFile) return;
    const url = URL.createObjectURL(imageFile);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(manualText);
      toast.success("Message copied. Paste it into WhatsApp.");
    } catch {
      toast.error("Couldn't copy. Select the message and copy it instead.");
    }
  };

  const setStatus = async (status: string) => {
    try {
      await apiClient.patch(`/admin/orders/${order.id}/status`, { status });
      toast.success(
        status !== "completed"
          ? "Status updated"
          : manual
            ? "Marked completed. Now send the customer the message below on WhatsApp."
            : `Marked completed. Customer told by ${via}.`,
      );
      onUpdated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  };

  const markPaid = async () => {
    try {
      const res = await apiClient.patch<{ receiptSent?: boolean; sendManually?: boolean }>(`/admin/orders/${order.id}/paid`, {
        paid: true,
        paymentMethod: method,
        paymentReference: reference.trim() || undefined,
      });
      if (res.sendManually) toast.success("Marked as paid. Now send the customer their receipt on WhatsApp below.");
      else if (res.receiptSent) toast.success(`Marked as paid. Receipt sent by ${via}.`);
      else toast.error(`Marked as paid, but the receipt couldn't be sent by ${via}. Use "Copy link" to send it yourself.`, { ms: 9000 });
      onUpdated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  };

  const markUnpaid = async () => {
    if (!window.confirm("Mark this order as not paid? The customer isn't told.")) return;
    try {
      await apiClient.patch(`/admin/orders/${order.id}/paid`, { paid: false });
      toast.success("Marked as not paid");
      onUpdated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  };

  const copyLink = async () => {
    if (!order.documentUrl) return;
    try {
      await navigator.clipboard.writeText(order.documentUrl);
      toast.success(`Link to the ${doc} copied`);
    } catch {
      toast.error("Couldn't copy. Open it and copy the address instead.");
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-3">
      {manual ? (
        <div className="rounded-2xl border border-honey/40 bg-honey-soft/40 p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-deep">Send the {manualWhat} on WhatsApp</p>
            {withImage && order.documentUrl ? (
              <a
                href={order.documentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-tea hover:text-deep"
              >
                <FileText size={13} /> View {doc}
              </a>
            ) : null}
          </div>


          <div className="mt-2 grid grid-cols-2 gap-2">
            {withImage && canShareFile ? (
              <button
                type="button"
                onClick={() => void shareImage()}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-full bg-deep px-3 py-2.5 text-xs font-semibold text-white"
              >
                <Share2 size={14} /> Share {doc}
              </button>
            ) : null}
            {withImage && !canShareFile ? (
              <button
                type="button"
                disabled={!imageFile}
                onClick={downloadImage}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-deep px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Download size={14} /> {imageFile ? "1. Download image" : "Preparing…"}
              </button>
            ) : null}
            {phone && !(withImage && canShareFile) ? (
              <a
                href={whatsappLink(phone, manualText)}
                target="_blank"
                rel="noreferrer"
                className={
                  withImage
                    ? "inline-flex items-center justify-center gap-1.5 rounded-full border border-deep/15 bg-white px-3 py-2 text-xs font-semibold text-deep"
                    : "inline-flex items-center justify-center gap-1.5 rounded-full bg-deep px-3 py-2 text-xs font-semibold text-white"
                }
              >
                <MessageCircle size={14} /> {withImage ? "2. Open chat" : "Open WhatsApp"}
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => void copyMessage()}
              className={
                "inline-flex items-center justify-center gap-1.5 rounded-full border border-deep/15 bg-white px-3 py-2 text-xs font-semibold text-deep " +
                (withImage && !canShareFile && phone ? "col-span-2" : "")
              }
            >
              <Copy size={14} /> Copy message
            </button>
            {withImage && canShareFile ? (
              <button
                type="button"
                onClick={downloadImage}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-deep/15 bg-white px-3 py-2 text-xs font-semibold text-deep"
              >
                <Download size={14} /> Download
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Payment */}
      <div className="rounded-2xl border border-deep/10 p-3">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className={paid ? "font-semibold text-deep" : "font-semibold text-danger"}>{paid ? "Paid" : "Not paid yet"}</span>
          {paid ? (
            <button type="button" onClick={() => void markUnpaid()} className="text-xs font-semibold text-deep/55 hover:text-deep">
              Undo
            </button>
          ) : null}
        </div>
        {!paid && order.payTo ? (
          <p className="mt-1 text-xs text-deep/60">
            Pay into {order.payTo.bank} · {order.payTo.accountNumber} ({order.payTo.accountName})
          </p>
        ) : null}
        {paid ? (
          <p className="mt-1 text-xs text-deep/60">
            {[paymentMethodLabel(order.paymentMethod), order.paymentReference, timeAgo(order.paidAt)].filter(Boolean).join(" · ")}
          </p>
        ) : paying ? (
          <div className="mt-3 grid gap-3">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="pl-1 font-semibold text-deep">Paid by</span>
              <select className={selectClass} value={method} onChange={(e) => setMethod(e.target.value)}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <Input label="Transaction ID (optional)" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Bank reference" />
            <div className="flex gap-2">
              <Button variant="dark" onClick={() => markPaid()}>
                Mark paid & send receipt
              </Button>
              <Button variant="ghost" onClick={() => setPaying(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="dark" fullWidth className="mt-3" onClick={() => setPaying(true)}>
            Mark as paid
          </Button>
        )}
      </div>

      {/* Invoice / receipt link (the WhatsApp box above has its own while it shows) */}
      {order.documentUrl && !withImage ? (
        <div className="flex gap-2">
          <a
            href={order.documentUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-deep/15 px-3 py-2 text-xs font-semibold text-deep hover:border-deep/35"
          >
            <FileText size={14} /> View {doc}
          </a>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-deep/15 px-3 py-2 text-xs font-semibold text-deep hover:border-deep/35"
          >
            <Copy size={14} /> Copy link
          </button>
        </div>
      ) : null}

      {/* Status */}
      {order.status !== "completed" ? (
        <Button variant={paid ? "dark" : "tertiary"} fullWidth leftIcon={<CheckCircle2 size={16} />} onClick={() => setStatus("completed")}>
          Mark completed
        </Button>
      ) : null}
      <div className="flex gap-2">
        <select className={selectClass} value={next} onChange={(e) => setNext(e.target.value)} aria-label="Set status">
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {orderStatusLabel(s, order.fulfillment)}
            </option>
          ))}
        </select>
        <Button variant="tertiary" disabled={next === order.status} onClick={() => setStatus(next)}>
          Set
        </Button>
      </div>
      <p className="text-xs text-deep/55">
        The customer hears from us by {via} three times: the invoice, the receipt when you mark it paid, and when you mark it completed
        {manual ? " (for now you send these yourself, using the box above)" : ""}. Other status changes are for your team.
      </p>
    </div>
  );
}
