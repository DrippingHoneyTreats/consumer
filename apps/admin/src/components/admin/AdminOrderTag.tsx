import { cn } from "@/lib/cn";

/** Marks orders staff entered from a DM or call, not placed on the website. */
export function AdminOrderTag({ className }: { className?: string }) {
  return (
    <span
      className={cn("rounded-full bg-honey-soft px-2 py-0.5 text-[10.5px] font-semibold text-deep", className)}
      title="Entered by staff from a DM or call, not placed on the website"
    >
      Admin order
    </span>
  );
}
