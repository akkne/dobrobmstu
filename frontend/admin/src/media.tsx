"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, api, newsPath, type Attachment, type Locale, type News } from "./contracts";
import type { AdminCopy } from "./copy";
import { uploadFile } from "./upload";

type Upload = { id: number; file: File; value: number; state: "queued" | "active" | "done" | "failed"; error?: string };

export function MediaManager({ article, body, locale, text, disabled, report, setBusy, setDirty, accept, insert }: {
  article: News; body: string; locale: Locale; text: AdminCopy; disabled: boolean;
  report: (error: unknown) => void; setBusy: (busy: boolean) => void; setDirty: (dirty: boolean) => void;
  accept: (article: News) => void; insert: (file: Attachment) => void;
}) {
  const [attachments, setAttachments] = useState(article.attachments);
  const [cover, setCover] = useState(article.coverAttachmentId);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [confirmation, setConfirmation] = useState<Attachment | null>(null);
  const active = useRef<AbortController | null>(null);
  const queueId = useRef(0);
  const original = useRef(article);
  const url = newsPath + "/" + article.id + "/attachments";
  const dirty = cover !== article.coverAttachmentId || attachments !== article.attachments;

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { setDirty(dirty); }, [dirty, setDirty]);

  function adopt(next: News) {
    original.current = next;
    setAttachments(next.attachments);
    setCover(next.coverAttachmentId);
    accept(next);
  }

  function updateAttachment(id: string, value: string) {
    setAttachments(items => items.map(item => item.id === id ? { ...item, altText: value } : item));
  }

  function shift(index: number, offset: number) {
    const next = [...attachments];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setAttachments(next);
  }

  async function run(files: File[]) {
    const entries = files.map(file => ({ id: ++queueId.current, file, value: 0, state: "queued" as const }));
    setUploads(entries);
    setBusy(true);
    function update(id: number, delta: Partial<Upload>) {
      setUploads(items => items.map(item => item.id === id ? { ...item, ...delta } : item));
    }
    try {
      for (const entry of entries) {
        const controller = new AbortController();
        active.current = controller;
        update(entry.id, { state: "active" });
        try {
          const next = await uploadFile(url, entry.file, original.current.revision, locale, controller.signal,
            value => update(entry.id, { value }));
          adopt(next);
          update(entry.id, { state: "done", value: 100 });
        } catch (error) {
          const aborted = error instanceof DOMException && error.name === "AbortError";
          update(entry.id, { state: "failed", error: aborted ? text.canceled : error instanceof Error && error.message || text.unavailable });
          if (error instanceof ApiError && [401, 403, 409].includes(error.status)) {
            report(error);
            for (const waiting of entries.filter(item => item.id > entry.id)) {
              update(waiting.id, { state: "failed", error: text.canceled });
            }
            break;
          }
        }
      }
    } finally {
      active.current = null;
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      adopt(await api<News>(url, locale, { method: "PUT", body: JSON.stringify({
        revision: article.revision,
        coverAttachmentId: cover,
        attachments: attachments.map(item => ({ id: item.id, altText: item.altText?.trim() || null })),
      }) }));
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirmation) return;
    const id = confirmation.id;
    setConfirmation(null);
    if (body.toLowerCase().includes("attachment:" + id.toLowerCase())) {
      report(new Error(text.inUse));
      return;
    }
    setBusy(true);
    try {
      adopt(await api<News>(url + "/" + id, locale, {
        method: "DELETE", headers: { "If-Match": '"' + article.revision + '"' },
      }));
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  const bytes = new Intl.NumberFormat(locale, { style: "unit", unit: "megabyte", maximumFractionDigits: 2 });
  return <section className="media-manager" aria-labelledby="attachments-title">
    <h3 id="attachments-title">{text.attachments}</h3>
    <label className="file-input">{text.chooseFiles}
      <input type="file" multiple
        accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/webm,.webm,.mp4"
        disabled={disabled || dirty} onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) void run(files);
        }} />
    </label>
    <p className="muted">{text.formats}</p>
    {!!uploads.length && <ul className="upload-list" aria-live="polite">
      {uploads.map(upload => <li key={upload.id}>
        <strong>{upload.file.name}</strong> · {bytes.format(upload.file.size / 1e6)}
        <div className="actions">
          {upload.state === "active" && <>
            <progress max={100} value={upload.value} aria-label={text.uploading + " " + upload.file.name} />
            <button type="button" onClick={() => active.current?.abort()}>{text.cancel}</button>
          </>}
          {upload.state === "queued" && <span>{text.queued}</span>}
          {upload.state === "done" && <span>{text.uploaded}</span>}
          {upload.state === "failed" && <>
            <span className="error">{upload.error}</span>
            <button type="button" disabled={disabled || dirty} onClick={() => void run([upload.file])}>{text.retry}</button>
          </>}
        </div>
      </li>)}
    </ul>}
    {!!attachments.length && <ol className="attachments">
      {attachments.map((item, index) => <li key={item.id}>
        {item.mediaType.startsWith("image/") &&
          <img className="media-thumb" src={item.url} alt={item.altText || item.displayName} loading="lazy" decoding="async" />}
        <a href={item.url} target="_blank" rel="noreferrer">{item.displayName}</a>
        <span className="muted"> · {bytes.format(item.sizeBytes / 1e6)}</span>
        {cover === item.id && <p className="cover-label">{text.cover}</p>}
        <label>{text.attachmentAlt}<input disabled={disabled} value={item.altText ?? ""} maxLength={500}
          onChange={event => updateAttachment(item.id, event.target.value)} /></label>
        <div className="actions">
          <button type="button" disabled={disabled} onClick={() => insert(item)}>{text.insert}</button>
          {item.mediaType.startsWith("image/") && <button type="button" disabled={disabled}
            onClick={() => setCover(cover === item.id ? null : item.id)}>{cover === item.id ? text.clearCover : text.setCover}</button>}
          <button type="button" disabled={disabled || index === 0} onClick={() => shift(index, -1)}>{text.up}</button>
          <button type="button" disabled={disabled || index === attachments.length - 1} onClick={() => shift(index, 1)}>{text.down}</button>
          <button className="danger" type="button" disabled={disabled || dirty} onClick={() => setConfirmation(item)}>{text.remove}</button>
        </div>
      </li>)}
    </ol>}
    {dirty && <div className="actions">
      <button className="primary" type="button" disabled={disabled} onClick={() => void save()}>{text.saveMedia}</button>
      <button type="button" disabled={disabled} onClick={() => {
        setAttachments(article.attachments); setCover(article.coverAttachmentId);
      }}>{text.discardMedia}</button>
    </div>}
    {confirmation && <div className="notice" role="alert">
      <p>{text.removeMedia.replace("{name}", confirmation.displayName)}</p>
      <div className="actions">
        <button className="danger" type="button" disabled={disabled} onClick={() => void remove()}>{text.remove}</button>
        <button type="button" onClick={() => setConfirmation(null)}>{text.cancel}</button>
      </div>
    </div>}
  </section>;
}
