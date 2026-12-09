import React from "react";
import { LessonDetailView } from "@/components/screens/LessonDetailView";

export default async function LessonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <LessonDetailView lessonId={decodeURIComponent(id)} />;
}
