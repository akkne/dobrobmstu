"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Crown,
  Download,
  GraduationCap,
  Loader2,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  UserRound,
  UserSearch,
  Users,
  X,
} from "lucide-react";
import {
  PersonProfileCard,
  personSummaryLine,
  roleBadges,
} from "@/components/shared/PersonProfileCard";
import { Chip, UserAvatar } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill, RoundButton } from "@/components/ui/Buttons";
import { GlassModal } from "@/components/ui/GlassModal";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { readAttachment } from "@/lib/api/messages";
import {
  personInitials,
  searchCombinedPeople,
  type PeopleRoleFilter,
  type PeopleSearchResult,
} from "@/lib/api/people";
import { TODAY } from "@/lib/domain/demo-data";
import { decodeBase64Bytes, downloadBlob } from "@/lib/domain/exchange";
import { mapApiErrorMessage, tr, word } from "@/lib/i18n/dictionaries";
import { dateLabel } from "@/lib/i18n/format";
import type { Attachment, ChatMessage, DirectoryPerson } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

const MAX_ATTACHMENT_BYTES = 256 * 1024;

const STARTER_MESSAGES: Array<[string, string]> = [
  ["Здравствуйте! Есть вопрос по учёбе.", "Hello! I have a question about classes."],
  ["Добрый день! Подскажите, пожалуйста, по материалам.", "Good afternoon! Could you share the study materials?"],
  ["Привет! Сверяем расписание на эту неделю.", "Hi! Checking the schedule for this week."],
];

const ROLE_FILTERS: Array<{ value: PeopleRoleFilter; label: [string, string] }> = [
  { value: "all", label: ["Все", "All"] },
  { value: "student", label: ["Студенты", "Students"] },
  { value: "lead", label: ["Старосты", "Headmen"] },
  { value: "teacher", label: ["Преподаватели", "Faculty"] },
];

function pluralRu(count: number, one: string, few: string, many: string): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function groupMessagesByDay(messages: ChatMessage[]): Array<{ day: string; items: ChatMessage[] }> {
  const groups: Array<{ day: string; items: ChatMessage[] }> = [];
  for (const msg of messages) {
    const dayKey = msg.sentAt && /^\d{4}-\d{2}-\d{2}/.test(msg.sentAt)
      ? msg.sentAt.slice(0, 10)
      : TODAY;
    const last = groups[groups.length - 1];
    if (last && last.day === dayKey) {
      last.items.push(msg);
    } else {
      groups.push({ day: dayKey, items: [msg] });
    }
  }
  return groups;
}

export function MessagesView() {
  const router = useRouter();
  const {
    lang,
    authMode,
    ssoUser,
    contacts,
    selectedContactId,
    setSelectedContactId,
    sendMessage,
    startDirectChat,
    selectGroup,
    groupOptions,
    announce,
  } = usePortal();

  const live = authMode === "live" && ssoUser !== null;
  const searchParams = useSearchParams();
  const urlContactId = searchParams.get("id");
  const [pickedForUrl, setPickedForUrl] = useState<{ base: string | null; id: string } | null>(null);
  const [isCompact, setIsCompact] = useState(false);
  const [mobileView, setMobileView] = useState<"thread" | "list">("thread");
  const [sidebarMode, setSidebarMode] = useState<"chats" | "people">("chats");
  const [query, setQuery] = useState("");
  const [peopleQuery, setPeopleQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<PeopleRoleFilter>("all");
  const [peopleState, setPeopleState] = useState<PeopleSearchResult | { status: "loading" }>({
    status: "loading",
  });
  const [peopleReloadToken, setPeopleReloadToken] = useState(0);

  const [inspectedPerson, setInspectedPerson] = useState<DirectoryPerson | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [modalPersonOpen, setModalPersonOpen] = useState(false);
  const [startingChat, setStartingChat] = useState(false);

  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [fileError, setFileError] = useState("");
  const [sending, setSending] = useState(false);

  const streamRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const peopleSearchRef = useRef<HTMLInputElement | null>(null);

  const needle = query.trim().toLowerCase();
  const filteredContacts = useMemo(
    () =>
      contacts.filter((c) =>
        [
          word(lang, c.name),
          word(lang, c.preview),
          c.peer?.fullName ?? "",
          c.peer?.groupName ?? "",
          c.peer?.department ?? "",
          ...c.messages.map((m) => word(lang, m.text)),
        ].some((txt) => txt.toLowerCase().includes(needle)),
      ),
    [contacts, lang, needle],
  );

  const activeDirectoryQuery = sidebarMode === "people" ? peopleQuery : query;
  const shouldFetchDirectory = sidebarMode === "people" || needle.length >= 2;

  useEffect(() => {
    if (!shouldFetchDirectory) return;
    const ctrl = new AbortController();
    const delayMs = activeDirectoryQuery.trim() && live ? 180 : 0;
    const timer = window.setTimeout(() => {
      setPeopleState({ status: "loading" });
      void searchCombinedPeople({
        query: activeDirectoryQuery,
        role: sidebarMode === "people" ? roleFilter : "all",
        live,
        lang,
        signal: ctrl.signal,
      }).then((result) => {
        if (!ctrl.signal.aborted) {
          setPeopleState(result);
        }
      });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [shouldFetchDirectory, activeDirectoryQuery, roleFilter, sidebarMode, live, lang, peopleReloadToken]);

  const manualForUrl = pickedForUrl && pickedForUrl.base === urlContactId ? pickedForUrl.id : null;
  const preferredId = manualForUrl ?? urlContactId ?? selectedContactId;
  const activeContact =
    contacts.find((c) => c.id === preferredId) ??
    contacts.find((c) => c.id === selectedContactId) ??
    filteredContacts[0] ??
    contacts[0];

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setIsCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const showList = !isCompact || !activeContact || mobileView === "list";
  const showThread = !isCompact || (Boolean(activeContact) && mobileView === "thread");
  const activePeer = activeContact?.peer ?? null;
  const cardPerson = inspectedPerson ?? activePeer;

  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.scrollTop = streamRef.current.scrollHeight;
    }
  }, [activeContact?.id, activeContact?.messages.length]);

  const openPersonCard = (person: DirectoryPerson) => {
    setInspectedPerson(person);
    setDrawerOpen(true);
    if (typeof window !== "undefined" && !window.matchMedia("(min-width: 1280px)").matches) {
      setModalPersonOpen(true);
    }
  };

  const handleToggleHeaderCard = () => {
    if (!activePeer) return;
    if (typeof window !== "undefined" && !window.matchMedia("(min-width: 1280px)").matches) {
      setInspectedPerson(activePeer);
      setModalPersonOpen(true);
      return;
    }
    if (inspectedPerson && inspectedPerson.id !== activePeer.id) {
      setInspectedPerson(activePeer);
      setDrawerOpen(true);
      return;
    }
    setInspectedPerson(null);
    setDrawerOpen((prev) => !prev);
  };

  const handleStartDirectChat = async (person: DirectoryPerson) => {
    if (startingChat) return;
    setStartingChat(true);
    try {
      const threadId = await startDirectChat(person);
      if (threadId) {
        setPickedForUrl({ base: urlContactId, id: threadId });
        setInspectedPerson(person);
        setModalPersonOpen(false);
        setMobileView("thread");
        setSidebarMode("chats");
        window.setTimeout(() => chatInputRef.current?.focus(), 60);
      }
    } finally {
      setStartingChat(false);
    }
  };

  const handleOpenSchedule = (person: DirectoryPerson) => {
    setModalPersonOpen(false);
    if (person.scheduleTeacherId) {
      router.push(`/calendar?teacher=${encodeURIComponent(person.scheduleTeacherId)}`);
      return;
    }
    const targetGroup = person.groupId ?? person.groupName ?? person.leadGroupId;
    if (targetGroup) {
      const match = groupOptions.find((g) => g.id === targetGroup || g.name === targetGroup);
      if (match) {
        void selectGroup(match.id).then(() => router.push("/calendar"));
        return;
      }
    }
    router.push("/calendar");
  };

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
  const messageCount = activeContact?.messages.length ?? 0;
  const messageCountLabel =
    lang === "ru"
      ? `${messageCount} ${pluralRu(messageCount, "сообщение", "сообщения", "сообщений")}`
      : `${messageCount} ${messageCount === 1 ? "message" : "messages"}`;
  const groupedMessages = useMemo(
    () => (activeContact ? groupMessagesByDay(activeContact.messages) : []),
    [activeContact],
  );

  const inlinePeopleMatches = useMemo(() => {
    if (sidebarMode !== "chats" || needle.length < 2 || peopleState.status !== "ready") return [];
    const existingPeerIds = new Set(contacts.map((c) => c.peer?.id ?? c.id));
    return peopleState.items.filter((person) => !existingPeerIds.has(person.id)).slice(0, 5);
  }, [sidebarMode, needle.length, peopleState, contacts]);

  return (
    <div className="flex flex-col gap-4 min-h-[calc(100dvh-195px)] lg:h-[calc(100dvh-195px)]">
      <PageHeader
        title={tr(lang, "Мессенджер", "Messages")}
        eyebrow={
          unreadTotal > 0 ? (
            <Chip>
              {unreadTotal} {tr(lang, "непрочитано", "unread")}
            </Chip>
          ) : undefined
        }
        actions={
          <GlassPill
            onClick={() => {
              setSidebarMode("people");
              setMobileView("list");
              window.setTimeout(() => peopleSearchRef.current?.focus(), 60);
            }}
          >
            <UserSearch className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Найти человека", "Find people")}</span>
          </GlassPill>
        }
      />

      <InteractiveCard
        as="section"
        rim
        dotGrid
        tilt={false}
        accent="blue"
        padded={false}
        className="overview-reveal relative flex flex-1 flex-col h-[calc(100dvh-205px)] min-h-[380px] lg:min-h-0 lg:h-full overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(62%_42%_at_50%_0%,var(--tint-blue),transparent_72%)] opacity-80"
        />

        <div
          className={`relative z-10 flex-1 min-h-0 grid grid-cols-1 ${
            drawerOpen && cardPerson
              ? "md:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[310px_minmax(0,1fr)_320px]"
              : "md:grid-cols-[300px_minmax(0,1fr)]"
          }`}
        >
          {/* Left Sidebar Column (Dialogs + People Directory) */}
          {showList && <div
            className={`${
              !activeContact || mobileView === "list" ? "flex" : "hidden md:flex"
            } flex-col min-w-0 min-h-0 border-b md:border-b-0 md:border-r border-hairline bg-glass/35`}
          >
            <div className="shrink-0 flex flex-col gap-2 px-3 pt-3 pb-2.5 border-b border-hairline">
              <div className="flex items-center justify-between gap-2">
                <SegmentedControl<"chats" | "people">
                  layoutId="messenger-sidebar-mode"
                  compact
                  ariaLabel={tr(lang, "Режим списка", "Directory mode")}
                  value={sidebarMode}
                  onChange={(mode) => setSidebarMode(mode)}
                  options={[
                    {
                      value: "chats",
                      label: tr(lang, "Диалоги", "Chats"),
                      count: unreadTotal > 0 ? unreadTotal : undefined,
                    },
                    {
                      value: "people",
                      label: tr(lang, "Люди", "People"),
                    },
                  ]}
                />
                {activeContact && (
                  <RoundButton
                    ghost
                    className="md:hidden !h-8 !w-8"
                    aria-label={tr(lang, "Вернуться к диалогу", "Back to chat")}
                    onClick={() => setMobileView("thread")}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </RoundButton>
                )}
              </div>

              {sidebarMode === "people" && (
                <div
                  role="group"
                  aria-label={tr(lang, "Фильтр по роли", "Filter by role")}
                  className="flex flex-wrap gap-1.5 pt-0.5"
                >
                  {ROLE_FILTERS.map((item) => {
                    const active = roleFilter === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setRoleFilter(item.value)}
                        className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? "bg-accent-cta text-accent-cta-ink shadow-xs"
                            : "border border-hairline bg-inset/80 text-ink-secondary hover:bg-hover hover:text-ink"
                        }`}
                      >
                        {word(lang, item.label)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Keep <aside> focused purely on search + list rows */}
            <aside className="flex-1 min-h-0 flex flex-col min-w-0">
              <div className="shrink-0 p-3 border-b border-hairline">
                {sidebarMode === "chats" ? (
                  <div className="glass-inset flex items-center gap-2 rounded-full px-3.5 py-1.5">
                    <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                    <label className="sr-only" htmlFor="burmalstu-chat-search">
                      {tr(lang, "Поиск по чатам и людям", "Search chats and people")}
                    </label>
                    <input
                      id="burmalstu-chat-search"
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={tr(lang, "Поиск по чатам и ФИО…", "Search chats & full name…")}
                      className="w-full min-w-0 rounded-md bg-transparent text-[13px] text-ink placeholder:text-placeholder outline-none"
                    />
                  </div>
                ) : (
                  <div className="glass-inset flex items-center gap-2 rounded-full px-3.5 py-1.5">
                    <UserSearch className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                    <label className="sr-only" htmlFor="burmalstu-people-search">
                      {tr(lang, "Поиск пользователей по ФИО", "Search users by full name")}
                    </label>
                    <input
                      ref={peopleSearchRef}
                      id="burmalstu-people-search"
                      type="search"
                      value={peopleQuery}
                      onChange={(e) => setPeopleQuery(e.target.value)}
                      placeholder={tr(lang, "Введите ФИО…", "Enter a full name…")}
                      className="w-full min-w-0 rounded-md bg-transparent text-[13px] text-ink placeholder:text-placeholder outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1">
                {sidebarMode === "chats" ? (
                  <>
                    {filteredContacts.length === 0 && inlinePeopleMatches.length === 0 ? (
                      <div className="p-2">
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
                        const peer = contact.peer;

                        return (
                          <button
                            key={contact.id}
                            type="button"
                            aria-current={selected ? "true" : undefined}
                            onClick={() => {
                              setPickedForUrl({ base: urlContactId, id: contact.id });
                              setSelectedContactId(contact.id);
                              setInspectedPerson(peer ?? null);
                              setMobileView("thread");
                            }}
                            className={`relative flex min-w-0 w-full items-center gap-2.5 rounded-[16px] px-3 py-2.5 text-left transition-colors cursor-pointer ${
                              selected
                                ? "bg-selected shadow-xs"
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
                                className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-accent"
                              />
                            )}
                            <UserAvatar
                              name={word(lang, contact.initials)}
                              avatarUrl={peer?.avatar ?? undefined}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <strong className="truncate text-[13.5px] font-semibold text-ink">
                                  {word(lang, contact.name)}
                                </strong>
                                <span className="shrink-0 text-[11px] text-ink-muted tabular-nums">
                                  {lastTime}
                                </span>
                              </div>
                              {peer && (peer.groupName || peer.department || peer.role === "lead") && (
                                <div className="flex items-center gap-1 mt-0.5">
                                  <span className="truncate text-[11px] font-medium text-accent-text">
                                    {personSummaryLine(peer, lang)}
                                  </span>
                                </div>
                              )}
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

                    {needle.length >= 2 && inlinePeopleMatches.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-hairline grid gap-1">
                        <span className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                          {tr(lang, "Люди по запросу", "People matching query")}
                        </span>
                        {inlinePeopleMatches.map((person) => (
                          <PersonDirectoryRow
                            key={person.id}
                            person={person}
                            lang={lang}
                            selected={inspectedPerson?.id === person.id}
                            onSelect={() => openPersonCard(person)}
                          />
                        ))}
                      </div>
                    )}
                  </>
                ) : peopleState.status === "loading" ? (
                  <div className="flex items-center justify-center gap-2 p-6 text-[13px] text-ink-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                    <span>{tr(lang, "Поиск пользователей…", "Searching people…")}</span>
                  </div>
                ) : peopleState.status === "error" ? (
                  <div className="p-2">
                    <StateBlock
                      variant="error"
                      message={mapApiErrorMessage(peopleState.code, lang)}
                      requestId={peopleState.requestId}
                      retryLabel={tr(lang, "Повторить", "Retry")}
                      onRetry={() => setPeopleReloadToken((n) => n + 1)}
                    />
                  </div>
                ) : peopleState.items.length === 0 ? (
                  <div className="p-2">
                    <StateBlock
                      variant="empty"
                      message={tr(
                        lang,
                        "Пользователи по ФИО не найдены",
                        "No people matched your search",
                      )}
                    />
                  </div>
                ) : (
                  <>
                    {peopleState.partialError && (
                      <p className="px-2.5 py-1 text-[11px] text-ink-muted">
                        {tr(
                          lang,
                          "Показаны доступные источники.",
                          "Showing available directory sources.",
                        )}
                      </p>
                    )}
                    {peopleState.items.map((person) => (
                      <PersonDirectoryRow
                        key={person.id}
                        person={person}
                        lang={lang}
                        selected={inspectedPerson?.id === person.id}
                        onSelect={() => openPersonCard(person)}
                      />
                    ))}
                  </>
                )}
              </div>
            </aside>
          </div>}

          {/* Center Chat Studio Pane */}
          {showThread && (activeContact ? (
            <div
              className={`${
                mobileView === "thread" ? "flex" : "hidden md:flex"
              } flex-col min-w-0 min-h-0`}
            >
              <header className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline px-3.5 sm:px-6 py-3">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                  <RoundButton
                    ghost
                    className="md:hidden shrink-0"
                    aria-label={tr(lang, "К списку диалогов", "Back to conversations")}
                    onClick={() => setMobileView("list")}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </RoundButton>

                  <button
                    type="button"
                    disabled={!activePeer}
                    onClick={handleToggleHeaderCard}
                    className={`flex items-center gap-2.5 min-w-0 text-left rounded-xl px-1.5 py-1 -ml-1.5 transition-colors ${
                      activePeer ? "hover:bg-hover cursor-pointer" : "cursor-default"
                    }`}
                  >
                    <UserAvatar
                      name={word(lang, activeContact.initials)}
                      avatarUrl={activePeer?.avatar ?? undefined}
                    />
                    <div className="min-w-0">
                      <h2 className="truncate text-[15px] font-bold tracking-[-0.015em] text-ink">
                        {word(lang, activeContact.name)}
                      </h2>
                      <p className="truncate text-[12px] text-ink-muted">
                        {activePeer
                          ? personSummaryLine(activePeer, lang)
                          : tr(lang, "Московское время (MSK)", "Moscow time (MSK)")}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {messageCount > 0 && (
                    <Chip neutral className="hidden sm:inline-flex tabular-num">
                      {messageCountLabel}
                    </Chip>
                  )}
                  {activePeer && (
                    <button
                      type="button"
                      aria-label={tr(lang, "Карточка", "Profile")}
                      aria-pressed={drawerOpen && (!inspectedPerson || inspectedPerson.id === activePeer.id)}
                      onClick={handleToggleHeaderCard}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
                        drawerOpen && (!inspectedPerson || inspectedPerson.id === activePeer.id)
                          ? "border-accent/35 bg-selected text-accent-text"
                          : "border-hairline bg-inset/80 text-ink-secondary hover:bg-hover hover:text-ink"
                      }`}
                    >
                      <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">{tr(lang, "Карточка", "Profile")}</span>
                    </button>
                  )}
                </div>
              </header>

              <div
                ref={streamRef}
                role="log"
                aria-live="polite"
                aria-label={tr(lang, "История переписки", "Conversation history")}
                className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 flex flex-col"
              >
                {activeContact.messages.length === 0 ? (
                  <div className="m-auto w-full max-w-[540px] flex flex-col items-center gap-4 text-center py-4">
                    <UserAvatar
                      name={word(lang, activeContact.initials)}
                      avatarUrl={activePeer?.avatar ?? undefined}
                      size="lg"
                    />
                    <div className="grid gap-1.5">
                      <h3 className="text-[20px] font-bold tracking-[-0.02em] text-ink">
                        {word(lang, activeContact.name)}
                      </h3>
                      {activePeer && (
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          {roleBadges(activePeer, lang).map((badge) => (
                            <span
                              key={badge.key}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${badge.className}`}
                            >
                              {badge.kind === "lead" ? (
                                <Crown className="h-3 w-3" aria-hidden="true" />
                              ) : badge.kind === "student" ? (
                                <GraduationCap className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Users className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>{badge.label}</span>
                            </span>
                          ))}
                          {(activePeer.groupName || activePeer.department) && (
                            <Chip neutral>{activePeer.groupName ?? activePeer.department}</Chip>
                          )}
                        </div>
                      )}
                      <p className="text-[13.5px] text-ink-muted pt-1">
                        {tr(
                          lang,
                          "Начните диалог первым — выберите быстрое сообщение или напишите своё.",
                          "Start the conversation with a quick greeting or write your own message.",
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {STARTER_MESSAGES.map((item, idx) => {
                        const text = word(lang, item);
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={sending}
                            onClick={() => {
                              setDraft(text);
                              chatInputRef.current?.focus();
                            }}
                            className="btn-glass-pill !min-h-[32px] !px-3.5 !text-[12.5px] !font-medium"
                          >
                            {text}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto w-full max-w-[820px] flex flex-col gap-3.5">
                    {groupedMessages.map((group) => (
                      <React.Fragment key={group.day}>
                        <div className="self-center glass-inset rounded-full px-3.5 py-1 text-[11px] font-semibold text-ink-muted">
                          {dateLabel(group.day, lang)}
                        </div>

                        {group.items.map((msg, idx) => {
                          const body = word(lang, msg.text);
                          return (
                            <motion.div
                              key={msg.id ?? `${activeContact.id}-${group.day}-${idx}`}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.18 }}
                              className={`max-w-[82%] grid gap-1.5 px-4 py-2.5 text-[14px] leading-[1.45] text-ink ${
                                msg.own
                                  ? "self-end rounded-[20px_6px_20px_20px] border border-glass-border bg-selected font-medium"
                                  : "self-start rounded-[6px_20px_20px_20px] glass-strong"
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
                                        announce(
                                          tr(lang, "Вложение недоступно.", "Attachment unavailable."),
                                        ),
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
                              <span className="justify-self-end text-[11px] font-normal text-ink-muted tabular-nums">
                                {msg.time}
                              </span>
                            </motion.div>
                          );
                        })}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>

              <footer className="shrink-0 border-t border-hairline bg-glass/50 px-3.5 sm:px-6 py-3">
                <div className="mx-auto w-full max-w-[820px] grid gap-2">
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

                  <form
                    onSubmit={handleSend}
                    className="glass-inset flex items-center gap-2 rounded-[22px] p-1.5 pl-2 shadow-glass"
                  >
                    {!activeContact.memberIds && <>
                    <input
                      ref={fileRef}
                      type="file"
                      className="hidden"
                      onChange={handleFileChange}
                      aria-label={tr(lang, "Прикрепить файл", "Attach file")}
                    />
                    <RoundButton
                      ghost
                      onClick={() => fileRef.current?.click()}
                      aria-label={tr(lang, "Прикрепить файл", "Attach file")}
                    >
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                    </RoundButton>
                    </>}
                    <label className="sr-only" htmlFor="burmalstu-chat-input">
                      {tr(lang, "Сообщение", "Message")}
                    </label>
                    <input
                      ref={chatInputRef}
                      id="burmalstu-chat-input"
                      type="text"
                      maxLength={800}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={tr(lang, "Написать сообщение...", "Write a message...")}
                      className="min-w-0 flex-1 bg-transparent py-2 text-[14px] text-ink placeholder:text-placeholder focus:outline-none"
                    />
                    <PrimaryPill
                      type="submit"
                      loading={sending}
                      disabled={sending || (!draft.trim() && (!attachment || Boolean(activeContact.memberIds)))}
                      aria-label={tr(lang, "Отправить", "Send")}
                      className="!min-h-[38px] !px-3 sm:!px-4 shrink-0"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">{tr(lang, "Отправить", "Send")}</span>
                    </PrimaryPill>
                  </form>
                </div>
              </footer>
            </div>
          ) : (
            <div
              className={`${
                mobileView === "thread" ? "flex" : "hidden md:flex"
              } items-center justify-center p-6 text-center`}
            >
              <div className="max-w-[360px] flex flex-col items-center gap-3">
                <div className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-text">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-[14px] text-ink-muted">
                  {tr(
                    lang,
                    "Выберите диалог или найдите человека по ФИО",
                    "Select a conversation or search people by full name",
                  )}
                </p>
              </div>
            </div>
          ))}

          {/* Desktop Right Person Card Drawer (xl+) */}
          {drawerOpen && cardPerson && (
            <div className="hidden xl:block w-[320px] shrink-0 min-h-0 overflow-y-auto border-l border-hairline bg-glass/25 p-3.5">
              <PersonProfileCard
                person={cardPerson}
                lang={lang}
                chatBusy={startingChat}
                isActiveChat={
                  Boolean(activeContact) &&
                  (activeContact?.peer?.id === cardPerson.id || activeContact?.id === cardPerson.id)
                }
                onStartChat={live && cardPerson.id.startsWith("catalog:") ? undefined : (p) => void handleStartDirectChat(p)}
                onOpenSchedule={handleOpenSchedule}
                onClose={() => {
                  setDrawerOpen(false);
                  setInspectedPerson(null);
                }}
              />
            </div>
          )}
        </div>
      </InteractiveCard>

      {/* Mobile / Tablet / Medium Desktop Person Card Modal */}
      <GlassModal
        open={modalPersonOpen && Boolean(cardPerson)}
        title={tr(lang, "Профиль участника", "Member profile")}
        closeLabel={tr(lang, "Закрыть", "Close")}
        onClose={() => setModalPersonOpen(false)}
      >
        {cardPerson && (
          <PersonProfileCard
            person={cardPerson}
            lang={lang}
            chatBusy={startingChat}
            isActiveChat={
              Boolean(activeContact) &&
              (activeContact?.peer?.id === cardPerson.id || activeContact?.id === cardPerson.id)
            }
            onStartChat={live && cardPerson.id.startsWith("catalog:") ? undefined : (p) => void handleStartDirectChat(p)}
            onOpenSchedule={handleOpenSchedule}
          />
        )}
      </GlassModal>
    </div>
  );
}

function PersonDirectoryRow({
  person,
  lang,
  selected,
  onSelect,
}: {
  person: DirectoryPerson;
  lang: "ru" | "en";
  selected: boolean;
  onSelect: () => void;
}) {
  const badges = roleBadges(person, lang);
  const groupOrDept = person.groupName ?? person.leadGroupId ?? person.department;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full min-w-0 items-center gap-2.5 rounded-[16px] px-3 py-2.5 text-left transition-colors cursor-pointer ${
        selected ? "bg-selected shadow-xs" : "hover:bg-hover"
      }`}
    >
      <UserAvatar
        name={personInitials(person.fullName)}
        avatarUrl={person.avatar ?? undefined}
      />
      <div className="min-w-0 flex-1 grid gap-0.5">
        <strong className="truncate text-[13.5px] font-semibold text-ink">
          {person.fullName}
        </strong>
        <div className="flex flex-wrap items-center gap-1">
          {badges.map((badge) => (
            <span
              key={badge.key}
              className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${badge.className}`}
            >
              {badge.label}
            </span>
          ))}
          {groupOrDept && (
            <span className="truncate text-[11px] text-ink-muted">{groupOrDept}</span>
          )}
        </div>
      </div>
    </button>
  );
}
