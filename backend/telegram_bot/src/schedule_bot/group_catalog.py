from __future__ import annotations

import re
from dataclasses import dataclass

from .preferences import Language
from .schedule import GroupSchedule, ScheduleFile

FACULTIES: dict[str, tuple[str, str]] = {
    "АК": ("Аэрокосмический", "Aerospace"),
    "БМТ": ("Биомедицинские технические системы", "Biomedical Engineering"),
    "ИБМ": ("Инженерный бизнес и менеджмент", "Engineering Business and Management"),
    "ИУ": ("Информатика и системы управления", "Computer Science and Control Systems"),
    "Л": ("Лингвистика", "Linguistics"),
    "МТ": ("Машиностроительные технологии", "Manufacturing Engineering"),
    "ПИШ": ("Передовая инженерная школа", "Advanced Engineering School"),
    "ПС": ("Приборостроительный", "Instrumentation"),
    "РК": ("Робототехника и комплексная автоматизация", "Robotics and Automation"),
    "РКТ": ("Ракетно-космическая техника", "Rocket and Space Technology"),
    "РЛ": ("Радиоэлектроника и лазерная техника", "Radioelectronics and Laser Technology"),
    "РТ": ("Радиотехнический", "Radio Engineering"),
    "СГН": ("Социальные и гуманитарные науки", "Social Sciences and Humanities"),
    "СМ": ("Специальное машиностроение", "Special Machine Building"),
}


@dataclass(frozen=True)
class CatalogGroup:
    faculty: str
    department: str
    course: str
    group: GroupSchedule


def _hierarchy(name: str) -> tuple[str, str, str]:
    head, separator, suffix = name.partition("-")
    if not separator:
        return head, head, "?"

    faculty_match = re.match(r"[^0-9]+", head)
    faculty = next(
        (code for code in sorted(FACULTIES, key=len, reverse=True) if head.startswith(code)),
        faculty_match.group() if faculty_match else head,
    )
    department_match = re.match(r"^([^0-9]+[0-9]+)", head)
    department = department_match.group(1) if department_match else ""
    course_match = re.match(r"([0-9])", suffix)
    course = course_match.group(1) if course_match else "?"
    return faculty, department, course


class GroupCatalog:
    def __init__(self, schedule: ScheduleFile) -> None:
        self.groups = [
            CatalogGroup(*_hierarchy(group.name), group)
            for group in sorted(schedule.groups.values(), key=lambda item: item.name.casefold())
        ]

    def faculties(self) -> list[str]:
        return sorted({item.faculty for item in self.groups}, key=str.casefold)

    def departments(self, faculty: str) -> list[str]:
        return sorted(
            {item.department for item in self.groups if item.faculty == faculty}, key=str.casefold
        )

    def courses(self, faculty: str, department: str) -> list[str]:
        return sorted(
            {
                item.course
                for item in self.groups
                if item.faculty == faculty and item.department == department
            },
            key=lambda value: (value == "?", int(value) if value != "?" else 0),
        )

    def groups_for(self, faculty: str, department: str, course: str) -> list[CatalogGroup]:
        return [
            item
            for item in self.groups
            if item.faculty == faculty and item.department == department and item.course == course
        ]

    def by_id(self, value: str) -> CatalogGroup | None:
        if not value.isascii() or not value.isdecimal():
            return None
        index = int(value)
        return self.groups[index] if index < len(self.groups) else None

    def group_id(self, group: GroupSchedule) -> str:
        for index, item in enumerate(self.groups):
            if item.group.name == group.name:
                return str(index)
        raise ValueError("Group is not in the selection catalog")


def faculty_label(code: str, language: Language) -> str:
    russian, english = FACULTIES.get(code, (code, code))
    if language == "en":
        return f"{code} — {english}"
    return f"{code} — {russian}"


def department_label(code: str, language: Language) -> str:
    if not code:
        return "Department not listed" if language == "en" else "Кафедра не указана в коде группы"
    prefix = "Department" if language == "en" else "Кафедра"
    return f"{prefix} {code}"


def course_label(code: str, language: Language) -> str:
    if code == "?":
        return "Other groups" if language == "en" else "Другие группы"
    prefix = "Course" if language == "en" else "Курс"
    return f"{prefix} {code}"
