import { Star } from "lucide-react";

export function StarRating({ rating, count }: { rating: number | null; count?: number }) {
  if (rating === null) {
    return <span className="text-sm text-muted-foreground">No ratings yet</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
      <span className="font-medium">{rating.toFixed(1)}</span>
      {typeof count === "number" && <span className="text-muted-foreground">({count})</span>}
    </span>
  );
}
