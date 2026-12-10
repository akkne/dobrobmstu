"use client";

import { useEffect, useState, type FormEvent } from "react";
import { errorCode, type Request } from "../conference/api";
import type { Language } from "../lectures/copy";
import { AlertIcon, BellIcon, CheckIcon, RefreshIcon } from "../ui/icons";
import { trackPointerSheen } from "../ui/pointerSheen";
import {
  categories,
  feed,
  getLink,
  getPreferences,
  issueLink,
  markRead,
  savePreferences,
  unlink,
  type Notice,
  type Preferences,
} from "./api";

const labels = {
  ru: [
    "Начало занятий",
    "Переносы, отмены и аудитории",
    "Баллы и оценки",
    "Мероприятия",
    "Сроки сдачи",
    "Сводка расписания",
  ],
  en: [
    "Class reminders",
    "Rescheduling, cancellations and rooms",
    "Grades and scores",
    "Events",
    "Deadlines",
    "Timetable digest",
  ],
};

const panel = "glass-panel glass-panel-interactive grid gap-4 p-5 sm:p-6";

type Load<T> =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ok"; value: T };

export function Settings({
  request,
  language,
}: {
  request: Request;
  language: Language;
}) {
  const [prefs, setPrefs] = useState<Load<Preferences>>({ state: "loading" });
  const [binding, setBinding] = useState<Load<boolean>>({ state: "loading" });
  const [items, setItems] = useState<Load<Notice[]>>({ state: "loading" });
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [feedback, setFeedback] = useState("");
  const [revision, reload] = useState(0);
  const tr = (ru: string, en: string) => (language === "ru" ? ru : en);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    function load<T>(get: Promise<T>, set: (data: Load<T>) => void) {
      get
        .then((value) => {
          if (!signal.aborted) set({ state: "ok", value });
        })
        .catch(() => {
          if (!signal.aborted) set({ state: "error" });
        });
    }
    load(getPreferences(request, signal), setPrefs);
    load(getLink(request, signal), setBinding);
    load(feed(request, signal), setItems);
    return () => controller.abort();
  }, [request, revision]);

  async function act(action: () => Promise<void>, success = "") {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      await action();
      setFeedback(success);
    } catch (error) {
      setFeedback(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (prefs.state !== "ok") return;
    const data = new FormData(event.currentTarget);
    const types = { ...prefs.value.types };
    for (const key of categories) {
      types[key] = {
        enabled: data.has(key),
        leadMinutes: Number(data.get(key + "-lead")),
      };
    }
    void act(
      async () =>
        setPrefs({
          state: "ok",
          value: await savePreferences(request, {
            revision: prefs.value.revision,
            types,
          }),
        }),
      "saved",
    );
  }

  function retry() {
    setFeedback("");
    reload((n) => n + 1);
  }

  const linkStatus = async () => {
    const linked = await getLink(request);
    setBinding({ state: "ok", value: linked });
    if (linked) setUrl("");
  };

  const failed = tr("Не удалось загрузить данные.", "Could not load data.");
  const retryButton = (
    <button type="button" className="btn-glass-pill" onClick={retry}>
      <RefreshIcon className="h-4 w-4 text-accent-text" />
      <span>{tr("Обновить", "Reload")}</span>
    </button>
  );
  const loading = tr("Загрузка…", "Loading…");

  return (
    <>
      <section className={panel} onPointerMove={trackPointerSheen}>
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid h-8 w-8 place-items-center rounded-xl bg-accent-soft text-accent-text"
          >
            <BellIcon className="h-4 w-4" />
          </span>
          <h2 className="text-[19px] font-bold tracking-tight text-ink">
            {tr("Типы уведомлений", "Notification types")}
          </h2>
        </div>
        <p className="text-[14px] text-ink-muted">
          {tr(
            "Укажите минуты до события (0–1440). Для изменений расписания 0 означает «сразу». Баллы без даты приходят при публикации.",
            "Choose minutes before the event (0–1440). For timetable changes, 0 means immediately. Unscheduled grade changes arrive when published.",
          )}
        </p>

        {prefs.state === "ok" ? (
          <form
            key={prefs.value.revision + "/" + revision}
            onSubmit={save}
            className="grid gap-3"
          >
            <div className="glass-inset grid divide-y divide-hairline overflow-hidden rounded-[18px]">
              {categories.map((key, index) => (
                <fieldset
                  key={key}
                  className="grid items-center gap-3 px-4 py-3.5 sm:grid-cols-[1fr_auto]"
                >
                  <legend className="sr-only">{labels[language][index]}</legend>
                  <label className="flex min-h-[36px] cursor-pointer items-center gap-3 text-[14px] font-medium text-ink">
                    <input
                      name={key}
                      type="checkbox"
                      defaultChecked={prefs.value.types[key].enabled}
                      className="h-5 w-5 accent-[var(--accent-cta)] cursor-pointer"
                    />
                    <span>{labels[language][index]}</span>
                  </label>
                  <label className="flex items-center justify-between gap-2.5 text-[13px] text-ink-muted">
                    <span>{tr("Уведомлять за, мин", "Notify before, min")}</span>
                    <input
                      aria-label={
                        labels[language][index] +
                        " · " +
                        tr("Уведомлять за, мин", "Notify before, min")
                      }
                      name={key + "-lead"}
                      required
                      type="number"
                      step={1}
                      min={0}
                      max={1440}
                      defaultValue={prefs.value.types[key].leadMinutes}
                      className="tabular-num min-h-[40px] w-24 rounded-[12px] border border-input-border bg-glass-strong px-3 py-1.5 text-right text-[14px] font-semibold text-ink"
                    />
                  </label>
                </fieldset>
              ))}
            </div>
            <div>
              <button disabled={busy} className="btn-primary-pill">
                {tr("Сохранить настройки", "Save preferences")}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-[14px] text-ink-muted">
            {prefs.state === "error" ? (
              <>
                <span>{failed}</span>
                {retryButton}
              </>
            ) : (
              loading
            )}
          </div>
        )}
      </section>

      {feedback && (
        <div
          role={feedback === "saved" ? "status" : "alert"}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-[18px] px-4 py-3 text-[14px] font-medium ${
            feedback === "saved"
              ? "border border-success-border bg-success-bg text-success"
              : "border border-danger-border bg-danger-bg text-danger"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback === "saved" ? (
              <CheckIcon className="h-4 w-4 shrink-0" />
            ) : (
              <AlertIcon className="h-4 w-4 shrink-0" />
            )}
            <span>
              {feedback === "saved"
                ? tr("Настройки сохранены.", "Preferences saved.")
                : feedback === "concurrent_update"
                  ? tr(
                      "Настройки изменились в другой вкладке. Загрузите текущую версию.",
                      "Preferences changed in another tab. Reload the current version.",
                    )
                  : tr(
                      "Не удалось выполнить действие. Повторите попытку.",
                      "The action failed. Try again.",
                    )}
            </span>
          </span>
          {feedback === "concurrent_update" && retryButton}
        </div>
      )}

      <section className={panel} onPointerMove={trackPointerSheen}>
        <h2 className="text-[19px] font-bold tracking-tight text-ink">
          Telegram
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {binding.state === "ok" ? (
            <>
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px] font-semibold ${
                  binding.value
                    ? "border border-success-border bg-success-bg text-success"
                    : "glass-inset text-ink-muted"
                }`}
              >
                {binding.value
                  ? tr("Чат подключён", "Chat linked")
                  : tr("Чат не подключён", "Chat not linked")}
              </span>
              {binding.value ? (
                <button
                  type="button"
                  className="btn-danger-pill"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      await unlink(request);
                      await linkStatus();
                    })
                  }
                >
                  {tr("Отключить Telegram", "Unlink Telegram")}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary-pill"
                  disabled={busy}
                  onClick={() =>
                    act(async () => setUrl(await issueLink(request)))
                  }
                >
                  {tr("Создать ссылку", "Create link")}
                </button>
              )}
            </>
          ) : binding.state === "error" ? (
            <span className="text-[14px] text-danger">
              {tr("Сервис Telegram недоступен.", "Telegram service unavailable.")}
            </span>
          ) : (
            <span className="text-[14px] text-ink-muted">{loading}</span>
          )}
          {url && (
            <a
              className="btn-glass-pill text-accent-text no-underline"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              {tr("Открыть бота и нажать Start", "Open bot and press Start")}
            </a>
          )}
          <button
            type="button"
            className="btn-glass-pill"
            disabled={busy}
            onClick={() => act(linkStatus)}
          >
            {tr("Проверить привязку", "Check link status")}
          </button>
        </div>
        {binding.state === "ok" && binding.value && (
          <p className="text-[13px] text-ink-muted">
            {tr(
              "В боте доступны расписание из вашего учебного профиля и AI Copilot. Типы уведомлений и время напоминаний настраиваются здесь.",
              "The bot offers your academic timetable and AI Copilot. Manage notification types and reminder times here.",
            )}
          </p>
        )}
      </section>

      <section className={panel} onPointerMove={trackPointerSheen}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[19px] font-bold tracking-tight text-ink">
            {tr("Мои уведомления", "My notifications")}
          </h2>
          <button
            type="button"
            className="btn-glass-pill"
            disabled={busy}
            onClick={() =>
              act(async () =>
                setItems({ state: "ok", value: await feed(request) }),
              )
            }
          >
            <RefreshIcon className="h-4 w-4 text-accent-text" />
            <span>{tr("Обновить ленту", "Refresh feed")}</span>
          </button>
        </div>

        {items.state === "ok" ? (
          items.value.length ? (
            <ul className="glass-inset grid divide-y divide-hairline overflow-hidden rounded-[18px]">
              {items.value.map((item) => (
                <li
                  key={item.id}
                  className="grid justify-items-start gap-2 px-4 py-3.5"
                >
                  <time
                    className="tabular-num text-[12px] font-medium text-ink-muted"
                    dateTime={item.dueAt}
                  >
                    {new Date(item.dueAt).toLocaleString(language)}
                  </time>
                  <p className="whitespace-pre-line text-[14px] text-ink">
                    {item.text}
                  </p>
                  {!item.readAt && (
                    <button
                      type="button"
                      className="btn-glass-pill !min-h-[38px] text-[13px]"
                      disabled={busy}
                      onClick={() =>
                        act(async () => {
                          await markRead(request, item.id);
                          setItems({ state: "ok", value: await feed(request) });
                        })
                      }
                    >
                      <CheckIcon className="h-4 w-4 text-accent-text" />
                      <span>{tr("Отметить прочитанным", "Mark as read")}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-ink-muted">
              {tr("Уведомлений пока нет.", "No notifications yet.")}
            </p>
          )
        ) : items.state === "error" ? (
          <p className="text-[14px] text-danger">{failed}</p>
        ) : (
          <p className="text-[14px] text-ink-muted">{loading}</p>
        )}
      </section>
    </>
  );
}
