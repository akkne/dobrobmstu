"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { PortalApiError, clearStoredTokens, readStoredTokens } from "@/lib/api/client";
import {
  askLiveAssistant,
  cancelBookingRequestApi,
  createBookingRequestApi,
  createTicketApi,
  decideBookingRequestApi,
  fetchBookingRequestApi,
  fetchGroupSchedule,
  fetchGroups,
  listBookingRequests,
  listTicketsApi,
  selectAcademicGroup,
} from "@/lib/api/portal";
import { fetchCurrentSsoUser, loginSso, logoutSso, registerSso } from "@/lib/api/sso";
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
import { mapApiErrorMessage, tr, word } from "@/lib/i18n/dictionaries";
import { addDays, weekStart } from "@/lib/i18n/format";
import {
  OfflineStorageSchema,
  type AssistantHistoryEntry,
  type Attachment,
  type BookingRecord,
  type CalendarEvent,
  type ContactThread,
  type DemoRole,
  type GroupPost,
  type Language,
  type Lesson,
  type MeetingRecord,
  type PlannerPrefs,
  type PortalNote,
  type PortalTask,
  type ProfileInfo,
  type RetakeRecord,
  type SsoUser,
  type Theme,
  type TicketRecord,
} from "@/lib/schemas/portal";

const STORAGE_KEY = "potok.offline.v1";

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
  authMode: "demo" | "live";
  ssoUser: SsoUser | null;
  lang: Language;
  theme: Theme;
  day: string;
  mini: string;
  view: CalendarViewMode;
  overviewView: OverviewCalMode;
  group: string;
  availableGroups: string[];
  role: DemoRole;
  effectiveRole: DemoRole;
  profileInfo: ProfileInfo;
  displayName: string;
  lessons: Lesson[];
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
  saveNote: (payload: { id?: string; title: string; subtitle: string; text: string }) => string;
  deleteNote: (noteId: string) => void;
  toggleNoteBookmark: (noteId: string) => void;
  // Messages
  setSelectedContactId: (contactId: string) => void;
  sendMessage: (contactId: string, text: string, attachment?: Attachment) => void;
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
  submitTicket: (input: { service: string; location: string; description: string }) => Promise<void>;
  setTeamFilter: (filter: { skill: string; interest: string; field: string }) => void;
  // Profile / Exchange / Auth
  saveProfileInfo: (info: ProfileInfo) => void;
  importTasksBatch: (incoming: PortalTask[]) => number;
  importEventsBatch: (incoming: CalendarEvent[]) => number;
  resetDemo: () => void;
  signInLive: (email: string, password: string) => Promise<void>;
  registerLive: (email: string, displayName: string, password: string) => Promise<void>;
  enterDemoMode: () => void;
  signOut: () => Promise<void>;
}

const PortalContext = createContext<PortalStateValue | null>(null);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [authMode, setAuthMode] = useState<"demo" | "live">("demo");
  const [ssoUser, setSsoUser] = useState<SsoUser | null>(null);

  const [lang, setLangState] = useState<Language>("ru");
  const [theme, setThemeState] = useState<Theme>("light");
  const [day, setDay] = useState<string>(TODAY);
  const [mini, setMini] = useState<string>(TODAY);
  const [view, setView] = useState<CalendarViewMode>("week");
  const [overviewView, setOverviewView] = useState<OverviewCalMode>("month");
  const [group, setGroup] = useState<string>(DEMO_GROUPS[0]);
  const [availableGroups, setAvailableGroups] = useState<string[]>([...DEMO_GROUPS]);

  const [role, setRoleState] = useState<DemoRole>("student");
  const [profileInfo, setProfileInfo] = useState<ProfileInfo>({
    name: "",
    email: "",
    avatar: "",
    notices: true,
  });

  const [liveLessons, setLiveLessons] = useState<Lesson[] | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleError, setScheduleError] = useState<{
    code: string;
    message: string;
    requestId?: string;
  } | null>(null);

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
  const scheduleAbortRef = useRef<AbortController | null>(null);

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
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsedJson: unknown = JSON.parse(raw);
        const parsed = OfflineStorageSchema.safeParse(parsedJson);
        if (parsed.success) {
          const s = parsed.data;
          if (s.lang) setLangState(s.lang);
          if (s.theme) setThemeState(s.theme);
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
        }
      } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
        setThemeState("dark");
      }
    } catch {
      // keep memory defaults if storage unavailable
    }

    const tokens = readStoredTokens();
    if (tokens.refresh || tokens.access) {
      fetchCurrentSsoUser("ru")
        .then((user) => {
          if (!active) return;
          setSsoUser(user);
          setAuthMode("live");
        })
        .catch(() => {
          // Stay in Demo mode if no live backend or expired token
        });
    }

    setHydrated(true);
    return () => {
      active = false;
    };
  }, []);

  // Persist offline state on changes after hydration
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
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
    async (targetGroup: string, currentLang: Language) => {
      scheduleAbortRef.current?.abort();
      const ctrl = new AbortController();
      scheduleAbortRef.current = ctrl;
      setScheduleLoading(true);
      setScheduleError(null);
      try {
        const ws = weekStart(day);
        const fromIso = `${ws}T00:00:00+03:00`;
        const toIso = `${addDays(ws, 7)}T00:00:00+03:00`;
        const fetched = await fetchGroupSchedule(
          targetGroup,
          fromIso,
          toIso,
          currentLang,
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;
        setLiveLessons(fetched);
      } catch (err) {
        if (ctrl.signal.aborted) return;
        if (err instanceof PortalApiError) {
          setScheduleError({
            code: err.code,
            message: mapApiErrorMessage(err.code, currentLang, err.message),
            requestId: err.requestId,
          });
        } else {
          setScheduleError({
            code: "unavailable",
            message: tr(
              currentLang,
              "Не удалось загрузить расписание.",
              "Could not load the timetable.",
            ),
          });
        }
      } finally {
        if (!ctrl.signal.aborted) setScheduleLoading(false);
      }
    },
    [day],
  );

  // Sync live data when in live mode
  useEffect(() => {
    if (authMode !== "live" || !ssoUser) return;
    fetchGroups(lang)
      .then((res) => {
        if (res.items.length > 0) {
          setAvailableGroups(res.items.map((g) => g.name));
        }
      })
      .catch(() => {
        // fallback to default groups list
      });
    void loadLiveSchedule(group, lang);
    listBookingRequests(lang)
      .then((res) => {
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
    listTicketsApi(lang)
      .then((res) => setTickets(res.items))
      .catch(() => {});
  }, [authMode, ssoUser, group, lang, loadLiveSchedule]);

  const lessons = useMemo(() => {
    if (authMode === "live" && liveLessons !== null) return liveLessons;
    return group === DEMO_GROUPS[0] ? INITIAL_LESSONS : ALTERNATIVE_LESSONS;
  }, [authMode, liveLessons, group]);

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
      if (nextGroup === group) return;
      setGroup(nextGroup);
      setPlacedRaw([]);
      setAiHistory([]);
      if (authMode === "live" && ssoUser) {
        try {
          await selectAcademicGroup(nextGroup, lang);
        } catch {
          // ignore if backend unreachable, still switch context cleanly
        }
        await loadLiveSchedule(nextGroup, lang);
      }
      announce(tr(lang, `Выбрана группа ${nextGroup}`, `Group ${nextGroup} selected`));
    },
    [group, authMode, ssoUser, lang, loadLiveSchedule, announce],
  );

  const retrySchedule = useCallback(() => {
    if (authMode === "live") {
      void loadLiveSchedule(group, lang);
    }
  }, [authMode, group, lang, loadLiveSchedule]);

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
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, done } : t)));
      announce(tr(lang, "Нагрузка пересчитана", "Workload updated"));
    },
    [lang, announce],
  );

  const saveTask = useCallback(
    (payload: Omit<PortalTask, "id" | "done"> & { id?: string; ownerGroup?: string }) => {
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
    [tasks.length, lang, announce],
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setPlacedRaw((prev) => prev.filter((slot) => slot.taskId !== taskId));
      announce(tr(lang, "Задача удалена", "Task deleted"));
    },
    [lang, announce],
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
      const id = `evt-${Date.now()}`;
      setEvents((prev) => [...prev, { ...ev, id }]);
      announce(tr(lang, "Событие добавлено в календарь", "Event added to Calendar"));
    },
    [lang, announce],
  );

  const deleteEvent = useCallback(
    (eventId: string) => {
      setEvents((prev) => prev.filter((e) => e.id !== eventId));
      announce(tr(lang, "Событие удалено", "Event deleted"));
    },
    [lang, announce],
  );

  const saveNote = useCallback(
    (payload: { id?: string; title: string; subtitle: string; text: string }) => {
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
    [lang, announce],
  );

  const deleteNote = useCallback(
    (noteId: string) => {
      setNotes((prev) => {
        const next = prev.filter((n) => n.id !== noteId);
        if (selectedNoteId === noteId) {
          setSelectedNoteId(next[0]?.id ?? "");
        }
        return next;
      });
      announce(tr(lang, "Заметка удалена", "Note deleted"));
    },
    [selectedNoteId, lang, announce],
  );

  const toggleNoteBookmark = useCallback((noteId: string) => {
    setNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, saved: !n.saved } : n)));
  }, []);

  const selectContact = useCallback((contactId: string) => {
    setSelectedContactId(contactId);
    setContacts((prev) =>
      prev.map((c) => (c.id === contactId && c.unread ? { ...c, unread: false } : c)),
    );
  }, []);

  const sendMessage = useCallback(
    (contactId: string, text: string, attachment?: Attachment) => {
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
    },
    [lang, announce],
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
        try {
          const reply = await askLiveAssistant(clean, group, lang);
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
          announce(tr(lang, "Помощник ответил", "Assistant answered"));
          return;
        } catch {
          // Fall back to deterministic contextual engine if live AI backend is offline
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

  const submitTicket = useCallback(
    async (input: { service: string; location: string; description: string }) => {
      if (authMode === "live" && ssoUser) {
        try {
          const created = await createTicketApi(input, lang);
          setTickets((prev) => [created, ...prev]);
          announce(tr(lang, "Обращение отправлено", "Support request submitted"));
          return;
        } catch {
          // fallback to local if portal service unavailable
        }
      }
      setTickets((prev) => [
        {
          id: `tkt-${Date.now()}`,
          service: input.service,
          location: input.location,
          description: input.description,
          status: "pending",
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      announce(tr(lang, "Обращение отправлено", "Support request submitted"));
    },
    [authMode, ssoUser, lang, announce],
  );

  const saveProfileInfo = useCallback(
    (info: ProfileInfo) => {
      setProfileInfo(info);
      announce(tr(lang, "Профиль сохранён", "Profile saved"));
    },
    [lang, announce],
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
    setAvailableGroups([...DEMO_GROUPS]);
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

  const signInLive = useCallback(
    async (email: string, password: string) => {
      const user = await loginSso(email, password, lang);
      // Clear previous user context completely before loading new account
      setLiveLessons(null);
      setScheduleError(null);
      setAiHistory([]);
      setPlacedRaw([]);
      setSsoUser(user);
      setAuthMode("live");
      announce(tr(lang, `Вы вошли как ${user.displayName}`, `Signed in as ${user.displayName}`));
    },
    [lang, announce],
  );

  const registerLive = useCallback(
    async (email: string, name: string, password: string) => {
      await registerSso(email, name, password, lang);
      await signInLive(email, password);
    },
    [lang, signInLive],
  );

  const enterDemoMode = useCallback(() => {
    clearStoredTokens();
    setSsoUser(null);
    setAuthMode("demo");
    setLiveLessons(null);
    setScheduleError(null);
    announce(tr(lang, "Открыт автономный деморежим", "Demo mode activated"));
  }, [lang, announce]);

  const signOut = useCallback(async () => {
    if (authMode === "live") {
      try {
        await logoutSso(lang);
      } catch {
        clearStoredTokens();
      }
    } else {
      clearStoredTokens();
    }
    // Strict context isolation on logout/account switch
    setSsoUser(null);
    setAuthMode("demo");
    setLiveLessons(null);
    setScheduleError(null);
    setGroup(DEMO_GROUPS[0]);
    setAiHistory([]);
    setPlacedRaw([]);
    setContacts(createInitialContacts());
    announce(tr(lang, "Вы вышли из аккаунта", "Signed out"));
  }, [authMode, lang, announce]);

  const value: PortalStateValue = {
    hydrated,
    authMode,
    ssoUser,
    lang,
    theme,
    day,
    mini,
    view,
    overviewView,
    group,
    availableGroups,
    role,
    effectiveRole,
    profileInfo,
    displayName,
    lessons,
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
    submitTicket,
    setTeamFilter,
    saveProfileInfo,
    importTasksBatch,
    importEventsBatch,
    resetDemo,
    signInLive,
    registerLive,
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
