export const ITEM_CATEGORIES = [
  "Electronics",
  "ID Cards",
  "Wallets",
  "Books",
  "Clothing",
  "Bags",
  "Accessories",
  "Keys",
  "Other",
] as const;

export const CASE_LIFECYCLE = [
  "Reported",
  "Under Investigation",
  "Potential Match Found",
  "Awaiting Verification",
  "Verification Passed",
  "Awaiting Handover",
  "Recovered",
] as const;

export const FOUND_CONDITIONS = ["Excellent", "Good", "Fair", "Damaged"] as const;

export function formatRelativeDate(iso?: string | null): string {
  if (!iso) return "Unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
