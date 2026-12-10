"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { PortalApiError, clearStoredTokens, readStoredTokens } from "@/lib/api/client";
import {
  askLiveAssistant,
  cancelBookingRequestApi,
  createBookingRequestApi,
  decideBookingRequestApi,
  fetchBookingRequestApi,
  fetchGroupSchedule,
  fetchGroups,
  readAcademicProfile,
  listBookingRequests,
  selectAcademicGroup,
  readGroupPreference,
} from "@/lib/api/portal";
import { fetchProfileDetails, fetchStudentProfile, updateProfileDetails, fetchCurrentSsoUser, loginSso, logoutSso } from "@/lib/api/sso";
import { subscribeMessenger } from "@/lib/api/messenger-events";
import {
  type ThreadPreview, conversationThread, createConversation, markThreadRead, postMessage, readHistory, readThreads,
} from "@/lib/api/messages";
import {
  changeRetake,
  publishGroupPost,
  readGroupPosts,
  readMeetings,
  readRetakes,
  saveLessonMeeting,
  type PublishedRetake,
  type RequestedRetake,
  readEvents,
  removeGroupEvent,
  writeEvent,
  toPortalTask,
  type WorkspaceOptions,
} from "@/lib/api/workspace";
import {
  changeWorkloadStatus, deleteWorkloadTask, publishWorkloadAssignment, readWorkloadTasks, saveWorkloadTask,
  type WorkloadTask, type WorkloadTaskInput,
} from "@/lib/api/workload";
import { listSupportTickets, serviceName } from "@/lib/api/support";
import { buildWorkspaceCalendar, downloadBlob } from "@/lib/domain/exchange";
import { mapApiErrorMessage, tr } from "@/lib/i18n/dictionaries";
import { addDays, addYears, campusDay, weekStart } from "@/lib/i18n/format";
import {
  type AssistantHistoryEntry,
  type Attachment,
  type BookingRecord,
  type CalendarEvent,
  type ContactThread,
  type SsoRole,
  type DirectoryPerson,
  type GroupOption,
  type GroupPost,
  type GroupsState,
  type Language,
  type Lesson,
  type MeetingRecord,
  type PortalTask,
  type ProfileInfo,
  type ScheduleState,
  type SsoUser,
  type Theme,
  type TicketRecord,
} from "@/lib/schemas/portal";

const STORAGE_KEY = "burmalstu.offline.v1";

function clearClientSessionStorage(lang: Language, theme: Theme): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ lang, theme }));
  } catch {
    // ignore storage errors
  }
}

function workloadInput(task: Omit<PortalTask, "id" | "done">): WorkloadTaskInput {
  return {
    title: task.title, description: task.description, category: task.group,
    due: task.date ? { kind: "date", date: task.date, timeZone: "Europe/Moscow" } : null,
    estimatedMinutes: task.minutes ?? null, priority: task.priority,
    subjectLabel: task.subject || null,
  };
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
  | "search"
  | "new-task"
  | "new-group-task"
  | "edit-task"
  | "delete-task"
  | "conference"
  | "university-widget"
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
  effectiveRole: SsoRole | undefined;
  profileInfo: ProfileInfo;
  displayName: string;
  lessons: Lesson[];
  scheduleState: ScheduleState;
  scheduleLoading: boolean;
  scheduleError: { code: string; message: string; requestId?: string } | null;
  tasks: PortalTask[];
  visibleTasks: PortalTask[];
  pendingTasks: PortalTask[];
  contacts: ContactThread[];
  canStartConversation: boolean;
  selectedContactId: string;
  events: CalendarEvent[];
  personalCalendarRevision: number;
  refreshPersonalCalendar: () => void;
  bookings: BookingRecord[];
  retakes: RequestedRetake[];
  retakeSlots: PublishedRetake[];
  groupPosts: GroupPost[];
  meetings: MeetingRecord[];
  tickets: TicketRecord[];
  aiHistory: AssistantHistoryEntry[];
  bookingFilter: { day: string; start: string; end: string; capacity: number; equipment: string } | null;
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
  refreshProfileGroup: () => void;
  openDialog: (name: ModalName, modalId?: string) => void;
  closeDialog: () => void;
  announce: (text: string) => void;
  // Tasks & Plan
  toggleTask: (taskId: string, done: boolean) => void;
  saveTask: (
    payload: Omit<PortalTask, "id" | "done"> & { id?: string; ownerGroup?: string },
  ) => void;
  deleteTask: (taskId: string) => void;
  // Events
  addEvent: (event: Omit<CalendarEvent, "id">) => void;
  deleteEvent: (eventId: string) => void;
  // Messages
  setSelectedContactId: (contactId: string) => void;
  sendMessage: (contactId: string, text: string, attachment?: Attachment) => Promise<boolean>;
  startDirectChat: (person: DirectoryPerson) => Promise<string | null>;
  // AI
  askCustomQuestion: (question: string) => Promise<void>;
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
  // Profile / Exchange / Auth
  saveProfileInfo: (info: ProfileInfo) => void;
  downloadCalendar: () => void;
  importTasksBatch: (incoming: PortalTask[]) => Promise<number>;
  importEventsBatch: (incoming: CalendarEvent[]) => Promise<number>;
  signInLive: (email: string, password: string) => Promise<SsoUser | undefined>;
  signOut: () => Promise<void>;
}

const PortalContext = createContext<PortalStateValue | null>(null);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const usesLegacyWorkspace = !["/auth", "/planner", "/study", "/calendar", "/teacher"].includes(pathname);
  const [hydrated, setHydrated] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [ssoUser, setSsoUser] = useState<SsoUser | null>(null);

  const [lang, setLangState] = useState<Language>("ru");
  const [theme, setThemeState] = useState<Theme>("light");
  const [day, setDay] = useState(campusDay);
  const [mini, setMini] = useState(campusDay);
  const [view, setView] = useState<CalendarViewMode>("week");
  const [overviewView, setOverviewView] = useState<OverviewCalMode>("month");
  const [group, setGroup] = useState("");
  const [groupOptions, setGroupOptions] = useState<GroupOption[]>([]);
  const [groupsState, setGroupsState] = useState<GroupsState>({ status: "idle" });
  const [groupsRetryToken, setGroupsRetryToken] = useState(0);
  const [scheduleRetryToken, setScheduleRetryToken] = useState(0);

  const [profileInfo, setProfileInfo] = useState<ProfileInfo>({
    name: "",
    email: "",
    avatar: "",
    notices: true,
  });

  const [scheduleState, setScheduleState] = useState<ScheduleState>({ status: "idle" });

  const [taskRecords, setTaskRecords] = useState<WorkloadTask[]>([]);
  const tasks = useMemo(() => taskRecords.map(toPortalTask), [taskRecords]);
  const [contacts, setContacts] = useState<ContactThread[]>([]);
  const [canStartConversation, setCanStartConversation] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState("");
  const [personalCalendarRevision, setPersonalCalendarRevision] = useState(0);
  const refreshPersonalCalendar = useCallback(() => setPersonalCalendarRevision(version => version + 1), []);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [retakeData, setRetakeData] = useState<{ group: string; slots: PublishedRetake[]; requests: RequestedRetake[] }>();
  const retakeSlots = retakeData?.group === group ? retakeData.slots : [];
  const retakes = useMemo(() => retakeData?.group === group ? retakeData.requests : [], [group, retakeData]);
  const [groupPosts, setGroupPosts] = useState<GroupPost[]>([]);
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [aiHistory, setAiHistory] = useState<AssistantHistoryEntry[]>([]);
  const [bookingFilter, setBookingFilter] = useState<{
    day: string;
    start: string;
    end: string;
    capacity: number;
    equipment: string;
  } | null>(null);

  const [dialog, setDialog] = useState<ModalName>("");
  const [modalId, setModalId] = useState<string>("");
  const [toastText, setToastText] = useState<string>("");
  const [liveAnnounce, setLiveAnnounce] = useState<string>("");

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionEpochRef = useRef(0);
  const sessionAbortRef = useRef<AbortController | null>(null);
  const scheduleAbortRef = useRef<AbortController | null>(null);
  const scheduleSeqRef = useRef(0);
  const groupSelectionVersion = useRef(0);
  const activeGroup = useRef("");
  const groupWrites = useRef(Promise.resolve());
  const assistantAbortRef = useRef<AbortController | null>(null);
  const signingOutRef = useRef(false);
  const langRef = useRef<Language>(lang);
  useEffect(() => { langRef.current = lang; }, [lang]);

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
    queueMicrotask(() => {
      if (!active) return;
      let initialLang: Language = "ru";
      let initialTheme: Theme = "light";
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        const stored: unknown = raw ? JSON.parse(raw) : null;
        if (stored && typeof stored === "object") {
          if ("lang" in stored && (stored.lang === "en" || stored.lang === "ru")) initialLang = stored.lang;
          if ("theme" in stored && (stored.theme === "light" || stored.theme === "dark")) initialTheme = stored.theme;
        }
      } catch {
        // Browser storage can be disabled.
      }

      if (location.pathname === "/auth") {
        const language = new URLSearchParams(location.search).get("lang");
        if (language === "en" || language === "ru") initialLang = language;
      }

      setLangState(initialLang);
      setThemeState(initialTheme);
      langRef.current = initialLang;

      const tokens = readStoredTokens();
      if (tokens.refresh || tokens.access || location.protocol === "https:") {
        const epoch = beginNewSessionScope();
        const ctrl = sessionAbortRef.current;
        fetchCurrentSsoUser(initialLang, ctrl?.signal)
          .then((user) => {
            if (!active || epoch !== sessionEpochRef.current || ctrl?.signal.aborted) return;
            setSsoUser(user);
            setGroupsState({ status: "loading" });
          })
          .catch((error: unknown) => {
            if (active && epoch === sessionEpochRef.current && error instanceof PortalApiError && error.status === 401) {
              clearStoredTokens();
            }
          })
          .finally(() => {
            if (active && epoch === sessionEpochRef.current) setAuthChecking(false);
          });
      } else {
        setAuthChecking(false);
      }

      setHydrated(true);
    });
    return () => {
      active = false;
      sessionAbortRef.current?.abort();
      scheduleAbortRef.current?.abort();
      assistantAbortRef.current?.abort();
    };
  }, [beginNewSessionScope]);

  useEffect(() => {
    if (hydrated) clearClientSessionStorage(lang, theme);
  }, [hydrated, lang, theme]);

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
          groupOptions.find((option) => option.id === targetGroup)?.name ?? targetGroup,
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
    [groupOptions],
  );

  const ssoUserId = ssoUser?.role === "teacher" ? null : ssoUser?.id ?? null;

  const workspaceSequence = useRef({ tasks: 0, events: 0, threads: 0, messages: 0, retakes: 0, groupPosts: 0, meetings: 0 });
  const workspaceWrites = useRef({ tasks: 0, events: 0, threads: 0, messages: 0, retakes: 0, groupPosts: 0, meetings: 0 });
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
    if (!ssoUserId || !usesLegacyWorkspace) return;
    let active = true;
    const refresh = () => {
      void runWorkspace("tasks", ({ lang, signal }) => readWorkloadTasks(lang, signal),
        (data) => { if (active) setTaskRecords(data); }, false);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [runWorkspace, ssoUserId, usesLegacyWorkspace, personalCalendarRevision]);

  useEffect(() => {
    if (!ssoUserId || !group) return;
    let active = true;
    void runWorkspace("events", (options) => readEvents(group, options),
      (data) => { if (active) setEvents(data); }, false);
    return () => { active = false; };
  }, [group, runWorkspace, ssoUserId]);

  useEffect(() => {
    if (!ssoUserId || !group) return;
    let active = true;
    void runWorkspace("retakes", (options) => readRetakes(group, options), ({ slots }) => {
      if (!active) return;
      setRetakeData({
        group,
        slots,
        requests: slots.flatMap(({ request, ...details }) => request ? [{
          ...request, group, slot: details.id, details,
        }] : []),
      });
    }, false);
    void runWorkspace("groupPosts", (options) => readGroupPosts(group, options), ({ items }) => {
      if (active) setGroupPosts(items);
    }, false);
    return () => { active = false; };
  }, [group, runWorkspace, ssoUserId]);

  useEffect(() => {
    if (!ssoUserId) return;
    void runWorkspace("meetings", readMeetings, ({ items }) => setMeetings(items), false);
  }, [runWorkspace, ssoUserId]);

  const messengerActor = ssoUser?.id;
  const [messengerEvents] = useState(() => new EventTarget());
  useEffect(() => {
    if (!messengerActor || !canStartConversation) return;
    return subscribeMessenger(lang, () => messengerEvents.dispatchEvent(new Event("changed")));
  }, [messengerActor, canStartConversation, lang, messengerEvents]);

  const liveThread = contacts.find((item) => item.id === selectedContactId);
  const liveThreadSelected = Boolean(liveThread);
  const textOnlyThread = Boolean(liveThread?.memberIds);
  const messageAttempt = useRef<{ epoch: number; draft: string; id: string } | null>(null);
  useEffect(() => {
    if (!messengerActor) return;
    let active = true;
    const previews = new Map<string, ThreadPreview>();
    const refresh = () => {
      void runWorkspace("threads", (options) => readThreads(messengerActor, options, previews), ({ threads, canStartConversation }) => {
        if (!active) return;
        setCanStartConversation(canStartConversation);
        setContacts((previous) => threads.map((item) => ({
          ...item, messages: previous.find((row) => row.id === item.id)?.messages ?? [],
        })));
        setSelectedContactId((id) => threads.some((item) => item.id === id) ? id : threads[0]?.id ?? "");
      }, false);
    };
    refresh();
    const timer = pathname === "/messages"
      ? window.setInterval(() => { if (!document.hidden) refresh(); }, 12000)
      : undefined;
    window.addEventListener("focus", refresh);
    messengerEvents.addEventListener("changed", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      messengerEvents.removeEventListener("changed", refresh);
    };
  }, [messengerEvents, messengerActor, pathname, runWorkspace]);

  useEffect(() => {
    if (!messengerActor || !selectedContactId || !liveThreadSelected) return;
    let active = true;
    const refresh = () => {
      void runWorkspace("messages", (options) => readHistory(selectedContactId, messengerActor, textOnlyThread, options), (messages) => {
        if (active) setContacts((threads) => threads.map((item) => item.id === selectedContactId ? { ...item, messages } : item));
      }, false);
    };
    refresh();
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 12000);
    window.addEventListener("focus", refresh);
    messengerEvents.addEventListener("changed", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      messengerEvents.removeEventListener("changed", refresh);
    };
  }, [messengerEvents, messengerActor, selectedContactId, textOnlyThread, runWorkspace, liveThreadSelected]);

  useEffect(() => {
    if (!ssoUserId) return;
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
  }, [ssoUserId, lang]);


  const applyGroup = useCallback((next: string, manual = false) => {
    if (activeGroup.current === next) return;
    if (activeGroup.current || manual) {
      assistantAbortRef.current?.abort();
      setAiHistory([]);
    }
    activeGroup.current = next;
    setGroup(next);
  }, []);

  // Fetch accessible groups for authenticated user
  useEffect(() => {
    if (!ssoUserId) return;
    const epoch = sessionEpochRef.current;
    const selectionVersion = groupSelectionVersion.current;
    const ctrl = new AbortController();
    void Promise.resolve().then(async () => {
      if (ctrl.signal.aborted || !ssoUser) return;
      setGroupsState({ status: "loading" });
      const lang = langRef.current;
      const [groups, profile, student, preference] = await Promise.all([
        fetchGroups(lang, undefined, ctrl.signal),
        readAcademicProfile(lang, ctrl.signal).catch(() => undefined),
        ssoUser.role === "student" || ssoUser.role === "lead"
          ? fetchStudentProfile(lang, ctrl.signal).catch(() => null) : null,
        readGroupPreference(lang, ctrl.signal).catch(() => null),
      ]);
      const memberGroups = profile?.groups.map((item) => typeof item === "string" ? item : item.id) ?? [];
      const preferred = [preference?.selectedGroupId ?? profile?.selectedGroupId, student?.groupId, ssoUser.leadGroupId,
        memberGroups.length === 1 ? memberGroups[0] : null];
      const items = [...groups.items];
      for (const id of preferred) {
        if (!id || items.some((item) => item.id === id || item.name === id)) continue;
        const entry = groups.catalog.find((item) => item.id === id);
        if (entry) items.push(entry);
      }
      return { items, preferred };

    })
      .then((res) => {
        if (!res || epoch !== sessionEpochRef.current || ctrl.signal.aborted) return;
        setGroupOptions(res.items);
        setGroupsState({ status: "ready", items: res.items });
        const preferred = res.preferred.map((id) => res.items.find((item) => item.id === id || item.name === id))
          .find((item) => item !== undefined);
        if (selectionVersion === groupSelectionVersion.current) {
          applyGroup(preferred?.id ?? (res.items.length === 1 ? res.items[0].id : ""));
        }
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
        if (selectionVersion === groupSelectionVersion.current) applyGroup("");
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
  }, [ssoUser, ssoUserId, groupsRetryToken, applyGroup]);

  // Fetch live schedule whenever group, date, or view changes
  useEffect(() => {
    if (!ssoUserId) return;
    if (groupsState.status !== "ready") return;
    if (!group) return;
    let active = true;
    queueMicrotask(() => { if (active) void loadLiveSchedule(group, day, view, langRef.current); });
    return () => {
      active = false;
      scheduleAbortRef.current?.abort();
    };
  }, [ssoUserId, groupsState.status, group, day, view, scheduleRetryToken, loadLiveSchedule]);

  // Sync bookings in live mode.
  useEffect(() => {
    if (!ssoUserId) return;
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
  }, [ssoUserId]);

  const [supportSummaryVersion, setSupportSummaryVersion] = useState(0);
  const refreshSupportSummary = useCallback(() => setSupportSummaryVersion((value) => value + 1), []);

  useEffect(() => {
    if (!ssoUserId) return;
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
  }, [ssoUserId, lang, supportSummaryVersion]);

  const scheduleLoading =
    authChecking ||
    groupsState.status === "loading" || scheduleState.status === "loading";

  const scheduleError = useMemo(() => {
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
  }, [groupsState, scheduleState, lang]);

  const selectedGroupName = useMemo(() => {
    if (!group) return "";
    return groupOptions.find((g) => g.id === group)?.name ?? group;
  }, [group, groupOptions]);

  const availableGroups = useMemo(
    () => groupOptions.map((g) => g.id),
    [groupOptions],
  );

  const lessons = useMemo(() => scheduleState.status === "ready" ? scheduleState.items : [], [scheduleState]);

  const visibleTasks = useMemo(
    () => tasks.filter((task) => !task.ownerGroup || task.ownerGroup === group),
    [tasks, group],
  );

  const pendingTasks = useMemo(
    () => visibleTasks.filter((task) => !task.done),
    [visibleTasks],
  );

  const effectiveRole = ssoUser?.role;
  const displayName = ssoUser?.displayName ?? "";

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
          ? addYears(day, offset)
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
      if (!nextGroup) return;
      const version = ++groupSelectionVersion.current;
      const epoch = sessionEpochRef.current;
      const label = groupOptions.find((g) => g.id === nextGroup)?.name ?? nextGroup;
      const signal = sessionAbortRef.current?.signal;
      try {
        const save = groupWrites.current.then(async () => {
          if (epoch === sessionEpochRef.current && ssoUser) await selectAcademicGroup(nextGroup, langRef.current, signal);
        });
        groupWrites.current = save.catch(() => undefined);
        await save;
      } catch {
        if (epoch === sessionEpochRef.current && version === groupSelectionVersion.current) announce(tr(langRef.current, "Не удалось сохранить выбранную группу.", "Could not save the selected group."));
        return;
      }
      if (epoch !== sessionEpochRef.current) return;
      applyGroup(nextGroup, true);
      if (version !== groupSelectionVersion.current) return;
      announce(tr(langRef.current, `Выбрана группа ${label}`, `Group ${label} selected`));
    },
    [groupOptions, ssoUser, announce, applyGroup],
  );

  const retrySchedule = useCallback(() => {
    if (groupsState.status === "error") {
      setGroupsRetryToken((n) => n + 1);
      return;
    }
    if (group) {
      setScheduleRetryToken((n) => n + 1);
    }
  }, [groupsState.status, group]);

  const openDialog = useCallback((name: ModalName, id = "") => {
    setDialog(name);
    setModalId(id);
  }, []);

  const closeDialog = useCallback(() => {
    setDialog("");
    setModalId("");
  }, []);

  const toggleTask = useCallback((taskId: string, done: boolean) => {
    const current = taskRecords.find((item) => item.id === taskId);
    if (!current) return;
    void runWorkspace("tasks", async ({ lang, signal }) => {
      const { revision, status } = await changeWorkloadStatus(current, done, lang, signal);
      return { revision, status };
    }, (updated) => {
      setTaskRecords((items) => items.map((item) => item.id === taskId
        ? { ...item, revision: updated.revision, status: updated.status } : item));
      refreshPersonalCalendar();
    });
  }, [taskRecords, runWorkspace, refreshPersonalCalendar]);

  const saveTask = useCallback(
    (payload: Omit<PortalTask, "id" | "done"> & { id?: string; ownerGroup?: string }) => {
      const current = payload.id ? taskRecords.find((item) => item.id === payload.id) ?? null : null;
      if (payload.id && current?.kind !== "personalTask") return;
      const groupId = payload.ownerGroup && ssoUser?.leadGroupId;
      if (payload.ownerGroup && (!groupId || payload.ownerGroup !== groupId)) return;
      const input = workloadInput(payload);
      void runWorkspace("tasks", async ({ lang, signal }) => {
        if (groupId) {
          const saved = await publishWorkloadAssignment(input, groupId, lang, signal);
          return {
            ...saved, kind: "groupAssignment" as const, groupId,
            revision: saved.myProgress.revision, status: saved.myProgress.status,
            priority: saved.myProgress.personalPriority ?? "normal", estimatedMinutes: saved.myProgress.estimatedMinutes,
          };
        }
        const saved = await saveWorkloadTask(input, current, lang, signal);
        return { ...saved, kind: "personalTask" as const };
      }, (task) => {
        setTaskRecords((items) => current ? items.map((item) => item.id === task.id ? task : item) : [...items, task]);
        refreshPersonalCalendar();
        announce(tr(lang, "Задача сохранена", "Task saved"));
      });
    },
    [ssoUser, taskRecords, runWorkspace, lang, announce, refreshPersonalCalendar],
  );

  const deleteTask = useCallback((taskId: string) => {
    const task = taskRecords.find((item) => item.id === taskId);
    if (task?.kind !== "personalTask") return;
    void runWorkspace("tasks", ({ lang, signal }) => deleteWorkloadTask(task, lang, signal), () => {
      setTaskRecords((items) => items.filter((item) => item.id !== taskId));
      refreshPersonalCalendar();
      announce(tr(lang, "Задача удалена", "Task deleted"));
    });
  }, [taskRecords, runWorkspace, lang, announce, refreshPersonalCalendar]);

  const addEvent = useCallback(
    (ev: Omit<CalendarEvent, "id">) => {
      const input = ev.kind === "groupEvent" ? { ...ev, group: ssoUser?.leadGroupId ?? ev.group } : ev;
      void runWorkspace("events", (options) => writeEvent(input, options), (event) => {
        if (event.kind === "groupEvent") setEvents((items) => [...items, event]);
        refreshPersonalCalendar();
        announce(tr(lang, "Событие добавлено в календарь", "Event added to Calendar"));
      });
    },
    [ssoUser, runWorkspace, lang, announce, refreshPersonalCalendar],
  );

  const deleteEvent = useCallback(
    (eventId: string) => {
      void runWorkspace("events", (options) => removeGroupEvent(eventId, options), () => {
        setEvents((items) => items.filter((event) => event.id !== eventId));
        announce(tr(lang, "Событие удалено", "Event deleted"));
      });
    },
    [runWorkspace, lang, announce],
  );

  const selectContact = useCallback((contactId: string) => {
    setSelectedContactId(contactId);
    const clearUnread = () => setContacts((items) =>
      items.map((item) => item.id === contactId && item.unread ? { ...item, unread: false } : item));
    if (!canStartConversation) {
      void runWorkspace("threads", (options) => markThreadRead(contactId, options), clearUnread);
    } else {
      clearUnread();
    }
  }, [canStartConversation, runWorkspace]);

  const sendMessage = useCallback(
    async (contactId: string, text: string, attachment?: Attachment) => {
      if (!messengerActor) return false;
      const epoch = sessionEpochRef.current;
      const draft = JSON.stringify([contactId, text, attachment]);
      if (messageAttempt.current?.draft !== draft || messageAttempt.current.epoch !== epoch) {
        messageAttempt.current = { epoch, draft, id: crypto.randomUUID() };
      }
      const messageId = messageAttempt.current.id;
      return runWorkspace("messages", (options) => postMessage(contactId, messengerActor, messageId, text, attachment, options), (message) => {
        messageAttempt.current = null;
        setContacts((items) => items.map((item) => item.id !== contactId ? item : {
          ...item, unread: false, preview: message.preview ?? "", time: message.time,
          messages: item.messages.some((row) => row.id === message.id) ? item.messages : [...item.messages, message],
        }));
        announce(tr(lang, "Сообщение отправлено", "Message sent"));
      }).finally(() => messengerEvents.dispatchEvent(new Event("changed")));
    },
    [messengerActor, messengerEvents, runWorkspace, lang, announce],
  );

  const startDirectChat = useCallback(
    async (person: DirectoryPerson): Promise<string | null> => {
      if (!canStartConversation || !messengerActor || person.id.startsWith("catalog:")) return null;
      const existing = contacts.find((thread) =>
        thread.memberIds?.length === 2 && thread.memberIds.includes(person.id));
      if (existing) {
        setSelectedContactId(existing.id);
        return existing.id;
      }
      let started: string | null = null;
      await runWorkspace("threads", (options) => createConversation(person.id, options), (threadId) => {
        const thread = conversationThread(threadId, [messengerActor, person.id], [person]);
        setContacts((items) => items.some((item) => item.id === threadId) ? items : [thread, ...items]);
        setSelectedContactId(threadId);
        started = threadId;
      });
      return started;
    },
    [canStartConversation, messengerActor, runWorkspace, contacts],
  );

  const askCustomQuestion = useCallback(
    async (question: string): Promise<void> => {
      const clean = question.trim();
      if (!clean || !ssoUser) return;

      const epoch = sessionEpochRef.current;
      assistantAbortRef.current?.abort();
      const ctrl = new AbortController();
      assistantAbortRef.current = ctrl;
      const isCurrent = () => epoch === sessionEpochRef.current && !ctrl.signal.aborted;
      const entry = { id: crypto.randomUUID(), question: clean };
      try {
        const last = aiHistory.at(-1);
        const previousDate = last?.status === "answered" ? last.reply.scheduleDate : null;
        const reply = await askLiveAssistant(clean, group || null, langRef.current, ctrl.signal, previousDate);
        if (!isCurrent()) return;
        setAiHistory((prev) => [...prev.slice(-19), { ...entry, status: "answered", reply }]);
        announce(tr(langRef.current, "Помощник ответил", "Assistant answered"));
      } catch (error) {
        if (!isCurrent()) return;
        const code = error instanceof PortalApiError ? error.code : "unavailable";
        const requestId = error instanceof PortalApiError ? error.requestId : undefined;
        setAiHistory((prev) => [...prev.slice(-19), { ...entry, status: "error", code, requestId }]);
      }
    },
    [ssoUser, group, announce, aiHistory],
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
      if (!ssoUser) return { ok: false };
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
    },
    [bookingFilter, ssoUser, lang, announce],
  );

  const decideBooking = useCallback(
    async (requestId: string, decision: "approve" | "reject") => {
      const item = bookings.find((b) => b.id === requestId);
      if (!item || item.status !== "pending") return;

      if (!ssoUser) return;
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
        announce(mapApiErrorMessage(err instanceof PortalApiError ? err.code : "unavailable", lang));
      }
    },
    [bookings, ssoUser, lang, announce],
  );

  const cancelBooking = useCallback(
    async (requestId: string) => {
      const item = bookings.find((b) => b.id === requestId);
      if (!item || (item.status !== "pending" && item.status !== "approved")) return;

      if (!ssoUser) return;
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
        announce(mapApiErrorMessage(err instanceof PortalApiError ? err.code : "unavailable", lang));
      }
    },
    [bookings, ssoUser, lang, announce],
  );

  const refreshBooking = useCallback(
    async (requestId: string) => {
      const existing = bookings.find((b) => b.id === requestId);
      if (!existing) return;

      if (!ssoUser) return;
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
        announce(mapApiErrorMessage(err instanceof PortalApiError ? err.code : "unavailable", lang));
      }
    },
    [bookings, ssoUser, lang, announce],
  );

  const updateRetake = useCallback((input: Parameters<typeof changeRetake>[0]) => {
    void runWorkspace("retakes", (options) => changeRetake(input, options), (result) => {
      setRetakeData((current) => {
        if (current?.group !== result.groupId) return current;
        const details = current.slots.find((slot) => slot.id === result.slotId);
        if (!details) return current;
        return { ...current, requests: [
          ...current.requests.filter((item) => item.slot !== result.slotId),
          { id: result.id, group: result.groupId, slot: result.slotId, status: result.status, details },
        ] };
      });
    });
  }, [runWorkspace]);

  const addGroupPost = useCallback((title: string) => {
    const groupId = ssoUser?.leadGroupId;
    if (!groupId || groupId !== group) return;
    void runWorkspace("groupPosts", (options) => publishGroupPost(groupId, title, options), (post) => {
      setGroupPosts((items) => [post, ...items]);
      announce(tr(lang, "Объявление опубликовано", "Announcement posted"));
    });
  }, [announce, group, lang, runWorkspace, ssoUser]);

  const mutateMeeting = useCallback((lessonId: string, input: Parameters<typeof saveLessonMeeting>[1]) => {
    void runWorkspace("meetings", (options) => saveLessonMeeting(lessonId, input, options), (meeting) => {
      setMeetings((items) => [...items.filter((item) => item.lesson !== lessonId), meeting]);
    });
  }, [runWorkspace]);

  const saveProfileInfo = useCallback(
    (info: ProfileInfo) => {
      const success = () => {
        setProfileInfo(info);
        announce(tr(lang, "Профиль сохранён", "Profile saved"));
      };
      const epoch = sessionEpochRef.current;
      void updateProfileDetails(info.email, info.avatar, lang).then(() => {
        if (epoch === sessionEpochRef.current) success();
      }).catch((error: unknown) => {
        if (epoch === sessionEpochRef.current) {
          announce(mapApiErrorMessage(error instanceof PortalApiError ? error.code : "unavailable", lang));
        }
      });
    },
    [lang, announce],
  );

  const downloadCalendar = useCallback(() => {
    void runWorkspace("events", (options) => buildWorkspaceCalendar(
      { lessons, events, retakes, group, includeExtra: true }, day, options),
    (ics) => downloadBlob("burmalstu-calendar.ics", ics, "text/calendar;charset=utf-8"));
  }, [day, lessons, events, retakes, group, runWorkspace]);

  const importTasksBatch = useCallback(async (incoming: PortalTask[]) => {
    let count = 0;
    for (const { id, done, ...input } of incoming) {
      if (tasks.some((task) => task.id === id)) continue;
      const saved = await runWorkspace("tasks", async ({ lang, signal }) => {
        const created = await saveWorkloadTask(workloadInput(input), null, lang, signal);
        const task: WorkloadTask = { ...created, kind: "personalTask" };
        if (!done) return task;
        const updated = await changeWorkloadStatus(task, true, lang, signal);
        return { ...task, revision: updated.revision, status: updated.status };
      }, (task) => setTaskRecords((items) => [...items, task]));
      if (!saved) break;
      count++;
    }
    announce(tr(lang, `Импортировано: ${count}`, `Imported: ${count}`));
    return count;
  }, [announce, lang, runWorkspace, tasks]);

  const importEventsBatch = useCallback(async (incoming: CalendarEvent[]) => {
    let count = 0;
    for (const { id, ...event } of incoming) {
      if (events.some((item) => item.id === id ||
        (item.title === event.title && item.day === event.day && item.start === event.start && item.end === event.end))) continue;
      const saved = await runWorkspace("events", (options) => writeEvent(event, options),
        () => undefined);
      if (!saved) break;
      count++;
    }
    if (count) refreshPersonalCalendar();
    announce(tr(lang, `Импортировано: ${count}`, `Imported: ${count}`));
    return count;
  }, [announce, events, lang, refreshPersonalCalendar, runWorkspace]);

  const clearUserSessionState = useCallback(() => {
    setSsoUser(null);
    setAuthChecking(false);
    activeGroup.current = "";
    setGroup("");
    setGroupOptions([]);
    setGroupsState({ status: "idle" });
    setScheduleState({ status: "idle" });
    setAiHistory([]);
    setTaskRecords([]);
    setBookings([]);
    setTickets([]);
    setEvents([]);
    setRetakeData(undefined);
    setGroupPosts([]);
    setMeetings([]);
    setBookingFilter(null);
    setProfileInfo({ name: "", email: "", avatar: "", notices: true });
    setContacts([]);
    setSelectedContactId("");
    setCanStartConversation(false);
    setDialog("");
    setModalId("");
  }, []);

  const signInLive = useCallback(
    async (email: string, password: string) => {
      const epoch = beginNewSessionScope();
      const user = await loginSso(email, password, langRef.current);
      if (epoch !== sessionEpochRef.current) return;
      clearUserSessionState();
      setSsoUser(user);
      setGroupsState({ status: "loading" });
      announce(
        tr(langRef.current, `Вы вошли как ${user.displayName}`, `Signed in as ${user.displayName}`),
      );
      return user;
    },
    [beginNewSessionScope, clearUserSessionState, announce],
  );

  const signOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    beginNewSessionScope();
    try {
      await logoutSso(langRef.current);
    } catch {
      clearStoredTokens();
    } finally {
      clearUserSessionState();
      setAuthChecking(true);
      signingOutRef.current = false;
    }
  }, [beginNewSessionScope, clearUserSessionState]);

  const value: PortalStateValue = {
    hydrated,
    authChecking,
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
    contacts,
    canStartConversation,
    selectedContactId,
    events,
    personalCalendarRevision,
    refreshPersonalCalendar,
    bookings,
    retakes,
    retakeSlots,
    groupPosts,
    meetings,
    tickets,
    aiHistory,
    bookingFilter,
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
    refreshProfileGroup: () => setGroupsRetryToken((value) => value + 1),
    openDialog,
    closeDialog,
    announce,
    toggleTask,
    saveTask,
    deleteTask,
    addEvent,
    deleteEvent,
    setSelectedContactId: selectContact,
    sendMessage,
    startDirectChat,
    askCustomQuestion,
    setBookingFilter,
    submitBookingRequest,
    decideBooking,
    cancelBooking,
    refreshBooking,
    requestRetake: (slotId) => updateRetake({ slotId, groupId: group }),
    decideRetake: (requestId, decision) => updateRetake({ requestId, decision }),
    addGroupPost,
    saveMeeting: (lessonId, url) => mutateMeeting(lessonId, { url }),
    toggleMeetingStarted: (lessonId, started) => mutateMeeting(lessonId, { started }),
    refreshSupportSummary,
    saveProfileInfo,
    downloadCalendar,
    importTasksBatch,
    importEventsBatch,
    signInLive,
    signOut,
  };

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal(): PortalStateValue {
  const ctx = useContext(PortalContext);
  if (!ctx) {
    throw new Error("usePortal must be used inside PortalProvider");
  }
  return ctx;
}
