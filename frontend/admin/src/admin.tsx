"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { ApiError, api, newsPath, type Attachment, type Locale, type News, type NewsStatus, type Page } from "./contracts";
import { copy, date, type AdminCopy } from "./copy";
import { VisualEditor, type InsertMedia } from "./editor";
import { MediaManager } from "./media";

type Preview = ComponentType<{ body: string; attachments: Attachment[]; locale: Locale }>;
type Screen = "list" | "new" | News;
type Notice = keyof AdminCopy;

function problem(error: unknown, text: AdminCopy) {
  if (error instanceof ApiError) {
    if (error.status === 401) return text.expired;
    if (error.status === 403) return text.denied;
    if (error.code === "concurrent_update") return text.changed;
    if (error.code === "attachment_in_use") return text.inUse;
    return error.message || text.unavailable;
  }
  return error instanceof Error && error.message && !(error instanceof TypeError) ? error.message : text.unavailable;
}

export default function Admin({ locale, Preview }: { locale: Locale; Preview: Preview }) {
  const text = copy[locale];
  const [screen, setScreen] = useState<Screen>("list");
  const [notice, setNotice] = useState<Notice | null>(null);
  return <main className="shell section-pad admin-page" id="main">
    <p className="muted admin-eyebrow">{text.admin}</p>
    {notice && <p className="notice" role="status">{text[notice]}</p>}
    {screen === "list"
      ? <NewsList locale={locale} text={text} open={article => { setNotice(null); setScreen(article); }}
          announce={setNotice} />
      : <NewsEditor initial={screen === "new" ? null : screen} locale={locale} text={text} Preview={Preview}
          close={() => setScreen("list")} announce={setNotice} />}
  </main>;
}

function NewsList({ locale, text, open, announce }: {
  locale: Locale; text: AdminCopy; open: (article: News | "new") => void; announce: (message: Notice) => void;
}) {
  const [filter, setFilter] = useState("");
  const [result, setResult] = useState<Page<News> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [working, setWorking] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [confirmation, setConfirmation] = useState<News | null>(null);
  const version = useRef(0);

  function listUrl(cursor?: string) {
    const query = new URLSearchParams({ limit: "20" });
    if (filter) query.set("status", filter);
    if (cursor) query.set("cursor", cursor);
    return newsPath + "?" + query;
  }

  useEffect(() => {
    const controller = new AbortController();
    const id = ++version.current;
    const query = new URLSearchParams({ limit: "20" });
    if (filter) query.set("status", filter);
    api<Page<News>>(newsPath + "?" + query, locale, { signal: controller.signal }).then(
      page => { if (!controller.signal.aborted && id === version.current) { setResult(page); setError(null); } },
      error => { if (!controller.signal.aborted && id === version.current) setError(error); },
    );
    return () => controller.abort();
  }, [filter, locale, refresh]);

  function reload() {
    setResult(null);
    setError(null);
    setRefresh(value => value + 1);
  }

  async function execute(operation: () => Promise<void>) {
    setWorking(true);
    setError(null);
    try { await operation(); } catch (error) { setError(error); } finally { setWorking(false); }
  }

  async function next() {
    if (!result?.nextCursor) return;
    const id = version.current;
    await execute(async () => {
      const page = await api<Page<News>>(listUrl(result.nextCursor!), locale);
      if (id !== version.current) return;
      const seen = new Set(result.items.map(item => item.id));
      setResult({ items: [...result.items, ...page.items.filter(item => !seen.has(item.id))], nextCursor: page.nextCursor });
    });
  }

  async function remove(article: News) {
    setConfirmation(null);
    await execute(async () => {
      await api(newsPath + "/" + article.id, locale, { method: "DELETE", headers: { "If-Match": '"' + article.revision + '"' } });
      announce("doneRemoved");
      reload();
    });
  }

  async function unpublish(article: News) {
    await execute(async () => {
      await api(newsPath + "/" + article.id, locale, { method: "PATCH", body: JSON.stringify({ revision: article.revision, status: "draft" }) });
      announce("doneUnpublished");
      reload();
    });
  }

  const authorizationError = error instanceof ApiError && [401, 403].includes(error.status);
  return <>
    <div className="admin-heading">
      <h1>{text.news}</h1>
      {result && !authorizationError && <button className="primary" type="button" disabled={working} onClick={() => open("new")}>{text.create}</button>}
    </div>
    <div className="actions list-filter">
      <label>{text.news} <select aria-label={text.all} value={filter} disabled={working} onChange={event => {
        setResult(null); setError(null); setFilter(event.target.value);
      }}>
        <option value="">{text.all}</option><option value="draft">{text.draft}</option>
        <option value="published">{text.published}</option>
      </select></label>
      <button type="button" disabled={working} onClick={reload}>{text.refresh}</button>
    </div>
    {!!error && <div className="notice error" role="alert">
      <p>{problem(error, text)}</p>
      {error instanceof ApiError && error.status === 401
        ? <a href="/login?next=admin">{text.signIn}</a>
        : <button type="button" onClick={reload}>{text.retry}</button>}
    </div>}
    {!result && !error && <p role="status">{text.loading}</p>}
    {result && !authorizationError && (result.items.length ? <ul className="admin-list">
      {result.items.map(article => {
        const cover = article.attachments.find(item => item.id === article.coverAttachmentId);
        return <li className="panel" key={article.id}>
          {cover && <img className="list-cover" src={cover.url} alt={cover.altText ?? ""} loading="lazy" />}
          <div className="list-content">
            <span className="status-label">{text[article.status]}</span>
            <h2>{article.title}</h2>
            <p className="muted">{text.updated} <time dateTime={article.updatedAt}>{date(article.updatedAt, locale)}</time>
              {article.publishedAt && <> · {text.publishedOn} <time dateTime={article.publishedAt}>{date(article.publishedAt, locale)}</time></>}</p>
            <div className="actions">
              <button type="button" disabled={working} onClick={() => void execute(async () => {
                open(await api<News>(newsPath + "/" + article.id, locale));
              })}>{text.edit}</button>
              {article.status === "published" && <button type="button" disabled={working} onClick={() => void unpublish(article)}>{text.unpublish}</button>}
              <button className="danger" type="button" disabled={working} onClick={() => setConfirmation(article)}>{text.remove}</button>
            </div>
            {confirmation?.id === article.id && <div className="notice" role="alert">
              <p>{text.removeNews.replace("{name}", article.title)}</p>
              <div className="actions">
                <button className="danger" type="button" disabled={working} onClick={() => void remove(article)}>{text.remove}</button>
                <button type="button" onClick={() => setConfirmation(null)}>{text.cancel}</button>
              </div>
            </div>}
          </div>
        </li>;
      })}
    </ul> : <p className="notice">{text.empty}</p>)}
    {result?.nextCursor && !authorizationError && <button type="button" disabled={working} onClick={() => void next()}>{text.more}</button>}
  </>;
}

function NewsEditor({ initial, locale, text, Preview, close, announce }: {
  initial: News | null; locale: Locale; text: AdminCopy; Preview: Preview; close: () => void; announce: (message: Notice) => void;
}) {
  const [article, setArticle] = useState(initial);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [mode, setMode] = useState<"visual" | "source" | "preview">("visual");
  const [error, setError] = useState<unknown>(null);
  const [latest, setLatest] = useState<News | null>(null);
  const [busy, setBusy] = useState(false);
  const [mediaDirty, setMediaDirty] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [editorId, setEditorId] = useState(0);
  const [mediaId, setMediaId] = useState(0);
  const inserter = useRef<InsertMedia | null>(null);
  const dirty = title !== (article?.title ?? "") || body !== (article?.body ?? "") || mediaDirty;
  const conflict = error instanceof ApiError && error.code === "concurrent_update";

  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    function confirmExit(event: Event) { if (!window.confirm(text.leave)) event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    window.addEventListener("news-editor-leave", confirmExit);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("news-editor-leave", confirmExit);
    };
  }, [dirty, busy, text.leave]);

  function accept(next: News, message: Notice) {
    setArticle(next);
    if (message !== "mediaSaved") {
      setTitle(next.title);
      setBody(next.body);
      setEditorId(id => id + 1);
      setMediaId(id => id + 1);
    }
    setError(null);
    announce(message);
  }

  function insert(item: Attachment) {
    if (mode === "visual" && inserter.current) { inserter.current(item); return; }
    const label = (item.altText || item.displayName).replace(/[\\[\]]/g, "\\$&");
    const prefix = item.mediaType.startsWith("image/") ? "!" : "";
    setBody(value => value + "\n\n" + prefix + "[" + label + "](attachment:" + item.id + ")\n");
    setMode("source");
  }

  async function save(status: NewsStatus, message: Notice) {
    if (!title.trim()) { setError(new Error(text.titleRequired)); return; }
    setBusy(true);
    setError(null);
    try {
      const next = await api<News>(article ? newsPath + "/" + article.id : newsPath, locale, {
        method: article ? "PATCH" : "POST",
        body: JSON.stringify({ title, body, status, ...(article && { revision: article.revision }) }),
      });
      accept(next, message);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  async function loadLatest() {
    if (!article) return;
    setBusy(true);
    try {
      setLatest(await api<News>(newsPath + "/" + article.id, locale));
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  async function retrySession() {
    setBusy(true);
    try {
      const profile = await api<{ role: string }>("/api/v1/users/me", locale);
      setError(profile.role === "admin" ? null : new ApiError(403, "forbidden", ""));
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  function chooseServer(keepText: boolean) {
    if (!latest) return;
    setArticle(latest);
    if (!keepText) { setTitle(latest.title); setBody(latest.body); }
    setEditorId(id => id + 1);
    setMediaId(id => id + 1);
    setMediaDirty(false);
    setLatest(null);
    setError(null);
  }

  async function remove() {
    if (!article) return;
    setBusy(true);
    setConfirmation(false);
    try {
      await api(newsPath + "/" + article.id, locale, { method: "DELETE", headers: { "If-Match": '"' + article.revision + '"' } });
      announce("doneRemoved");
      close();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  const expired = error instanceof ApiError && error.status === 401;
  const locked = busy || conflict || expired || error instanceof ApiError && error.status === 403;
  return <>
    <button type="button" disabled={busy} onClick={() => { if (!dirty || window.confirm(text.leave)) close(); }}>← {text.back}</button>
    <div className="admin-heading">
      <h1>{article?.title || text.create}</h1>
      <span className="status-label">{text[article?.status ?? "draft"]}</span>
    </div>
    {!!error && <div className="notice error" role="alert">
      <p>{problem(error, text)}{error instanceof ApiError && error.requestId ? " (" + error.requestId + ")" : ""}</p>
      {expired && <div className="actions">
        <a href="/login?next=admin" target="_blank" rel="noreferrer">{text.signIn}</a>
        <button type="button" disabled={busy} onClick={() => void retrySession()}>{text.retry}</button>
      </div>}
      {conflict && !latest && <button type="button" disabled={busy} onClick={() => void loadLatest()}>{text.loadLatest}</button>}
    </div>}
    {latest && <div className="notice" role="region" aria-label={text.serverCopy}>
      <h2>{text.serverCopy}</h2>
      <p>{latest.title}</p>
      <pre className="server-copy">{latest.body}</pre>
      <p>{text.keepHint}</p>
      <div className="actions">
        <button type="button" onClick={() => chooseServer(false)}>{text.useServer}</button>
        <button type="button" onClick={() => chooseServer(true)}>{text.keepMine}</button>
      </div>
    </div>}
    <div className="admin-edit-grid">
      <section className="panel edit-panel">
        <label>{text.title}<input disabled={busy} maxLength={200} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <div className="actions editor-modes">
          {(["visual", "source", "preview"] as const).map(item => <button key={item} type="button" aria-pressed={mode === item}
            onClick={() => setMode(item)}>{text[item]}</button>)}
        </div>
        {mode === "visual" && <VisualEditor key={editorId} body={body} attachments={article?.attachments ?? []} text={text}
          disabled={busy} update={setBody} inserter={inserter} />}
        {mode === "source" && <label>{text.body}<textarea rows={14} disabled={busy} maxLength={100000} value={body}
          onChange={event => setBody(event.target.value)} /></label>}
        {mode === "preview" && <section className="editor-preview" aria-label={text.preview}>
          <h2>{title || text.noTitle}</h2><Preview body={body} attachments={article?.attachments ?? []} locale={locale} />
        </section>}
        <div className="actions editor-actions">
          <button type="button" disabled={locked || mediaDirty} onClick={() => void save(article?.status ?? "draft", "saved")}>
            {article?.status === "published" ? text.save : text.saveDraft}
          </button>
          {article?.status === "published"
            ? <button type="button" disabled={locked || mediaDirty} onClick={() => void save("draft", "doneUnpublished")}>{text.unpublish}</button>
            : <button className="primary" type="button" disabled={locked || mediaDirty} onClick={() => void save("published", "donePublished")}>{text.publish}</button>}
          {article && <button className="danger" type="button" disabled={locked || mediaDirty} onClick={() => setConfirmation(true)}>{text.remove}</button>}
        </div>
        {confirmation && <div className="notice" role="alert">
          <p>{text.removeNews.replace("{name}", article?.title ?? title)}</p>
          <div className="actions">
            <button className="danger" type="button" disabled={locked} onClick={() => void remove()}>{text.remove}</button>
            <button type="button" onClick={() => setConfirmation(false)}>{text.cancel}</button>
          </div>
        </div>}
      </section>
      <aside className="panel edit-panel">
        {article
          ? <MediaManager key={mediaId} article={article} body={body} locale={locale} text={text} disabled={locked}
              report={setError} setBusy={setBusy} setDirty={setMediaDirty} accept={value => accept(value, "mediaSaved")} insert={insert} />
          : <p>{text.preparation}</p>}
      </aside>
    </div>
  </>;
}
