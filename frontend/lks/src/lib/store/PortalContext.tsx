"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { PortalApiError, clearStoredTokens, readStoredTokens } from "@/lib/api/client";
import {
  askLiveAssistant,
  cancelBookingRequestApi,
  createBookingRequestApi,
  decideBookingRequestApi,
  fetchBookingRequestApi,
  fetchGroupSchedule,
  fetchGroups,
  listBookingRequests,
  selectAcademicGroup,
} from "@/lib/api/portal";
import { fetchProfileDetails, updateProfileDetails, fetchCurrentSsoUser, loginSso, logoutSso } from "@/lib/api/sso";
import { markThreadRead, postMessage, readHistory, readThreads } from "@/lib/api/messages";
import {
  bookmarkNote, markTask, readEvents, readNotes, readTasks, removeWorkspaceRecord,
  writeEvent, writeNote, writeTask, type WorkspaceOptions,
} from "@/lib/api/workspace";
import { listSupportTickets, serviceName } from "@/lib/api/support";
import {
  ALTERNATIVE_LESSONS,
  DEMO_GROUPS,
  INITIAL_LESSONS,
  RETAKE_SLOTS,
  ROOM_CATALOG,
  TODAY,
  createInitialContacts,
  createInitialNotes,
  createInitialTasks,
} from "@/lib/domain/demo-data";
import { isRoomAvailable } from "@/lib/domain/calendar";
import { computeStudyPlan, type PlanSlot } from "@/lib/domain/planner";
import { mapApiErrorMessage, tr } from "@/lib/i18n/dictionaries";
import { addDays, weekStart } from "@/lib/i18n/format";
import {
  OfflineStorageSchema,
  type AssistantHistoryEntry,
  type Attachment,
  type BookingRecord,
  type CalendarEvent,
  type ContactThread,
  type DemoRole,
  type GroupOption,
  type GroupPost,
  type GroupsState,
  type Language,
  type Lesson,
  type MeetingRecord,
  type PlannerPrefs,
  type PortalNote,
  type PortalTask,
  type ProfileInfo,
  type RetakeRecord,
  type ScheduleState,
  type SsoUser,
  type Theme,
  type TicketRecord,
} from "@/lib/schemas/portal";

const STORAGE_KEY = "burmalstu.offline.v1";

function demoGroupOptions(): GroupOption[] {
  return DEMO_GROUPS.map((g) => ({ id: g, name: g }));
}

function clearClientSessionStorage(lang: Language, theme: Theme): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ lang, theme }));
  } catch {
    // ignore storage errors
  }
}

function scheduleRangeFor(targetDay: string, targetView: CalendarViewMode) {
  if (targetView === "day") {
    const nextDay = addDays(targetDay, 1);
    return {
      rangeKey: `${targetDay}..${nextDay}`,
      fromIso: `${targetDay}T00:00:00+03:00`,
      toIso: `${nextDay}T00:00:00+03:00`,
    };
  }
  const ws = weekStart(targetDay);
  const we = addDays(ws, 7);
  return {
    rangeKey: `${ws}..${we}`,
    fromIso: `${ws}T00:00:00+03:00`,
    toIso: `${we}T00:00:00+03:00`,
  };
}

export type CalendarViewMode = "day" | "week" | "month" | "year";
export type OverviewCalMode = "week" | "month";

export type ModalName =
  | ""
  | "account-menu"
  | "group"
  | "more"
  | "search"
  | "new-task"
  | "new-group-task"
  | "edit-task"
  | "delete-task"
  | "new-note"
  | "edit-note"
  | "delete-note"
  | "preview-plan"
  | "plan-task"
  | "conference"
  | "university-widget"
  | "reset-demo"
  | "personal-event"
  | "group-event"
  | "event-details"
  | "retakes"
  | "curriculum"
  | "booking-request"
  | "manage-meeting"
  | "profile-edit"
  | "integrations"
  | "faculty-profile";

export interface PortalStateValue {
  hydrated: boolean;
  authChecking: boolean;
  authMode: "demo" | "live";
  ssoUser: SsoUser | null;
  lang: Language;
  theme: Theme;
  day: string;
  mini: string;
  view: CalendarViewMode;
  overviewView: OverviewCalMode;
  group: string;
  selectedGroupName: string;
  groupOptions: GroupOption[];
  groupsState: GroupsState;
  availableGroups: string[];
  role: DemoRole;
  effectiveRole: DemoRole;
  profileInfo: ProfileInfo;
  displayName: string;
  lessons: Lesson[];
  scheduleState: ScheduleState;
  scheduleLoading: boolean;
  scheduleError: { code: string; message: string; requestId?: string } | null;
  tasks: PortalTask[];
  visibleTasks: PortalTask[];
  pendingTasks: PortalTask[];
  notes: PortalNote[];
  selectedNoteId: string;
  contacts: ContactThread[];
  selectedContactId: string;
  placed: PlanSlot[];
  plan: ReturnType<typeof computeStudyPlan>;
  plannerPrefs: PlannerPrefs;
  events: CalendarEvent[];
  personalCalendarRevision: number;
  refreshPersonalCalendar: () => void;
  bookings: BookingRecord[];
  retakes: RetakeRecord[];
  groupPosts: GroupPost[];
  meetings: MeetingRecord[];
  tickets: TicketRecord[];
  aiHistory: AssistantHistoryEntry[];
  campusQuestion: string;
  bookingFilter: { day: string; start: string; end: string; capacity: number; equipment: string } | null;
  teamFilter: { skill: string; interest: string; field: string };
  dialog: ModalName;
  modalId: string;
  toastText: string;
  liveAnnounce: string;
  // Actions
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  selectDay: (day: string) => void;
  setMini: (day: string) => void;
  setView: (view: CalendarViewMode) => void;
  setOverviewView: (view: OverviewCalMode) => void;
  movePeriod: (offset: number) => void;
  selectGroup: (groupId: string) => Promise<void>;
  retrySchedule: () => void;
  setRole: (role: DemoRole) => void;
  openDialog: (name: ModalName, modalId?: string) => void;
  closeDialog: () => void;
  announce: (text: string) => void;
  // Tasks & Plan
  toggleTask: (taskId: string, done: boolean) => void;
  saveTask: (
    payload: Omit<PortalTask, "id" | "done"> & { id?: string; ownerGroup?: string },
  ) => void;
  deleteTask: (taskId: string) => void;
  applyPlan: () => void;
  removePlan: () => void;
  savePlannerPrefs: (prefs: PlannerPrefs) => void;
  // Events
  addEvent: (event: Omit<CalendarEvent, "id">) => void;
  deleteEvent: (eventId: string) => void;
  // Notes
  setSelectedNoteId: (noteId: string) => void;
  saveNote: (payload: { id?: string; title: string; subtitle: string; text: string }) => Promise<string | null>;
  deleteNote: (noteId: string) => void;
  toggleNoteBookmark: (noteId: string) => void;
  // Messages
  setSelectedContactId: (contactId: string) => void;
  sendMessage: (contactId: string, text: string, attachment?: Attachment) => Promise<boolean>;
  // AI
  askPrompt: (promptIndex: number, promptPair: [string, string]) => void;
  askCustomQuestion: (question: string) => Promise<void>;
  setCampusQuestion: (question: string) => void;
  // University & Workflows
  setBookingFilter: (
    filter: { day: string; start: string; end: string; capacity: number; equipment: string } | null,
  ) => void;
  submitBookingRequest: (roomId: string, title: string) => Promise<{ ok: boolean; error?: string }>;
  decideBooking: (requestId: string, decision: "approve" | "reject") => Promise<void>;
  cancelBooking: (requestId: string) => Promise<void>;
  refreshBooking: (requestId: string) => Promise<void>;
  requestRetake: (slotId: string) => void;
  decideRetake: (requestId: string, decision: "approve" | "reject") => void;
  addGroupPost: (title: string) => void;
  saveMeeting: (lessonId: string, url: string) => void;
  toggleMeetingStarted: (lessonId: string, started: boolean) => void;
  refreshSupportSummary: () => void;
  setTeamFilter: (filter: { skill: string; interest: string; field: string }) => void;
  // Profile / Exchange / Auth
  saveProfileInfo: (info: ProfileInfo) => void;
  importTasksBatch: (incoming: PortalTask[]) => number;
  importEventsBatch: (incoming: CalendarEvent[]) => number;
  resetDemo: () => void;
  signInLive: (email: string, password: string) => Promise<void>;
  enterDemoMode: () => void;
  signOut: () => Promise<void>;
}

const PortalContext = createContext<PortalStateValue | null>(null);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [authChecking, setAuthChecking] = useState(false);
  const [authMode, setAuthMode] = useState<"demo" | "live">("demo");
  const [ssoUser, setSsoUser] = useState<SsoUser | null>(null);

  const [lang, setLangState] = useState<Language>("ru");
  const [theme, setThemeState] = useState<Theme>("light");
  const [day, setDay] = useState<string>(TODAY);
  const [mini, setMini] = useState<string>(TODAY);
  const [view, setView] = useState<CalendarViewMode>("week");
  const [overviewView, setOverviewView] = useState<OverviewCalMode>("month");
  const [group, setGroup] = useState<string>(DEMO_GROUPS[0]);
  const [groupOptions, setGroupOptions] = useState<GroupOption[]>(() => demoGroupOptions());
  const [groupsState, setGroupsState] = useState<GroupsState>({ status: "idle" });
  const [groupsRetryToken, setGroupsRetryToken] = useState(0);
  const [scheduleRetryToken, setScheduleRetryToken] = useState(0);

  const [role, setRoleState] = useState<DemoRole>("student");
  const [profileInfo, setProfileInfo] = useState<ProfileInfo>({
    name: "",
    email: "",
    avatar: "",
    notices: true,
  });

  const [scheduleState, setScheduleState] = useState<ScheduleState>({ status: "idle" });

  const [tasks, setTasks] = useState<PortalTask[]>(() => createInitialTasks());
  const [notes, setNotes] = useState<PortalNote[]>(() => createInitialNotes());
  const [selectedNoteId, setSelectedNoteId] = useState<string>("calculus");
  const [contacts, setContacts] = useState<ContactThread[]>(() => createInitialContacts());
  const [selectedContactId, setSelectedContactId] = useState<string>("office");
  const [placedRaw, setPlacedRaw] = useState<
    Array<{ taskId: string; day: string; start: number; end: number }>
  >([]);
  const [plannerPrefs, setPlannerPrefs] = useState<PlannerPrefs>({
    start: "17:20",
    end: "20:00",
    weekends: true,
  });
  const [personalCalendarRevision, setPersonalCalendarRevision] = useState(0);
  const refreshPersonalCalendar = useCallback(() => setPersonalCalendarRevision(version => version + 1), []);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [retakes, setRetakes] = useState<RetakeRecord[]>([]);
  const [groupPosts, setGroupPosts] = useState<GroupPost[]>([]);
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([
    {
      id: "demo-ticket-1",
      service: "Учебный офис",
      location: "Главный корпус",
      description: "Доступ к учебным материалам",
      status: "pending",
      createdAt: "2026-12-09T09:30:00+03:00",
    },
  ]);

  const [aiHistory, setAiHistory] = useState<AssistantHistoryEntry[]>([
    {
      id: "seed-ai-1",
      question: ["Где следующая пара?", "Where is my next class?"],
      promptIndex: 1,
    },
  ]);
  const [campusQuestion, setCampusQuestion] = useState("");
  const [bookingFilter, setBookingFilter] = useState<{
    day: string;
    start: string;
    end: string;
    capacity: number;
    equipment: string;
  } | null>(null);
  const [teamFilter, setTeamFilter] = useState({ skill: "", interest: "", field: "" });

  const [dialog, setDialog] = useState<ModalName>("");
  const [modalId, setModalId] = useState<string>("");
  const [toastText, setToastText] = useState<string>("");
  const [liveAnnounce, setLiveAnnounce] = useState<string>("");

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionEpochRef = useRef(0);
  const sessionAbortRef = useRef<AbortController | null>(null);
  const scheduleAbortRef = useRef<AbortController | null>(null);
  const scheduleSeqRef = useRef(0);
  const assistantAbortRef = useRef<AbortController | null>(null);
  const signingOutRef = useRef(false);
  const langRef = useRef<Language>(lang);
  const themeRef = useRef<Theme>(theme);

  langRef.current = lang;
  themeRef.current = theme;

  const beginNewSessionScope = useCallback(() => {
    sessionEpochRef.current += 1;
    scheduleSeqRef.current += 1;
    sessionAbortRef.current?.abort();
    sessionAbortRef.current = new AbortController();
    scheduleAbortRef.current?.abort();
    scheduleAbortRef.current = null;
    assistantAbortRef.current?.abort();
    assistantAbortRef.current = null;
    return sessionEpochRef.current;
  }, []);

  const announce = useCallback((text: string) => {
    setLiveAnnounce(text);
    setToastText(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastText("");
    }, 3300);
  }, []);

  // Sync <html> lang and data-theme
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = theme;
  }, [lang, theme]);

  // Hydrate from localStorage on mount & check active live SSO session
  useEffect(() => {
    let active = true;
    let initialLang: Language = "ru";
    let initialTheme: Theme = "light";
    let parsedStorage: z.output<typeof OfflineStorageSchema> | null = null;

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsedJson: unknown = JSON.parse(raw);
        const parsed = OfflineStorageSchema.safeParse(parsedJson);
        if (parsed.success) {
          parsedStorage = parsed.data;
          if (parsed.data.lang) initialLang = parsed.data.lang;
          if (parsed.data.theme) initialTheme = parsed.data.theme;
        }
      } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
        initialTheme = "dark";
      }
    } catch {
      // keep memory defaults if storage unavailable
    }

    if (location.pathname === "/auth") {
      const language = new URLSearchParams(location.search).get("lang");
      if (language === "en" || language === "ru") initialLang = language;
    }

    setLangState(initialLang);
    setThemeState(initialTheme);
    langRef.current = initialLang;
    themeRef.current = initialTheme;

    const applyDemoStorage = () => {
      if (!parsedStorage) return;
      const s = parsedStorage;
      if (s.group) setGroup(s.group);
      if (s.tasks) setTasks(s.tasks);
      if (s.notes) {
        setNotes(s.notes);
        if (s.note && s.notes.some((n) => n.id === s.note)) {
          setSelectedNoteId(s.note);
        } else if (s.notes[0]) {
          setSelectedNoteId(s.notes[0].id);
        }
      }
      if (s.conversations) {
        setContacts((prev) =>
          prev.map((c) => {
            const match = s.conversations?.find((item) => item.id === c.id);
            return match ? { ...c, unread: match.unread, messages: match.messages } : c;
          }),
        );
      }
      if (s.contact) setSelectedContactId(s.contact);
      if (s.AI) setAiHistory(s.AI.slice(-20));
      if (s.placed) setPlacedRaw(s.placed);
      if (s.role) setRoleState(s.role);
      if (s.profileInfo) setProfileInfo(s.profileInfo);
      if (s.plannerPrefs) setPlannerPrefs(s.plannerPrefs);
      if (s.events) setEvents(s.events);
      if (s.bookings) setBookings(s.bookings);
      if (s.retakes) setRetakes(s.retakes);
      if (s.groupPosts) setGroupPosts(s.groupPosts);
      if (s.meetings) setMeetings(s.meetings);
      if (s.tickets) setTickets(s.tickets);
    };

    const tokens = readStoredTokens();
    if (tokens.refresh || tokens.access || location.protocol === "https:") {
      const epoch = beginNewSessionScope();
      const ctrl = sessionAbortRef.current;
      setAuthChecking(true);
      setGroup("");
      setGroupOptions([]);
      setGroupsState({ status: "idle" });
      setScheduleState({ status: "idle" });
      setAiHistory([]);
      setPlacedRaw([]);

      fetchCurrentSsoUser(initialLang, ctrl?.signal)
        .then((user) => {
          if (!active || epoch !== sessionEpochRef.current || ctrl?.signal.aborted) return;
          setSsoUser(user);
          setAuthMode("live");
          setGroupsState({ status: "loading" });
          setAuthChecking(false);
        })
        .catch((err) => {
          if (!active || epoch !== sessionEpochRef.current || ctrl?.signal.aborted) return;
          if (err instanceof PortalApiError && err.status === 401) {
            clearStoredTokens();
          }
          setAuthMode("demo");
          setGroup(DEMO_GROUPS[0]);
          setGroupOptions(demoGroupOptions());
          setAiHistory([
            {
              id: "seed-ai-1",
              question: ["Где следующая пара?", "Where is my next class?"],
              promptIndex: 1,
            },
          ]);
          applyDemoStorage();
          setAuthChecking(false);
        });
    } else {
      applyDemoStorage();
    }

    setHydrated(true);
    return () => {
      active = false;
      sessionAbortRef.current?.abort();
      scheduleAbortRef.current?.abort();
      assistantAbortRef.current?.abort();
    };
  }, [beginNewSessionScope]);

  // Persist offline state on changes after hydration (only lang/theme in live mode)
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      if (authChecking || authMode === "live") {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ lang, theme }));
        return;
      }
      const payload = {
        lang,
        theme,
        group,
        note: selectedNoteId,
        contact: selectedContactId,
        AI: aiHistory.slice(-20),
        placed: placedRaw,
        tasks,
        notes,
        conversations: contacts.map(({ id, unread, messages }) => ({ id, unread, messages })),
        role,
        profileInfo,
        plannerPrefs,
        events,
        bookings,
        retakes,
        groupPosts,
        meetings,
        tickets,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // storage quota or private mode
    }
  }, [
    hydrated,
    authChecking,
    authMode,
    lang,
    theme,
    group,
    selectedNoteId,
    selectedContactId,
    aiHistory,
    placedRaw,
    tasks,
    notes,
    contacts,
    role,
    profileInfo,
    plannerPrefs,
    events,
    bookings,
    retakes,
    groupPosts,
    meetings,
    tickets,
  ]);

  const loadLiveSchedule = useCallback(
    async (
      targetGroup: string,
      targetDay: string,
      targetView: CalendarViewMode,
      currentLang: Language,
    ) => {
      if (!targetGroup) {
        scheduleAbortRef.current?.abort();
        scheduleSeqRef.current += 1;
        setScheduleState({ status: "empty", groupId: "", rangeKey: "" });
        return;
      }
      const epoch = sessionEpochRef.current;
      const seq = (scheduleSeqRef.current += 1);
      scheduleAbortRef.current?.abort();
      const ctrl = new AbortController();
      scheduleAbortRef.current = ctrl;

      const { rangeKey, fromIso, toIso } = scheduleRangeFor(targetDay, targetView);
      setScheduleState({ status: "loading", groupId: targetGroup, rangeKey });
      try {
        const fetched = await fetchGroupSchedule(
          targetGroup,
          fromIso,
          toIso,
          currentLang,
          ctrl.signal,
        );
        if (
          epoch !== sessionEpochRef.current ||
          seq !== scheduleSeqRef.current ||
          ctrl.signal.aborted
        ) {
          return;
        }
        if (fetched.length === 0) {
          setScheduleState({ status: "empty", groupId: targetGroup, rangeKey });
        } else {
          setScheduleState({
            status: "ready",
            groupId: targetGroup,
            rangeKey,
            items: fetched,
          });
        }
      } catch (err) {
        if (
          epoch !== sessionEpochRef.current ||
          seq !== scheduleSeqRef.current ||
          ctrl.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        if (err instanceof PortalApiError) {
          setScheduleState({
            status: "error",
            groupId: targetGroup,
            rangeKey,
            code: err.code,
            fallbackMessage: err.message,
            requestId: err.requestId,
          });
        } else {
          setScheduleState({
            status: "error",
            groupId: targetGroup,
            rangeKey,
            code: "unavailable",
          });
        }
      }
    },
    [],
  );

  const ssoUserId = ssoUser?.id ?? null;

  const workspaceSequence = useRef({ tasks: 0, notes: 0, events: 0, threads: 0, messages: 0 });
  const workspaceWrites = useRef({ tasks: 0, notes: 0, events: 0, threads: 0, messages: 0 });
  type WorkspaceSection = keyof typeof workspaceSequence.current;

  const runWorkspace = useCallback(async <T,>(
    section: WorkspaceSection, load: (options: WorkspaceOptions) => Promise<T>,
    commit: (value: T) => void, write = true,
  ): Promise<boolean> => {
    const epoch = sessionEpochRef.current;
    const signal = sessionAbortRef.current?.signal;
    if (!write && workspaceWrites.current[section]) return false;
    const sequence = ++workspaceSequence.current[section];
    if (write) ++workspaceWrites.current[section];
    try {
      const value = await load({ lang, signal });
      if (epoch !== sessionEpochRef.current || signal?.aborted || (!write && sequence !== workspaceSequence.current[section])) return false;
      commit(value);
      return true;
    } catch (error) {
      if (epoch === sessionEpochRef.current && !signal?.aborted) {
        announce(mapApiErrorMessage(error instanceof PortalApiError ? error.code : "unavailable", lang));
      }
      return false;
    } finally {
      if (write) --workspaceWrites.current[section];
    }
  }, [announce, lang]);

  useEffect(() => {
    if (authMode !== "live" || !ssoUserId) return;
    let active = true;
    const refresh = () => {
      void runWorkspace("tasks", readTasks, (data) => { if (active) setTasks(data); }, false);
      void runWorkspace("notes", readNotes, (data) => {
        if (!active) return;
        setNotes(data);
        setSelectedNoteId((id) => data.some((note) => note.id === id) ? id : data[0]?.id ?? "");
      }, false);
      void runWorkspace("events", (options) => readEvents(group, options),
        (data) => { if (active) setEvents(data); }, false);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [authMode, group, runWorkspace, ssoUserId]);


  const liveThreadSelected = contacts.some((item) => item.id === selectedContactId);
  const messageAttempt = useRef<{ epoch: number; draft: string; id: string } | null>(null);
  useEffect(() => {
    if (authMode !== "live" || !ssoUserId) return;
    let active = true;
    const refresh = () => {
      void runWorkspace("threads", readThreads, (threads) => {
        if (!active) return;
        setContacts((previous) => threads.map((item) => ({
          ...item, messages: previous.find((row) => row.id === item.id)?.messages ?? [],
        })));
        setSelectedContactId((id) => threads.some((item) => item.id === id) ? id : threads[0]?.id ?? "");
      }, false);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [authMode, ssoUserId, runWorkspace]);

  useEffect(() => {
    if (authMode !== "live" || !ssoUserId || !selectedContactId || !liveThreadSelected) return;
    let active = true;
    const refresh = () => {
      void runWorkspace("messages", (options) => readHistory(selectedContactId, options), (messages) => {
        if (active) setContacts((threads) => threads.map((item) => item.id === selectedContactId ? { ...item, messages } : item));
      }, false);
    };
    refresh();
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 12000);
    window.addEventListener("focus", refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [authMode, ssoUserId, selectedContactId, runWorkspace, liveThreadSelected]);

  useEffect(() => {
    if (authMode !== "live" || !ssoUserId) return;
    const controller = new AbortController();
    const epoch = sessionEpochRef.current;
    const refresh = () => {
      void fetchProfileDetails(lang, controller.signal).then((details) => {
        if (controller.signal.aborted || epoch !== sessionEpochRef.current) return;
        setProfileInfo((prev) => ({ ...prev, email: details.contactEmail ?? "", avatar: details.avatar ?? "" }));
      }).catch(() => undefined);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.removeEventListener("focus", refresh); };
  }, [authMode, ssoUserId, lang]);


  // Fetch accessible groups for authenticated user
  useEffect(() => {
    if (authMode !== "live" || !ssoUserId) return;
    const epoch = sessionEpochRef.current;
    const ctrl = new AbortController();
    setGroupsState({ status: "loading" });

    fetchGroups(langRef.current, undefined, ctrl.signal)
      .then((res) => {
        if (epoch !== sessionEpochRef.current || ctrl.signal.aborted) return;
        setGroupOptions(res.items);
        setGroupsState({ status: "ready", items: res.items });
        setGroup((prev) => {
          if (res.items.length === 0) return "";
          return res.items.some((g) => g.id === prev) ? prev : res.items[0].id;
        });
        if (res.items.length === 0) {
          setScheduleState({ status: "empty", groupId: "", rangeKey: "" });
        }
      })
      .catch((err) => {
        if (
          epoch !== sessionEpochRef.current ||
          ctrl.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setGroupOptions([]);
        setGroup("");
        if (err instanceof PortalApiError) {
          setGroupsState({
            status: "error",
            code: err.code,
            fallbackMessage: err.message,
            requestId: err.requestId,
          });
        } else {
          setGroupsState({ status: "error", code: "unavailable" });
        }
      });

    return () => {
      ctrl.abort();
    };
  }, [authMode, ssoUserId, groupsRetryToken]);

  // Fetch live schedule whenever group, date, or view changes
  useEffect(() => {
    if (authMode !== "live" || !ssoUserId) return;
    if (groupsState.status !== "ready") return;
    if (!group) {
      setScheduleState({ status: "empty", groupId: "", rangeKey: "" });
      return;
    }
    void loadLiveSchedule(group, day, view, langRef.current);
    return () => {
      scheduleAbortRef.current?.abort();
    };
  }, [authMode, ssoUserId, groupsState.status, group, day, view, scheduleRetryToken, loadLiveSchedule]);

  // Sync bookings in live mode.
  useEffect(() => {
    if (authMode !== "live" || !ssoUserId) return;
    const epoch = sessionEpochRef.current;
    const ctrl = new AbortController();

    listBookingRequests(langRef.current, ctrl.signal)
      .then((res) => {
        if (epoch !== sessionEpochRef.current || ctrl.signal.aborted) return;
        setBookings(
          res.items.map((b) => ({
            id: b.id,
            title: b.title,
            room: b.roomId,
            day: b.startsAt.slice(0, 10),
            start: b.startsAt.slice(11, 16),
            end: b.endsAt.slice(11, 16),
            status: b.status,
            kind: b.kind,
            revision: b.revision,
            decisionReason: b.decisionReason ?? null,
          })),
        );
      })
      .catch(() => {});

    return () => {
      ctrl.abort();
    };
  }, [authMode, ssoUserId]);

  const [supportSummaryVersion, setSupportSummaryVersion] = useState(0);
  const refreshSupportSummary = useCallback(() => setSupportSummaryVersion((value) => value + 1), []);

  useEffect(() => {
    if (authMode !== "live" || !ssoUserId) return;
    const epoch = sessionEpochRef.current;
    const ctrl = new AbortController();
    listSupportTickets(lang, null, ctrl.signal)
      .then(({ items }) => {
        if (epoch !== sessionEpochRef.current || ctrl.signal.aborted) return;
        setTickets(items.flatMap((item) => item.status === "kept" ? [{
          id: item.id,
          service: serviceName(item.service, lang),
          location: item.location ?? "",
          description: item.description ?? "",
          createdAt: item.createdAt,
          status: "pending" as const,
        }] : []));
      })
      .catch(() => {
        if (epoch === sessionEpochRef.current && !ctrl.signal.aborted) setTickets([]);
      });
    return () => ctrl.abort();
  }, [authMode, ssoUserId, lang, supportSummaryVersion]);

  const scheduleLoading =
    authChecking ||
    (authMode === "live" &&
      (groupsState.status === "loading" || scheduleState.status === "loading"));

  const scheduleError = useMemo(() => {
    if (authMode !== "live") return null;
    if (groupsState.status === "error") {
      return {
        code: groupsState.code,
        message: mapApiErrorMessage(groupsState.code, lang, groupsState.fallbackMessage),
        requestId: groupsState.requestId,
      };
    }
    if (scheduleState.status === "error") {
      return {
        code: scheduleState.code,
        message: mapApiErrorMessage(scheduleState.code, lang, scheduleState.fallbackMessage),
        requestId: scheduleState.requestId,
      };
    }
    return null;
  }, [authMode, groupsState, scheduleState, lang]);

  const selectedGroupName = useMemo(() => {
    if (!group) return "";
    return groupOptions.find((g) => g.id === group)?.name ?? group;
  }, [group, groupOptions]);

  const availableGroups = useMemo(
    () => groupOptions.map((g) => g.id),
    [groupOptions],
  );

  const lessons = useMemo(() => {
    if (authChecking || authMode === "live") {
      return scheduleState.status === "ready" ? scheduleState.items : [];
    }
    return group === DEMO_GROUPS[0] ? INITIAL_LESSONS : ALTERNATIVE_LESSONS;
  }, [authChecking, authMode, scheduleState, group]);

  const visibleTasks = useMemo(
    () => tasks.filter((task) => !task.ownerGroup || task.ownerGroup === group),
    [tasks, group],
  );

  const pendingTasks = useMemo(
    () => visibleTasks.filter((task) => !task.done),
    [visibleTasks],
  );

  const placed = useMemo<PlanSlot[]>(
    () =>
      placedRaw.flatMap((slot) => {
        const task = tasks.find((t) => t.id === slot.taskId);
        return task ? [{ task, day: slot.day, start: slot.start, end: slot.end }] : [];
      }),
    [placedRaw, tasks],
  );

  const plan = useMemo(
    () =>
      computeStudyPlan({
        pendingTasks,
        lessons,
        events,
        retakes,
        group,
        prefs: plannerPrefs,
      }),
    [pendingTasks, lessons, events, retakes, group, plannerPrefs],
  );

  const effectiveRole: DemoRole =
    authMode === "live" && ssoUser ? ssoUser.role : role;

  const displayName = useMemo(() => {
    if (authMode === "live" && ssoUser) return ssoUser.displayName;
    if (profileInfo.name.trim()) return profileInfo.name.trim();
    return tr(lang, "Артём", "Artyom");
  }, [authMode, ssoUser, profileInfo.name, lang]);

  const setLang = useCallback((next: Language) => setLangState(next), []);
  const toggleLang = useCallback(
    () => setLangState((prev) => (prev === "ru" ? "en" : "ru")),
    [],
  );

  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggleTheme = useCallback(
    () => setThemeState((prev) => (prev === "dark" ? "light" : "dark")),
    [],
  );

  const selectDay = useCallback((nextDay: string) => {
    setDay(nextDay);
    setMini(nextDay);
  }, []);

  const movePeriod = useCallback(
    (offset: number) => {
      const target =
        view === "year"
          ? `${Number(day.slice(0, 4)) + offset}${day.slice(4)}`
          : view === "month"
            ? (() => {
                const d = new Date(`${day}T12:00:00Z`);
                d.setUTCDate(1);
                d.setUTCMonth(d.getUTCMonth() + offset);
                return d.toISOString().slice(0, 10);
              })()
            : addDays(day, (view === "week" ? 7 : 1) * offset);
      selectDay(target);
    },
    [day, view, selectDay],
  );

  const selectGroup = useCallback(
    async (nextGroup: string) => {
      if (!nextGroup || nextGroup === group) return;
      const epoch = sessionEpochRef.current;
      assistantAbortRef.current?.abort();
      setGroup(nextGroup);
      setPlacedRaw([]);
      setAiHistory([]);
      const label = groupOptions.find((g) => g.id === nextGroup)?.name ?? nextGroup;
      if (authMode === "live" && ssoUser) {
        try {
          await selectAcademicGroup(nextGroup, langRef.current, sessionAbortRef.current?.signal);
        } catch {
          // ignore if academic group preference endpoint is unavailable
        }
        if (epoch !== sessionEpochRef.current) return;
      }
      announce(tr(langRef.current, `Выбрана группа ${label}`, `Group ${label} selected`));
    },
    [group, groupOptions, authMode, ssoUser, announce],
  );

  const retrySchedule = useCallback(() => {
    if (authMode !== "live") return;
    if (groupsState.status === "error") {
      setGroupsRetryToken((n) => n + 1);
      return;
    }
    if (group) {
      setScheduleRetryToken((n) => n + 1);
    }
  }, [authMode, groupsState.status, group]);

  const setRole = useCallback(
    (nextRole: DemoRole) => {
      setRoleState(nextRole);
      announce(tr(lang, "Демороль изменена", "Demo role changed"));
    },
    [lang, announce],
  );

  const openDialog = useCallback((name: ModalName, id = "") => {
    setDialog(name);
    setModalId(id);
  }, []);

  const closeDialog = useCallback(() => {
    setDialog("");
    setModalId("");
  }, []);

  const toggleTask = useCallback(
    (taskId: string, done: boolean) => {
      if (authMode === "live") {
        const current = tasks.find((item) => item.id === taskId);
        if (!current) return;
        void runWorkspace("tasks", (options) => markTask(taskId, done, current.revision, options), (task) => {
          setTasks((items) => items.map((item) => item.id === task.id ? task : item));
          if (done) setPlacedRaw((items) => items.filter((item) => item.taskId !== task.id));
        });
        return;
      }
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, done } : t)));
      announce(tr(lang, "Нагрузка пересчитана", "Workload updated"));
    },
    [authMode, tasks, runWorkspace, lang, announce],
  );

  const saveTask = useCallback(
    (payload: Omit<PortalTask, "id" | "done"> & { id?: string; ownerGroup?: string }) => {
      if (authMode === "live") {
        const current = tasks.find((item) => item.id === payload.id);
        const ownerGroup = payload.ownerGroup ? ssoUser?.leadGroupId ?? payload.ownerGroup : undefined;
        void runWorkspace("tasks", (options) => writeTask({ ...payload, ownerGroup, revision: current?.revision }, options), (task) => {
          setTasks((items) => current ? items.map((item) => item.id === task.id ? task : item) : [...items, task]);
          setPlacedRaw((items) => items.filter((item) => item.taskId !== task.id));
          announce(tr(lang, "Задача сохранена", "Task saved"));
        });
        return;
      }
      if (payload.id) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === payload.id
              ? {
                  ...t,
                  title: payload.title,
                  description: payload.description,
                  date: payload.date,
                  minutes: payload.minutes,
                  subject: payload.subject,
                  priority: payload.priority,
                  group: payload.group,
                }
              : t,
          ),
        );
        setPlacedRaw((prev) => prev.filter((slot) => slot.taskId !== payload.id));
        announce(tr(lang, "Задача сохранена", "Task saved"));
      } else {
        const id = `demo-${Date.now()}-${tasks.length}`;
        setTasks((prev) => [
          ...prev,
          {
            id,
            title: payload.title,
            description: payload.description,
            date: payload.date,
            minutes: payload.minutes,
            subject: payload.subject,
            priority: payload.priority,
            group: payload.group,
            done: false,
            ownerGroup: payload.ownerGroup,
          },
        ]);
        announce(tr(lang, "Задача добавлена", "Task added"));
      }
    },
    [authMode, ssoUser, tasks, runWorkspace, lang, announce],
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      if (authMode === "live") {
        void runWorkspace("tasks", (options) => removeWorkspaceRecord("tasks", taskId, options), () => {
          setTasks((items) => items.filter((task) => task.id !== taskId));
          setPlacedRaw((items) => items.filter((slot) => slot.taskId !== taskId));
          announce(tr(lang, "Задача удалена", "Task deleted"));
        });
        return;
      }
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setPlacedRaw((prev) => prev.filter((slot) => slot.taskId !== taskId));
      announce(tr(lang, "Задача удалена", "Task deleted"));
    },
    [authMode, runWorkspace, lang, announce],
  );

  const applyPlan = useCallback(() => {
    if (!plan.slots.length) return;
    setPlacedRaw(
      plan.slots.map((s) => ({ taskId: s.task.id, day: s.day, start: s.start, end: s.end })),
    );
    selectDay(plan.slots[0].day);
    setView("week");
    setDialog("");
    announce(tr(lang, "План добавлен в демо-календарь", "Plan added to the demo calendar"));
  }, [plan.slots, selectDay, lang, announce]);

  const removePlan = useCallback(() => {
    setPlacedRaw([]);
    announce(tr(lang, "Учебные окна убраны из календаря", "Study blocks removed from the calendar"));
  }, [lang, announce]);

  const savePlannerPrefs = useCallback(
    (next: PlannerPrefs) => {
      setPlannerPrefs(next);
      announce(tr(lang, "Предложен новый план", "New plan proposed"));
    },
    [lang, announce],
  );

  const addEvent = useCallback(
    (ev: Omit<CalendarEvent, "id">) => {
      if (authMode === "live") {
        const input = ev.kind === "groupEvent" ? { ...ev, group: ssoUser?.leadGroupId ?? ev.group } : ev;
        void runWorkspace("events", (options) => writeEvent(input, options), (event) => {
          setEvents((items) => [...items, event]);
          announce(tr(lang, "Событие добавлено в календарь", "Event added to Calendar"));
        });
        return;
      }
      const id = `evt-${Date.now()}`;
      setEvents((prev) => [...prev, { ...ev, id }]);
      announce(tr(lang, "Событие добавлено в календарь", "Event added to Calendar"));
    },
    [authMode, ssoUser, runWorkspace, lang, announce],
  );

  const deleteEvent = useCallback(
    (eventId: string) => {
      if (authMode === "live") {
        void runWorkspace("events", (options) => removeWorkspaceRecord("events", eventId, options), () => {
          setEvents((items) => items.filter((event) => event.id !== eventId));
          announce(tr(lang, "Событие удалено", "Event deleted"));
        });
        return;
      }
      setEvents((prev) => prev.filter((e) => e.id !== eventId));
      announce(tr(lang, "Событие удалено", "Event deleted"));
    },
    [authMode, runWorkspace, lang, announce],
  );

  const saveNote = useCallback(
    async (payload: { id?: string; title: string; subtitle: string; text: string }) => {
      if (authMode === "live") {
        let savedId: string | null = null;
        await runWorkspace("notes", (options) => writeNote(payload, options), (note) => {
          savedId = note.id;
          setNotes((items) => payload.id ? items.map((item) => item.id === note.id ? note : item) : [note, ...items]);
          setSelectedNoteId(note.id);
          announce(tr(lang, "Заметка сохранена", "Note saved"));
        });
        return savedId;
      }
      if (payload.id) {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === payload.id
              ? { ...n, title: payload.title, subtitle: payload.subtitle, text: payload.text }
              : n,
          ),
        );
        announce(tr(lang, "Заметка сохранена", "Note saved"));
        return payload.id;
      }
      const id = `note-${Date.now()}`;
      setNotes((prev) => [
        { id, title: payload.title, subtitle: payload.subtitle, text: payload.text, date: TODAY },
        ...prev,
      ]);
      setSelectedNoteId(id);
      announce(tr(lang, "Заметка сохранена", "Note saved"));
      return id;
    },
    [authMode, runWorkspace, lang, announce],
  );

  const deleteNote = useCallback(
    (noteId: string) => {
      if (authMode === "live") {
        void runWorkspace("notes", (options) => removeWorkspaceRecord("notes", noteId, options), () => {
          const next = notes.filter((item) => item.id !== noteId);
          setNotes((items) => items.filter((item) => item.id !== noteId));
          setSelectedNoteId((id) => id === noteId ? next[0]?.id ?? "" : id);
          announce(tr(lang, "Заметка удалена", "Note deleted"));
        });
        return;
      }
      setNotes((prev) => {
        const next = prev.filter((n) => n.id !== noteId);
        if (selectedNoteId === noteId) {
          setSelectedNoteId(next[0]?.id ?? "");
        }
        return next;
      });
      announce(tr(lang, "Заметка удалена", "Note deleted"));
    },
    [authMode, runWorkspace, notes, selectedNoteId, lang, announce],
  );

  const toggleNoteBookmark = useCallback((noteId: string) => {
    if (authMode === "live") {
      const current = notes.find((item) => item.id === noteId);
      if (!current) return;
      void runWorkspace("notes", (options) => bookmarkNote(noteId, !current.saved, options),
        (note) => setNotes((items) => items.map((item) => item.id === note.id ? note : item)));
      return;
    }
    setNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, saved: !n.saved } : n)));
  }, [authMode, notes, runWorkspace]);

  const selectContact = useCallback((contactId: string) => {
    setSelectedContactId(contactId);
    const clearUnread = () => setContacts((items) =>
      items.map((item) => item.id === contactId && item.unread ? { ...item, unread: false } : item));
    if (authMode === "live") {
      void runWorkspace("threads", (options) => markThreadRead(contactId, options), clearUnread);
    } else {
      clearUnread();
    }
  }, [authMode, runWorkspace]);

  const sendMessage = useCallback(
    async (contactId: string, text: string, attachment?: Attachment) => {
      if (authMode === "live") {
        const epoch = sessionEpochRef.current;
        const draft = JSON.stringify([contactId, text, attachment]);
        if (messageAttempt.current?.draft !== draft || messageAttempt.current.epoch !== epoch) {
          messageAttempt.current = { epoch, draft, id: crypto.randomUUID() };
        }
        const messageId = messageAttempt.current.id;
        return runWorkspace("messages", (options) => postMessage(contactId, messageId, text, attachment, options), (message) => {
          messageAttempt.current = null;
          setContacts((items) => items.map((item) => item.id !== contactId ? item : {
            ...item, unread: false, preview: message.preview ?? "", time: message.time,
            messages: item.messages.some((row) => row.id === message.id) ? item.messages : [...item.messages, message],
          }));
          announce(tr(lang, "Сообщение отправлено", "Message sent"));
        });
      }
      const time = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Moscow",
        hour: "2-digit",
        minute: "2-digit",
      }).format(Date.now());
      const preview = text || attachment?.name || "";
      setContacts((prev) =>
        prev.map((c) =>
          c.id === contactId
            ? {
                ...c,
                unread: false,
                messages: [
                  ...c.messages,
                  {
                    id: `msg-${Date.now()}`,
                    text,
                    time,
                    own: true,
                    preview,
                    file: attachment,
                  },
                ],
              }
            : c,
        ),
      );
      announce(tr(lang, "Сообщение добавлено в диалог", "Message added to the conversation"));
      return true;
    },
    [authMode, runWorkspace, lang, announce],
  );

  const askPrompt = useCallback(
    (promptIndex: number, promptPair: [string, string]) => {
      setAiHistory((prev) => [
        ...prev.slice(-19),
        { id: `ai-${Date.now()}`, question: promptPair, promptIndex },
      ]);
      announce(tr(lang, "Помощник ответил", "Assistant answered"));
    },
    [lang, announce],
  );

  const askCustomQuestion = useCallback(
    async (question: string) => {
      const clean = question.trim();
      if (!clean) return;
      if (authMode === "live" && ssoUser) {
        const epoch = sessionEpochRef.current;
        assistantAbortRef.current?.abort();
        const ctrl = new AbortController();
        assistantAbortRef.current = ctrl;
        try {
          const reply = await askLiveAssistant(clean, group || null, langRef.current, ctrl.signal);
          if (epoch !== sessionEpochRef.current || ctrl.signal.aborted) return;
          setAiHistory((prev) => [
            ...prev.slice(-19),
            {
              id: `ai-${Date.now()}`,
              question: clean,
              promptIndex: 4,
              liveReply: {
                text: reply.text,
                sources: reply.sources,
                action: reply.action ?? null,
              },
            },
          ]);
          announce(tr(langRef.current, "Помощник ответил", "Assistant answered"));
          return;
        } catch (err) {
          if (
            epoch !== sessionEpochRef.current ||
            ctrl.signal.aborted ||
            (err instanceof DOMException && err.name === "AbortError")
          ) {
            return;
          }
          const message = err instanceof PortalApiError
            ? mapApiErrorMessage(err.code, langRef.current, err.message)
            : tr(langRef.current, "Помощник недоступен. Повторите запрос.", "The assistant is unavailable. Try again.");
          setAiHistory((prev) => [
            ...prev.slice(-19),
            {
              id: `ai-${Date.now()}`,
              question: clean,
              promptIndex: 4,
              liveReply: { text: message, sources: [], action: null },
            },
          ]);
          announce(message);
          return;
        }
      }
      setAiHistory((prev) => [
        ...prev.slice(-19),
        { id: `ai-${Date.now()}`, question: clean, promptIndex: 4 },
      ]);
      announce(tr(lang, "Помощник ответил", "Assistant answered"));
    },
    [authMode, ssoUser, group, lang, announce],
  );

  const submitBookingRequest = useCallback(
    async (roomId: string, title: string): Promise<{ ok: boolean; error?: string }> => {
      if (!bookingFilter) return { ok: false };
      const clean = title.trim();
      if (!clean) {
        return {
          ok: false,
          error: tr(lang, "Укажите цель бронирования.", "Enter the purpose of the booking."),
        };
      }
      if (authMode === "live" && ssoUser) {
        try {
          const created = await createBookingRequestApi(
            {
              kind: "booking",
              roomId,
              title: clean,
              startsAt: `${bookingFilter.day}T${bookingFilter.start}:00+03:00`,
              endsAt: `${bookingFilter.day}T${bookingFilter.end}:00+03:00`,
            },
            crypto.randomUUID(),
            lang,
          );
          setBookings((prev) => [
            {
              id: created.id,
              title: created.title,
              room: created.roomId,
              day: created.startsAt.slice(0, 10),
              start: created.startsAt.slice(11, 16),
              end: created.endsAt.slice(11, 16),
              status: created.status,
              kind: created.kind,
              revision: created.revision,
            },
            ...prev,
          ]);
          announce(tr(lang, "Заявка отправлена на согласование", "Booking request submitted"));
          return { ok: true };
        } catch (err) {
          const msg =
            err instanceof PortalApiError
              ? mapApiErrorMessage(err.code, lang, err.message)
              : tr(lang, "Не удалось отправить заявку.", "Could not submit booking request.");
          return { ok: false, error: msg };
        }
      }

      if (
        !isRoomAvailable({
          roomId,
          interval: bookingFilter,
          allLessons: [...INITIAL_LESSONS, ...ALTERNATIVE_LESSONS],
          bookings,
        })
      ) {
        return {
          ok: false,
          error: tr(lang, "Это время уже занято.", "This time is already booked."),
        };
      }
      const dup = bookings.some(
        (item) =>
          item.room === roomId &&
          item.day === bookingFilter.day &&
          item.start === bookingFilter.start &&
          item.end === bookingFilter.end &&
          item.status === "pending",
      );
      if (dup) {
        return {
          ok: false,
          error: tr(
            lang,
            "Такая заявка уже на рассмотрении.",
            "A request for this time is already pending.",
          ),
        };
      }
      setBookings((prev) => [
        ...prev,
        {
          id: `req-${Date.now()}`,
          title: clean,
          room: roomId,
          day: bookingFilter.day,
          start: bookingFilter.start,
          end: bookingFilter.end,
          status: "pending",
          kind: "booking",
          revision: 1,
        },
      ]);
      announce(tr(lang, "Заявка отправлена на согласование", "Booking request submitted"));
      return { ok: true };
    },
    [bookingFilter, authMode, ssoUser, lang, bookings, announce],
  );

  const decideBooking = useCallback(
    async (requestId: string, decision: "approve" | "reject") => {
      const item = bookings.find((b) => b.id === requestId);
      if (!item || item.status !== "pending") return;

      if (authMode === "live" && ssoUser) {
        try {
          const updated = await decideBookingRequestApi(
            requestId,
            decision,
            item.revision ?? 1,
            crypto.randomUUID(),
            lang,
          );
          setBookings((prev) =>
            prev.map((b) =>
              b.id === requestId
                ? { ...b, status: updated.status, revision: updated.revision }
                : b,
            ),
          );
          announce(
            updated.status === "approved"
              ? tr(lang, "Подтверждено", "Approved")
              : tr(lang, "Отклонено", "Rejected"),
          );
          return;
        } catch (err) {
          if (err instanceof PortalApiError && err.status === 409) {
            setBookings((prev) =>
              prev.map((b) =>
                b.id === requestId
                  ? {
                      ...b,
                      status: "conflict",
                      decisionReason: mapApiErrorMessage(err.code, lang, err.message),
                    }
                  : b,
              ),
            );
            announce(mapApiErrorMessage(err.code, lang, err.message));
            return;
          }
        }
      }

      const nextStatus =
        decision === "reject"
          ? "rejected"
          : isRoomAvailable({
                roomId: item.room,
                interval: item,
                allLessons: [...INITIAL_LESSONS, ...ALTERNATIVE_LESSONS],
                bookings,
                ignoreId: item.id,
              })
            ? "approved"
            : "conflict";
      setBookings((prev) =>
        prev.map((b) =>
          b.id === requestId
            ? {
                ...b,
                status: nextStatus,
                revision: (b.revision ?? 1) + 1,
                decisionReason:
                  nextStatus === "conflict"
                    ? tr(lang, "Аудитория занята в выбранное время.", "Slot unavailable.")
                    : null,
              }
            : b,
        ),
      );
      announce(
        nextStatus === "approved"
          ? tr(lang, "Подтверждено", "Approved")
          : nextStatus === "conflict"
            ? tr(lang, "Время занято", "Slot unavailable")
            : tr(lang, "Отклонено", "Rejected"),
      );
    },
    [bookings, authMode, ssoUser, lang, announce],
  );

  const cancelBooking = useCallback(
    async (requestId: string) => {
      const item = bookings.find((b) => b.id === requestId);
      if (!item || (item.status !== "pending" && item.status !== "approved")) return;

      if (authMode === "live" && ssoUser) {
        try {
          const updated = await cancelBookingRequestApi(
            requestId,
            item.revision ?? 1,
            crypto.randomUUID(),
            lang,
          );
          setBookings((prev) =>
            prev.map((b) =>
              b.id === requestId
                ? {
                    ...b,
                    status: updated.status,
                    revision: updated.revision,
                    decisionReason: updated.decisionReason ?? null,
                  }
                : b,
            ),
          );
          announce(tr(lang, "Заявка отменена", "Booking request cancelled"));
          return;
        } catch (err) {
          if (err instanceof PortalApiError) {
            announce(mapApiErrorMessage(err.code, lang, err.message));
            return;
          }
        }
      }

      setBookings((prev) =>
        prev.map((b) =>
          b.id === requestId
            ? { ...b, status: "cancelled", revision: (b.revision ?? 1) + 1 }
            : b,
        ),
      );
      announce(tr(lang, "Заявка отменена", "Booking request cancelled"));
    },
    [bookings, authMode, ssoUser, lang, announce],
  );

  const refreshBooking = useCallback(
    async (requestId: string) => {
      const existing = bookings.find((b) => b.id === requestId);
      if (!existing) return;

      if (authMode === "live" && ssoUser) {
        try {
          const latest = await fetchBookingRequestApi(requestId, lang);
          setBookings((prev) =>
            prev.map((b) =>
              b.id === requestId
                ? {
                    ...b,
                    status: latest.status,
                    revision: latest.revision,
                    decisionReason: latest.decisionReason ?? null,
                  }
                : b,
            ),
          );
          announce(tr(lang, "Статус заявки обновлён", "Booking status updated"));
          return;
        } catch (err) {
          if (err instanceof PortalApiError) {
            announce(mapApiErrorMessage(err.code, lang, err.message));
            return;
          }
        }
      }

      announce(tr(lang, "Актуальный статус проверен", "Current status verified"));
    },
    [bookings, authMode, ssoUser, lang, announce],
  );

  const requestRetake = useCallback(
    (slotId: string) => {
      if (!RETAKE_SLOTS.some((s) => s.id === slotId)) return;
      setRetakes((prev) => {
        const existing = prev.find((r) => r.slot === slotId && r.group === group);
        if (existing) {
          if (existing.status !== "rejected") return prev;
          return prev.map((r) => (r.id === existing.id ? { ...r, status: "pending" } : r));
        }
        return [...prev, { id: `ret-${Date.now()}`, slot: slotId, group, status: "pending" }];
      });
      announce(tr(lang, "Заявка на пересдачу отправлена", "Retake request submitted"));
    },
    [group, lang, announce],
  );

  const decideRetake = useCallback(
    (requestId: string, decision: "approve" | "reject") => {
      const nextStatus = decision === "approve" ? "approved" : "rejected";
      setRetakes((prev) =>
        prev.map((r) => (r.id === requestId && r.status === "pending" ? { ...r, status: nextStatus } : r)),
      );
      announce(
        nextStatus === "approved"
          ? tr(lang, "Пересдача добавлена в календарь", "Retake added to Calendar")
          : tr(lang, "Заявка отклонена", "Request declined"),
      );
    },
    [lang, announce],
  );

  const addGroupPost = useCallback(
    (title: string) => {
      setGroupPosts((prev) => [
        { id: `post-${Date.now()}`, title, group, createdAt: new Date().toISOString() },
        ...prev,
      ]);
      announce(tr(lang, "Объявление опубликовано", "Announcement posted"));
    },
    [group, lang, announce],
  );

  const saveMeeting = useCallback(
    (lessonId: string, url: string) => {
      setMeetings((prev) => {
        const exists = prev.find((m) => m.lesson === lessonId);
        if (exists) {
          return prev.map((m) => (m.lesson === lessonId ? { ...m, url } : m));
        }
        return [...prev, { lesson: lessonId, started: false, url }];
      });
      announce(tr(lang, "Конференция сохранена", "Meeting saved"));
    },
    [lang, announce],
  );

  const toggleMeetingStarted = useCallback(
    (lessonId: string, started: boolean) => {
      setMeetings((prev) =>
        prev.map((m) => (m.lesson === lessonId ? { ...m, started } : m)),
      );
      announce(
        started
          ? tr(lang, "Конференция началась", "Conference started")
          : tr(lang, "Конференция завершена", "Conference ended"),
      );
    },
    [lang, announce],
  );

  const saveProfileInfo = useCallback(
    (info: ProfileInfo) => {
      const success = () => {
        setProfileInfo(info);
        announce(tr(lang, "Профиль сохранён", "Profile saved"));
      };
      if (authMode !== "live") {
        success();
        return;
      }
      const epoch = sessionEpochRef.current;
      void updateProfileDetails(info.email, info.avatar, lang).then(() => {
        if (epoch === sessionEpochRef.current) success();
      }).catch((error: unknown) => {
        if (epoch === sessionEpochRef.current) {
          announce(mapApiErrorMessage(error instanceof PortalApiError ? error.code : "unavailable", lang));
        }
      });
    },
    [authMode, lang, announce],
  );

  const importTasksBatch = useCallback(
    (incoming: PortalTask[]) => {
      const existingIds = new Set(tasks.map((t) => t.id));
      const added = incoming
        .filter((item) => !existingIds.has(item.id))
        .map((item) => ({ ...item, ownerGroup: "" }));
      if (added.length > 0) {
        setTasks((prev) => [...prev, ...added]);
      }
      announce(tr(lang, `Импортировано: ${added.length}`, `Imported: ${added.length}`));
      return added.length;
    },
    [tasks, lang, announce],
  );

  const importEventsBatch = useCallback(
    (incoming: CalendarEvent[]) => {
      const existingIds = new Set(events.map((e) => e.id));
      const added = incoming.filter((item) => !existingIds.has(item.id));
      if (added.length > 0) {
        setEvents((prev) => [...prev, ...added]);
      }
      announce(tr(lang, `Импортировано: ${added.length}`, `Imported: ${added.length}`));
      return added.length;
    },
    [events, lang, announce],
  );

  const resetDemo = useCallback(() => {
    setTasks(createInitialTasks());
    setNotes(createInitialNotes());
    setContacts(createInitialContacts());
    setSelectedNoteId("calculus");
    setSelectedContactId("office");
    setGroup(DEMO_GROUPS[0]);
    setGroupOptions(demoGroupOptions());
    setGroupsState({ status: "idle" });
    setScheduleState({ status: "idle" });
    setRoleState("student");
    setProfileInfo({ name: "", email: "", avatar: "", notices: true });
    setPlannerPrefs({ start: "17:20", end: "20:00", weekends: true });
    setPlacedRaw([]);
    setEvents([]);
    setBookings([]);
    setRetakes([]);
    setGroupPosts([]);
    setMeetings([]);
    setCampusQuestion("");
    setBookingFilter(null);
    setTeamFilter({ skill: "", interest: "", field: "" });
    setAiHistory([
      {
        id: "seed-ai-1",
        question: ["Где следующая пара?", "Where is my next class?"],
        promptIndex: 1,
      },
    ]);
    setView("week");
    setOverviewView("month");
    selectDay(TODAY);
    setDialog("");
    announce(
      tr(lang, "Исходные демоданные восстановлены", "Original demo data restored"),
    );
  }, [lang, selectDay, announce]);

  const clearUserSessionState = useCallback((nextMode: "demo" | "live") => {
    setSsoUser(null);
    setAuthMode(nextMode);
    setAuthChecking(false);
    setGroup(nextMode === "demo" ? DEMO_GROUPS[0] : "");
    setGroupOptions(nextMode === "demo" ? demoGroupOptions() : []);
    setGroupsState({ status: "idle" });
    setScheduleState({ status: "idle" });
    setAiHistory([]);
    setPlacedRaw([]);
    setBookings([]);
    setTickets([]);
    setEvents([]);
    setRetakes([]);
    setGroupPosts([]);
    setMeetings([]);
    setCampusQuestion("");
    setBookingFilter(null);
    setProfileInfo({ name: "", email: "", avatar: "", notices: true });
    setContacts(createInitialContacts());
    clearClientSessionStorage(langRef.current, themeRef.current);
  }, []);

  const signInLive = useCallback(
    async (email: string, password: string) => {
      const epoch = beginNewSessionScope();
      const user = await loginSso(email, password, langRef.current);
      if (epoch !== sessionEpochRef.current) return;
      clearUserSessionState("live");
      setSsoUser(user);
      setGroupsState({ status: "loading" });
      announce(
        tr(langRef.current, `Вы вошли как ${user.displayName}`, `Signed in as ${user.displayName}`),
      );
    },
    [beginNewSessionScope, clearUserSessionState, announce],
  );

  const enterDemoMode = useCallback(() => {
    beginNewSessionScope();
    clearStoredTokens();
    clearUserSessionState("demo");
    setAiHistory([
      {
        id: "seed-ai-1",
        question: ["Где следующая пара?", "Where is my next class?"],
        promptIndex: 1,
      },
    ]);
    announce(tr(langRef.current, "Открыт автономный деморежим", "Demo mode activated"));
  }, [beginNewSessionScope, clearUserSessionState, announce]);

  const signOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    const wasLive = authMode === "live";
    beginNewSessionScope();
    clearUserSessionState(wasLive ? "live" : "demo");
    try {
      if (wasLive) {
        try {
          await logoutSso(langRef.current);
        } catch {
          clearStoredTokens();
        }
      } else {
        clearStoredTokens();
      }
      announce(tr(langRef.current, "Вы вышли из аккаунта", "Signed out"));
    } finally {
      signingOutRef.current = false;
    }
  }, [authMode, beginNewSessionScope, clearUserSessionState, announce]);

  const value: PortalStateValue = {
    hydrated,
    authChecking,
    authMode,
    ssoUser,
    lang,
    theme,
    day,
    mini,
    view,
    overviewView,
    group,
    selectedGroupName,
    groupOptions,
    groupsState,
    availableGroups,
    role,
    effectiveRole,
    profileInfo,
    displayName,
    lessons,
    scheduleState,
    scheduleLoading,
    scheduleError,
    tasks,
    visibleTasks,
    pendingTasks,
    notes,
    selectedNoteId,
    contacts,
    selectedContactId,
    placed,
    plan,
    plannerPrefs,
    events,
    personalCalendarRevision,
    refreshPersonalCalendar,
    bookings,
    retakes,
    groupPosts,
    meetings,
    tickets,
    aiHistory,
    campusQuestion,
    bookingFilter,
    teamFilter,
    dialog,
    modalId,
    toastText,
    liveAnnounce,
    setLang,
    toggleLang,
    setTheme,
    toggleTheme,
    selectDay,
    setMini,
    setView,
    setOverviewView,
    movePeriod,
    selectGroup,
    retrySchedule,
    setRole,
    openDialog,
    closeDialog,
    announce,
    toggleTask,
    saveTask,
    deleteTask,
    applyPlan,
    removePlan,
    savePlannerPrefs,
    addEvent,
    deleteEvent,
    setSelectedNoteId,
    saveNote,
    deleteNote,
    toggleNoteBookmark,
    setSelectedContactId: selectContact,
    sendMessage,
    askPrompt,
    askCustomQuestion,
    setCampusQuestion,
    setBookingFilter,
    submitBookingRequest,
    decideBooking,
    cancelBooking,
    refreshBooking,
    requestRetake,
    decideRetake,
    addGroupPost,
    saveMeeting,
    toggleMeetingStarted,
    refreshSupportSummary,
    setTeamFilter,
    saveProfileInfo,
    importTasksBatch,
    importEventsBatch,
    resetDemo,
    signInLive,
    enterDemoMode,
    signOut,
  };

  // Suppress unused warning on ROOM_CATALOG import if tree-shaken
  void ROOM_CATALOG;

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal(): PortalStateValue {
  const ctx = useContext(PortalContext);
  if (!ctx) {
    throw new Error("usePortal must be used inside PortalProvider");
  }
  return ctx;
}
