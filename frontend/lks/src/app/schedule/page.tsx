"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarView } from "@/components/screens/CalendarView";
import { StudyView } from "@/components/screens/StudyView";

function ScheduleRouter() {
  const params = useSearchParams();
  return params.get("view") === "calendar" ? <CalendarView /> : <StudyView />;
}

export default function SchedulePage() {
  return (
    <Suspense fallback={null}>
      <ScheduleRouter />
    </Suspense>
  );
}
