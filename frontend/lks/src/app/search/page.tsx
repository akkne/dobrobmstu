import { Suspense } from "react";
import { SearchView } from "@/components/screens/SearchView";

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="p-4 text-[14px] text-ink-muted">...</div>}>
      <SearchView />
    </Suspense>
  );
}
