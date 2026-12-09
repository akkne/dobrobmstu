"use client";
import { useEffect, useState, type FormEvent } from "react";
import { errorCode, type Request } from "../conference/api";
import type { Language } from "../lectures/copy";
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
const button =
  "rounded-lg border border-input-border px-3 py-2 disabled:opacity-50";
const panel = "grid gap-4 rounded-2xl border border-line p-5";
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
    <button type="button" className={button} onClick={retry}>
      {tr("Обновить", "Reload")}
    </button>
  );
  const loading = tr("Загрузка…", "Loading…");
  return (
    <>
      <section className={panel}>
        <h2 className="text-xl font-semibold">
          {tr("Типы уведомлений", "Notification types")}
        </h2>
        <p className="text-muted">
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
            {categories.map((key, index) => (
              <fieldset
                key={key}
                className="grid gap-2 border-b border-line pb-3 sm:grid-cols-2"
              >
                <legend className="sr-only">{labels[language][index]}</legend>
                <label className="flex items-center gap-2">
                  <input
                    name={key}
                    type="checkbox"
                    defaultChecked={prefs.value.types[key].enabled}
                  />
                  {labels[language][index]}
                </label>
                <label className="flex items-center gap-2 text-sm">
                  {tr("Уведомлять за, мин", "Notify before, min")}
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
                    className="w-20 rounded border border-input-border p-2"
                  />
                </label>
              </fieldset>
            ))}
            <button
              disabled={busy}
              className="justify-self-start rounded-lg bg-action px-4 py-2 text-white"
            >
              {tr("Сохранить настройки", "Save preferences")}
            </button>
          </form>
        ) : (
          <div>
            {prefs.state === "error" ? (
              <>
                {failed} {retryButton}
              </>
            ) : (
              loading
            )}
          </div>
        )}
      </section>
      {feedback && (
        <div role={feedback === "saved" ? "status" : "alert"}>
          {feedback === "saved" ? (
            tr("Настройки сохранены.", "Preferences saved.")
          ) : feedback === "concurrent_update" ? (
            <>
              {tr(
                "Настройки изменились в другой вкладке. Загрузите текущую версию.",
                "Preferences changed in another tab. Reload the current version.",
              )}{" "}
              {retryButton}
            </>
          ) : (
            tr(
              "Не удалось выполнить действие. Повторите попытку.",
              "The action failed. Try again.",
            )
          )}
        </div>
      )}
      <section className={panel}>
        <h2 className="text-xl font-semibold">Telegram</h2>
        <div className="flex flex-wrap items-center gap-3">
          {binding.state === "ok" ? (
            <>
              <span>
                {binding.value
                  ? tr("Чат подключён", "Chat linked")
                  : tr("Чат не подключён", "Chat not linked")}
              </span>
              {binding.value ? (
                <button
                  className={button}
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
                  className={button}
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
            tr("Сервис Telegram недоступен.", "Telegram service unavailable.")
          ) : (
            loading
          )}
          {url && (
            <a
              className="underline"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              {tr("Открыть бота и нажать Start", "Open bot and press Start")}
            </a>
          )}
          <button
            className={button}
            disabled={busy}
            onClick={() => act(linkStatus)}
          >
            {tr("Проверить привязку", "Check link status")}
          </button>
        </div>
        {binding.state === "ok" && binding.value && (
          <p className="text-sm text-muted">
            {tr(
              "Для расписания выберите группу командой /group в боте. Баллы подключаются через /grades.",
              "Choose your timetable group with /group in the bot. Use /grades to connect module scores.",
            )}
          </p>
        )}
      </section>
      <section className={panel}>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">
            {tr("Мои уведомления", "My notifications")}
          </h2>
          <button
            className={button}
            disabled={busy}
            onClick={() =>
              act(async () =>
                setItems({ state: "ok", value: await feed(request) }),
              )
            }
          >
            {tr("Обновить ленту", "Refresh feed")}
          </button>
        </div>
        {items.state === "ok" ? (
          items.value.length ? (
            <ul className="grid gap-3">
              {items.value.map((item) => (
                <li
                  key={item.id}
                  className="grid justify-items-start gap-2 border-t border-line pt-3"
                >
                  <time className="text-sm text-muted" dateTime={item.dueAt}>
                    {new Date(item.dueAt).toLocaleString(language)}
                  </time>
                  <p className="whitespace-pre-line">{item.text}</p>
                  {!item.readAt && (
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() =>
                        act(async () => {
                          await markRead(request, item.id);
                          setItems({ state: "ok", value: await feed(request) });
                        })
                      }
                    >
                      {tr("Отметить прочитанным", "Mark as read")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            tr("Уведомлений пока нет.", "No notifications yet.")
          )
        ) : items.state === "error" ? (
          failed
        ) : (
          loading
        )}
      </section>
    </>
  );
}
