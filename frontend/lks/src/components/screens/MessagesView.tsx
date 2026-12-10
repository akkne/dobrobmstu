"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowLeft, Download, MessageSquarePlus, Paperclip, Search, Send, X } from "lucide-react";
import { NewConversation } from "@/components/shared/NewConversation";
import { Chip, UserAvatar } from "@/components/ui/Badges";
import { PrimaryPill, RoundButton } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { readAttachment } from "@/lib/api/messages";
import { TODAY } from "@/lib/domain/demo-data";
import { decodeBase64Bytes, downloadBlob } from "@/lib/domain/exchange";
import { tr, word } from "@/lib/i18n/dictionaries";
import { dateLabel } from "@/lib/i18n/format";
import type { Attachment } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

const MAX_ATTACHMENT_BYTES = 256 * 1024;

export function MessagesView() {
  const {
    lang,
    contacts,
    ssoUser,
    canStartConversation,
    startConversation,
    selectedContactId,
    setSelectedContactId,
    sendMessage,
    announce,
  } = usePortal();

  const searchParams = useSearchParams();
  const urlContactId = searchParams.get("id");
  const [pickedForUrl, setPickedForUrl] = useState<{ base: string | null; id: string } | null>(null);
  const [mobileView, setMobileView] = useState<"thread" | "list">("thread");
  const [isCompact, setIsCompact] = useState(false);
  const [query, setQuery] = useState("");
  const [pickerAccount, setPickerAccount] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [fileError, setFileError] = useState("");
  const [sending, setSending] = useState(false);
  const streamRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const needle = query.trim().toLowerCase();
  const filteredContacts = contacts.filter((c) =>
    [word(lang, c.name), word(lang, c.preview), ...c.messages.map((m) => word(lang, m.text))].some(
      (txt) => txt.toLowerCase().includes(needle),
    ),
  );

  const manualForUrl = pickedForUrl && pickedForUrl.base === urlContactId ? pickedForUrl.id : null;
  const preferredId = manualForUrl ?? urlContactId ?? selectedContactId;
  const activeContact =
    contacts.find((c) => c.id === preferredId) ??
    contacts.find((c) => c.id === selectedContactId) ??
    filteredContacts[0] ??
    contacts[0];

  useEffect(() => {
    const mql = window.matchMedia("(max-width: 767px)");
    const update = () => setIsCompact(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.scrollTop = streamRef.current.scrollHeight;
    }
  }, [activeContact?.id, activeContact?.messages.length]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError("");
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setFileError(
        tr(lang, "Файл превышает ограничение 256 КБ.", "File exceeds the 256 KB limit."),
      );
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] ?? "" : result;
      setAttachment({ name: file.name, base64 });
    };
    reader.readAsDataURL(file);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContact || sending) return;
    const text = draft.trim();
    const file = activeContact.memberIds ? undefined : attachment ?? undefined;
    if (!text && !file) return;
    setSending(true);
    try {
      if (!(await sendMessage(activeContact.id, text, file))) return;
      setDraft("");
      setAttachment(null);
      setFileError("");
      if (fileRef.current) fileRef.current.value = "";
    } finally {
      setSending(false);
    }
  };

  const unreadTotal = contacts.filter((c) => c.unread).length;
  const showList = !isCompact || !activeContact || mobileView === "list";
  const showThread = !isCompact || (Boolean(activeContact) && mobileView === "thread");

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Мессенджер", "Messages")}
        actions={canStartConversation && ssoUser && (
          <PrimaryPill onClick={() => setPickerAccount(ssoUser.id)} aria-haspopup="dialog">
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            {tr(lang, "Новый диалог", "New conversation")}
          </PrimaryPill>
        )}
        eyebrow={
          unreadTotal > 0 ? (
            <Chip>
              {unreadTotal} {tr(lang, "непрочитано", "unread")}
            </Chip>
          ) : undefined
        }
      />

      {canStartConversation && ssoUser && pickerAccount === ssoUser.id && (
        <NewConversation lang={lang} onClose={() => setPickerAccount(null)} onSelect={async (recipient) => {
          const threadId = await startConversation(recipient);
          if (!threadId) return false;
          setPickedForUrl({ base: urlContactId, id: threadId });
          setQuery("");
          setDraft("");
          setAttachment(null);
          setFileError("");
          if (fileRef.current) fileRef.current.value = "";
          setPickerAccount(null);
          setMobileView("thread");
          return true;
        }} />
      )}

      <InteractiveCard
        padded={false}
        rim
        tilt={false}
        accent="amber"
        className="overview-reveal grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] overflow-hidden h-[calc(100dvh-210px)] min-h-[380px] md:h-[calc(100dvh-215px)]"
      >
        {showList && (
        <aside className="flex md:order-2 flex-col min-w-0 min-h-0 md:border-l border-hairline">
          <div className="shrink-0 p-3 border-b border-hairline">
            <div className="glass-inset flex items-center gap-2 rounded-full px-3 py-1.5">
              <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
              <label className="sr-only" htmlFor="burmalstu-chat-search">
                {tr(lang, "Поиск по чатам", "Search chats")}
              </label>
              <input
                id="burmalstu-chat-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr(lang, "Поиск", "Search")}
                className="w-full min-w-0 rounded-md bg-transparent text-[13px] text-ink outline-none"
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-hairline">
            {filteredContacts.length === 0 ? (
              <div className="p-3">
                <StateBlock
                  variant="empty"
                  message={tr(lang, "Диалоги не найдены", "No conversations found")}
                />
              </div>
            ) : (
              filteredContacts.map((contact) => {
                const selected = contact.id === activeContact?.id;
                const lastMsg = contact.messages[contact.messages.length - 1];
                const previewText = lastMsg
                  ? lastMsg.preview || word(lang, lastMsg.text)
                  : word(lang, contact.preview);
                const lastTime = lastMsg?.time ?? word(lang, contact.time);

                return (
                  <button
                    key={contact.id}
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    onClick={() => {
                      setPickedForUrl({ base: urlContactId, id: contact.id });
                      setSelectedContactId(contact.id);
                      setMobileView("thread");
                    }}
                    className={`relative flex min-w-0 w-full items-center gap-2.5 px-3.5 py-3 text-left transition-colors cursor-pointer ${
                      selected
                        ? "bg-selected"
                        : contact.unread
                          ? "bg-selected/35 hover:bg-hover"
                          : "hover:bg-hover"
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="messages-active-bar"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent"
                      />
                    )}
                    <UserAvatar name={word(lang, contact.initials)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="truncate text-[14px] font-semibold text-ink">
                          {word(lang, contact.name)}
                        </strong>
                        <span className="shrink-0 text-[11px] text-ink-muted tabular-nums">
                          {lastTime}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="truncate text-[12px] text-ink-muted">{previewText}</p>
                        {contact.unread && (
                          <span
                            className="h-2 w-2 shrink-0 rounded-full bg-accent"
                            aria-label={tr(lang, "Непрочитано", "Unread")}
                          />
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
        )}

        {showThread && (activeContact ? (
          <div className="flex md:order-1 flex-col min-w-0 min-h-0">
            <header className="shrink-0 flex items-center justify-between gap-3 border-b border-hairline px-3 sm:px-4 py-3">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <RoundButton
                  ghost
                  className="md:hidden shrink-0"
                  aria-label={tr(lang, "К списку диалогов", "Back to conversations")}
                  onClick={() => setMobileView("list")}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </RoundButton>
                <UserAvatar name={word(lang, activeContact.initials)} />
                <div className="min-w-0">
                  <h2 className="truncate text-[15px] font-semibold text-ink">
                    {word(lang, activeContact.name)}
                  </h2>
                  <p className="text-[12px] text-ink-muted">
                    {tr(lang, "Московское время (MSK)", "Moscow time (MSK)")}
                  </p>
                </div>
              </div>
            </header>

            <div
              ref={streamRef}
              className="flex-1 min-h-0 overflow-y-auto px-4 py-4 flex flex-col gap-3"
            >
              <div className="self-center glass-inset rounded-full px-3 py-1 text-[11px] font-semibold text-ink-muted">
                {dateLabel(TODAY, lang)}
              </div>

              {activeContact.messages.map((msg, idx) => {
                const body = word(lang, msg.text);
                return (
                  <motion.div
                    key={msg.id ?? `${activeContact.id}-${idx}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                    className={`max-w-[82%] grid gap-1.5 rounded-[16px] px-3.5 py-2.5 text-[14px] ${
                      msg.own
                        ? "self-end rounded-br-[6px] bg-selected text-ink"
                        : "self-start rounded-bl-[6px] glass-strong text-ink"
                    }`}
                  >
                    {body && <p className="wrap-anywhere whitespace-pre-line">{body}</p>}
                    {(msg.file || (msg.id && msg.attachmentName)) && (
                      <button
                        type="button"
                        onClick={() => {
                          const file = msg.file
                            ? Promise.resolve(msg.file)
                            : readAttachment(activeContact.id, msg.id!, { lang });
                          void file
                            .then(({ name, base64 }) => {
                              downloadBlob(
                                name,
                                decodeBase64Bytes(base64),
                                "application/octet-stream",
                              );
                              announce(tr(lang, `Файл ${name} загружен`, `Downloaded ${name}`));
                            })
                            .catch(() =>
                              announce(tr(lang, "Вложение недоступно.", "Attachment unavailable.")),
                            );
                        }}
                        className="glass-inset inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[12px] font-semibold text-accent-text hover:bg-hover cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="truncate max-w-[180px]">
                          {msg.file?.name ?? msg.attachmentName}
                        </span>
                      </button>
                    )}
                    <span className="justify-self-end text-[11px] text-ink-muted tabular-nums">
                      {msg.time}
                    </span>
                  </motion.div>
                );
              })}
            </div>

            <footer className="shrink-0 border-t border-hairline p-3 grid gap-2">
              {attachment && !activeContact.memberIds && (
                <div className="glass-inset inline-flex items-center gap-2 justify-self-start rounded-full px-3 py-1 text-[12px] text-ink">
                  <Paperclip className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span className="truncate max-w-[200px]">{attachment.name}</span>
                  <button
                    type="button"
                    aria-label={tr(lang, "Удалить вложение", "Remove attachment")}
                    onClick={() => setAttachment(null)}
                    className="text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
              {fileError && (
                <p role="alert" className="text-[12px] text-danger font-medium">
                  {fileError}
                </p>
              )}

              <form onSubmit={handleSend} className="flex items-center gap-2">
                {!activeContact.memberIds && (
                  <>
                    <input
                      ref={fileRef}
                      type="file"
                      className="hidden"
                      onChange={handleFileChange}
                      aria-label={tr(lang, "Прикрепить файл", "Attach file")}
                    />
                    <RoundButton
                      onClick={() => fileRef.current?.click()}
                      aria-label={tr(lang, "Прикрепить файл", "Attach file")}
                    >
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                    </RoundButton>
                  </>
                )}
                <label className="sr-only" htmlFor="burmalstu-chat-input">
                  {tr(lang, "Сообщение", "Message")}
                </label>
                <input
                  id="burmalstu-chat-input"
                  type="text"
                  maxLength={800}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={tr(lang, "Написать сообщение...", "Write a message...")}
                  className="glass-inset min-w-0 flex-1 rounded-full px-4 py-2 text-[14px] text-ink"
                />
                <PrimaryPill
                  type="submit"
                  disabled={sending || (!draft.trim() && (!attachment || Boolean(activeContact.memberIds)))}
                  aria-label={tr(lang, "Отправить", "Send")}
                  className="!px-3 sm:!px-5 shrink-0"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">{tr(lang, "Отправить", "Send")}</span>
                </PrimaryPill>
              </form>
            </footer>
          </div>
        ) : (
          <div className="md:order-1 p-6 text-[13px] text-ink-muted">
            {canStartConversation && contacts.length === 0
              ? tr(lang, "У вас пока нет диалогов.", "You have no conversations yet.")
              : tr(lang, "Выберите диалог", "Select a conversation")}
          </div>
        ))}
      </InteractiveCard>
    </div>
  );
}
