"use client";

import type { Ref } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { Plus, Star } from "lucide-react";
import { formatNgn, itemPrice } from "@/lib/format";
import { ITEM_PLACEHOLDER } from "@/lib/placeholders";
import type { CatalogueItem } from "@/lib/catalogue-types";
import { easeGentle, springSnappy } from "@/lib/motion";
import { cn } from "@/lib/cn";

type Props = {
  /** Forwarded so <AnimatePresence mode="popLayout"> can measure exiting cards. */
  ref?: Ref<HTMLElement>;
  item: CatalogueItem;
  index?: number;
  layout?: "rail" | "grid";
  onAdd?: () => void;
  onOpen?: () => void;
};

export function ProductCard({ ref, item, index = 0, layout = "grid", onAdd, onOpen }: Props) {
  const soldOut = item.status === "sold_out";
  const image = item.images?.[0] || ITEM_PLACEHOLDER;
  const rail = layout === "rail";
  const price = itemPrice(item);

  return (
    <motion.article
      ref={ref}
      layout="position"
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.18 } }}
      initial={{ opacity: 0, y: 44, scale: 0.96 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.18 }}
      transition={{ duration: 0.7, delay: Math.min(index, 8) * 0.06, ease: easeGentle }}
      whileHover={{ y: -10, scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      className={cn(
        "group relative flex cursor-pointer flex-col overflow-hidden rounded-[26px] bg-white shadow-[var(--shadow-card)] will-change-transform",
        rail ? "w-[168px] shrink-0 md:w-[210px]" : "h-full",
        soldOut && "opacity-70",
      )}
    >
      <button type="button" onClick={onOpen} className="relative aspect-[4/5] w-full overflow-hidden bg-cream" aria-label={item.name}>
        <Image
          src={image}
          alt={item.name}
          fill
          className="object-cover transition duration-500 ease-out group-hover:scale-110"
          sizes={rail ? "200px" : "(max-width:768px) 50vw, 240px"}
          unoptimized
        />
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-deep/25 via-transparent to-transparent opacity-0 transition group-hover:opacity-100"
        />
        {item.badge ? (
          <motion.span
            initial={{ scale: 0.8, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            className="absolute left-2.5 top-2.5 rounded-full bg-honey px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-deep"
          >
            {item.badge}
          </motion.span>
        ) : null}
      </button>

      <div className="flex flex-1 flex-col gap-1 px-3 pb-3 pt-2.5">
        <button type="button" onClick={onOpen} className="text-left">
          <h3 className={cn("text-[13px] font-semibold leading-snug text-deep md:text-sm", rail ? "line-clamp-1" : "line-clamp-2")}>{item.name}</h3>
          {item.rating ? (
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-deep/50">
              <Star size={11} className="fill-honey text-honey" />
              {item.rating.toFixed(1)}
              {item.reviewCount ? <span>({item.reviewCount})</span> : null}
            </p>
          ) : null}
        </button>
        <div className="mt-auto flex flex-col gap-2 pt-1 md:flex-row md:items-center md:justify-between">
          <p className="flex min-w-0 flex-col leading-tight">
            {price.from ? <span className="text-[10px] font-medium uppercase tracking-wide text-deep/45">From</span> : null}
            <span className="font-display text-[15px] font-semibold text-deep md:text-base">{formatNgn(price.amount)}</span>
          </p>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.92 }}
            transition={springSnappy}
            type="button"
            disabled={soldOut}
            onClick={(e) => {
              e.stopPropagation();
              onAdd?.();
            }}
            aria-label={`Add ${item.name}`}
            className="flex h-9 w-full shrink-0 items-center justify-center gap-1 rounded-full bg-deep pl-2.5 pr-3.5 md:w-auto text-xs font-semibold text-white shadow-[0_10px_20px_-10px_rgba(63,95,70,0.85)] disabled:bg-deep/25"
          >
            {soldOut ? (
              "Sold out"
            ) : (
              <>
                <Plus size={14} strokeWidth={2.6} /> Order
              </>
            )}
          </motion.button>
        </div>
      </div>
    </motion.article>
  );
}
