import { useState } from "react";
import { GraduationCap } from "lucide-react-native";
import { grade, items } from "../api/contracts";
import { useSettings, useResource } from "../state";
import { Button, Card, Data, Entry, Field, Label, Page, Row } from "../ui";

export function Grades() {
  const { api, t, lang } = useSettings();
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");
  const grades = useResource(() => api.request("/academic/me/grades", items(grade)).then(r => r.items), lang);
  const terms = [...new Set(grades.data?.map(item => item.termId).filter((value): value is string => !!value))].sort();
  const results = grades.data?.filter(item => (!term || item.termId === term) && item.subject.toLocaleLowerCase(lang).includes(query.trim().toLocaleLowerCase(lang)))
    .sort((a, b) => Date.parse(b.assessedAt) - Date.parse(a.assessedAt));
  const kinds: Record<string, string> = { seminar: t("Семинар", "Seminar"), homework: t("Домашняя работа", "Homework"),
    midterm: t("Рубежный контроль", "Midterm"), lab: t("Лабораторная работа", "Lab"), practice: t("Практика", "Practice"),
    test: t("Контрольная", "Test"), project: t("Проект", "Project"), credit: t("Зачёт", "Credit"), exam: t("Экзамен", "Exam"), other: t("Другая работа", "Other") };
  return <Page><Card icon={GraduationCap} title={t("Мои оценки", "My grades")}>
    <Field label={t("Найти предмет", "Find a course")} value={query} onChangeText={setQuery} />
    {!!terms.length && <Row><Button selected={!term} label={t("Все семестры", "All terms")} onPress={() => setTerm("")} />
      {terms.map(value => <Button key={value} selected={term === value} label={value} onPress={() => setTerm(value)} />)}</Row>}
    <Data resource={{ ...grades, data: results }} empty={t("Оценок по этому запросу нет", "No matching grades")}>
      {rows => [...new Set(rows.map(item => item.subject))].map(subject => <Card title={subject} key={subject}>
        {rows.filter(item => item.subject === subject).map(item => <Entry key={item.gradeId} title={kinds[item.assessmentKind ?? ""] ?? t("Оценка", "Grade")}
          detail={new Date(item.assessedAt).toLocaleDateString(lang, { timeZone: "Europe/Moscow" })} right={`${item.value} / ${item.scale}`} />)}
      </Card>)}
    </Data>{grades.error != null && <Label kind="muted">{t("Данные журнала временно недоступны", "Gradebook temporarily unavailable")}</Label>}
  </Card></Page>;
}
