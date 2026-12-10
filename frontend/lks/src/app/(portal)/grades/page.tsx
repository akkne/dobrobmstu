import React, { Suspense } from "react";
import { GradesView } from "@/components/screens/GradesView";

export default function GradesPage() {
  return (
    <Suspense fallback={null}>
      <GradesView />
    </Suspense>
  );
}
