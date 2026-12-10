"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { ClassroomReservationForm } from "@/components/shared/ClassroomReservationForm";
import { PrimaryPill } from "@/components/ui/Buttons";
import { tr} from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

export function UniversityWidgetContent({ widgetId }: { widgetId: string }) {
  const router = useRouter();
  const { ssoUser, lang, group, lessons, openDialog, closeDialog } = usePortal();

  if (widgetId === "campus-map") {
    return (
      <div className="grid gap-3">
        <p className="text-[13px] text-ink-muted">
          {tr(lang, "Интерактивные схемы корпусов, этажей и пошаговые маршруты по кампусу.", "Interactive building floor plans and step-by-step campus routing.")}
        </p>
        <div>
          <PrimaryPill
            onClick={() => {
              closeDialog();
              router.push("/navigation");
            }}
          >
            {tr(lang, "Открыть интерактивную навигацию", "Open interactive navigation")}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </PrimaryPill>
        </div>
      </div>
    );
  }

  if (widgetId === "booking") {
    if (!ssoUser) return null;
    if (ssoUser.role !== "teacher" && ssoUser.role !== "admin") {
      return <p>{tr(lang, "Бронирование доступно преподавателям и администраторам.", "Instructors and administrators can reserve classrooms.")}</p>;
    }
    return <ClassroomReservationForm key={ssoUser.id} lang={lang} />;
  }

  if (widgetId === "faculty") {
    const instructors = new Map<string, (typeof lessons)[number]>();
    for (const lesson of lessons) {
      if (lesson.teacher && lesson.teacher !== lesson.room && !instructors.has(lesson.teacher)) {
        instructors.set(lesson.teacher, lesson);
      }
    }
    return instructors.size > 0 ? (
      <div className="grid gap-2">
        <p className="text-[13px] text-ink-muted">
          {tr(lang, `По расписанию группы ${group}`, `From the ${group} timetable`)}
        </p>
        <div className="grid divide-y divide-hairline">
          {Array.from(instructors, ([name, lesson]) => (
            <button
              key={name}
              type="button"
              onClick={() => openDialog("faculty-profile", lesson.id)}
              className="flex items-center justify-between gap-2 py-2.5 px-1.5 text-left hover:bg-inset rounded-[12px] cursor-pointer"
            >
              <span className="min-w-0 flex-1 wrap-anywhere">
                <strong className="block font-semibold text-ink">{name}</strong>
                <small className="block text-[13px] text-ink-muted">{lesson.title}</small>
              </span>
              <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
    ) : (
      <p className="text-[13px] text-ink-muted">
        {tr(
          lang,
          "Преподаватели в расписании группы не указаны.",
          "The group timetable has no faculty information.",
        )}
      </p>
    );
  }

  return null;
}
