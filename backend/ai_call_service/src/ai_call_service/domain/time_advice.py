from datetime import timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel


class AdviceData(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, extra="forbid", strict=True)


class StudyWindow(AdviceData):
    title: str | None = Field(max_length=1024)
    starts_at: AwareDatetime
    ends_at: AwareDatetime


class StudyAdvice(AdviceData):
    time_zone: str
    task_count: int = Field(ge=0)
    break_minutes: int = Field(ge=0)
    nearest_due_at: AwareDatetime | None
    remaining_minutes: int = Field(ge=0)
    suggestions: list[StudyWindow] = Field(max_length=3)


class TimeAdvice(AdviceData):
    start: AwareDatetime = Field(alias="from")
    end: AwareDatetime = Field(alias="to")
    group_name: str | None = Field(max_length=128)
    advice: StudyAdvice

    @model_validator(mode="after")
    def check_window(self) -> "TimeAdvice":
        try:
            ZoneInfo(self.advice.time_zone)
        except (ValueError, ZoneInfoNotFoundError) as error:
            raise ValueError("Invalid planner time zone") from error
        if not timedelta(0) < self.end - self.start <= timedelta(days=2):
            raise ValueError("Invalid advice horizon")
        for slot in self.advice.suggestions:
            if not self.start <= slot.starts_at < slot.ends_at <= self.end:
                raise ValueError("Suggestion outside advice horizon")
        return self
