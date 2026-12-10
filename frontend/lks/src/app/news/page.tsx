import React, { Suspense } from "react";
import { NewsView } from "@/components/screens/NewsView";

export default function NewsPage() {
  return (
    <Suspense fallback={null}>
      <NewsView />
    </Suspense>
  );
}
