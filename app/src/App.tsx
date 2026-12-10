import { useCallback, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import {
  ArrowLeft, Bell, Building2, CalendarDays, GraduationCap, House, Menu, MessageCircle, ScanLine, Search, Sparkles, UserRound,
} from "lucide-react-native";
import {
  AppState, BackHandler, KeyboardAvoidingView, Linking, Platform, Pressable, StatusBar, StyleSheet,
  Text, View, useColorScheme,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { ApiError, Gateway, type Language, type User } from "./api/client";
import { academic, groupList, studentProfileEnvelope } from "./api/contracts";
import { allowed, titles, type Route } from "./navigation";
import { resumePushUpdates, unlinkPush, usePush } from "./push";
import { Groups, Profile, Settings } from "./screens/Account";
import { PortalPages } from "./screens/PortalPages";
import { Auth } from "./screens/Auth";
import { Assistant, Chat, Messages, Search as PortalSearch, Tickets, type AssistantTurn } from "./screens/Communications";
import { Exchange } from "./screens/Exchange";
import { ClassroomReservation } from "./screens/ClassroomReservation";
import { NoticeBanner, NoticeList, NoticeSettings, routeForNotice, useNoticeFeed, type NoticeFeed } from "./screens/Notifications";
import { Lead, NoteForm, Notes, Planner, TaskForm, Tasks, WorkloadView } from "./screens/Productivity";
import { Calendar, EventEditor } from "./screens/Calendar";
import { today, weekStart } from "./dates";
import { Grades } from "./screens/Grades";
import { Overview } from "./screens/Overview";
import { Curriculum, EventForm, LessonDetail, Retakes, Study } from "./screens/Study";
import { BookingForm, Requests, RoomDetail, Rooms, ScanQr, TeacherDetail, Teachers, Teams, University } from "./screens/University";
import { PortalContext, SettingsContext, errorText, usePortal, useResource, useSettings, type Settings as AppSettings } from "./state";
import { Button, Card, Data, Entry, ErrorState, Label, Page, PaletteContext, palettes, usePalette } from "./ui";

const appearanceKey = "burmalstu.mobile.appearance";
const dock = [
  ["overview", House, ...titles.overview],
  ["calendar", CalendarDays, "Календарь", "Calendar"],
  ["study", GraduationCap, "Учёба", "Study"],
  ["ai", Sparkles, "ИИ", "AI"],
  ["messages", MessageCircle, "Чаты", "Chats"],
  ["university", Building2, "Вуз", "University"],
] as const;
type Tab = (typeof dock)[number][0];

const defaults = { lang: "ru", theme: "light", sounds: true, pushEnabled: false } satisfies Pick<AppSettings, "lang" | "theme" | "sounds" | "pushEnabled">;
type Appearance = Pick<AppSettings, "lang" | "theme" | "sounds" | "pushEnabled">;

export function App() {
  const system = useColorScheme();
  const [appearance, setAppearance] = useState<Appearance>(defaults);
  const [user, setUser] = useState<User | null>(null);
  const [sessionMessage, setSessionMessage] = useState<unknown>();
  const [api] = useState(() => new Gateway(() => {
    setUser(null);
    setSessionMessage(new ApiError(401, "unauthorized"));
  }));
  const restore = useResource(async () => {
    const raw = await AsyncStorage.getItem(appearanceKey).catch(() => null);
    if (raw) {
      try {
        const value = JSON.parse(raw);
        const next: Appearance = {
          lang: value.lang === "en" ? "en" : "ru",
          theme: value.theme === "light" || value.theme === "dark" || value.theme === "system" ? value.theme : "light",
          sounds: value.sounds !== false,
          pushEnabled: value.pushEnabled === true,
        };
        setAppearance(next);
        api.lang = next.lang;
      } catch {
        // Use the system defaults if stored appearance is damaged.
      }
    }
    try {
      return await api.restore();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  }, "session");

  useEffect(() => {
    if (restore.data) {
      resumePushUpdates();
      setUser(restore.data);
    }
  }, [restore.data]);

  const setPrefs = (patch: Partial<Appearance>) => {
    setAppearance((current) => ({ ...current, ...patch }));
  };
  useEffect(() => {
    if (!restore.loading && !restore.error) void AsyncStorage.setItem(appearanceKey, JSON.stringify(appearance)).catch(() => undefined);
  }, [appearance, restore.error, restore.loading]);

  const { lang, theme, sounds, pushEnabled } = appearance;
  api.lang = lang;
  const t = useCallback((ru: string, en: string) => lang === "ru" ? ru : en, [lang]);
  const settings: AppSettings = {
    lang, theme, sounds, pushEnabled, api, t,
    setPushEnabled: (pushEnabled) => setPrefs({ pushEnabled }),
    setLang: (lang: Language) => setPrefs({ lang }),
    setTheme: (theme) => setPrefs({ theme }),
    setSounds: (sounds) => setPrefs({ sounds }),
  };
  const dark = theme === "dark" || (theme === "system" && system === "dark");
  const p = dark ? palettes.dark : palettes.light;
  const signOut = async (all = false) => {
    let failure: unknown;
    try {
      await unlinkPush(api, all).catch((error: unknown) => { failure = error; });
      await api.logout(all);
    } catch (error) {
      failure = error;
    } finally {
      setUser(null);
      setSessionMessage(failure);
    }
  };

  return <SafeAreaProvider>
    <SettingsContext.Provider value={settings}>
      <PaletteContext.Provider value={p}>
        <SafeAreaView style={{ flex: 1, backgroundColor: p.canvas }}>
          <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
          <LinearGradient style={StyleSheet.absoluteFill} colors={[p.canvas, p.canvas, p.glow]}
            locations={[0, 0.62, 1]} start={{ x: 0.3, y: 0 }} end={{ x: 1, y: 1 }} pointerEvents="none" />
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            {restore.loading || restore.error ? <Page><Card title="burmalstu">
              <Data resource={restore}>{() => null}</Data>
              {Boolean(restore.error) && <Button label={t("Начать новый сеанс", "Start a new session")} onPress={() => {
                void api.clear().then(restore.retry).catch(setSessionMessage);
              }} />}
              {sessionMessage != null && <ErrorState error={sessionMessage} />}
            </Card></Page> : user
              ? <Portal key={user.id} user={user} setUser={setUser} signOut={signOut} />
              : <View style={{ flex: 1 }}>
                {sessionMessage != null && <View style={{ padding: 16 }}>
                  <Label kind="muted">{errorText(sessionMessage, t)}</Label>
                </View>}
                <Auth onLogin={(next) => {
                  setSessionMessage(undefined);
                  resumePushUpdates();
                  setUser(next);
                }} />
              </View>}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </PaletteContext.Provider>
    </SettingsContext.Provider>
  </SafeAreaProvider>;
}

function Portal({ user, setUser, signOut }: {
  user: User; setUser: (next: User) => void; signOut: (all?: boolean) => Promise<void>;
}) {
  const { t, lang, theme, api, setLang, setTheme } = useSettings();
  const p = usePalette();
  const [stack, setStack] = useState<Route[]>([{ name: user.role === "admin" ? "portalPages" : "overview" }]);
  const [menu, setMenu] = useState(false);
  const [version, setVersion] = useState(0);
  const [history, setHistory] = useState<AssistantTurn[]>([]);
  const groupKey = `burmalstu.mobile.group.${user.id}`;
  const academicInfo = useResource(async () => {
    const [available, profile, student, preference] = await Promise.all([
      api.request("/groups?limit=2000", groupList),
      api.request("/academic/me", academic),
      user.role === "student" || user.role === "lead" ? api.request("/users/me/student-profile", studentProfileEnvelope) : null,
      AsyncStorage.getItem(groupKey),
    ]);
    const preferred = [preference, profile.selectedGroupId, user.leadGroupId, student?.studentProfile?.groupId,
      ...profile.groups.map(g => typeof g === "string" ? g : g.id)];
    const own = student?.studentProfile;
    const groups = own && !available.items.some(g => g.id === own.groupId)
      ? [...available.items, { id: own.groupId, name: own.groupName }] : available.items;
    const id = preferred.find(value => value && groups.some(g => g.id === value));
    return groups.find(g => g.id === id) ?? (groups.length === 1 ? groups[0] : null);
  }, `${user.id}:${lang}`);
  const group = academicInfo.data?.id ?? null;
  const groupName = academicInfo.data?.name ?? null;
  const route = stack[stack.length - 1];
  const feed = useNoticeFeed();
  const unread = feed.resource.data?.some((item) => !item.readAt);

  const refreshAcademic = useCallback(() => {
    setHistory([]);
    academicInfo.retry();
  }, [academicInfo.retry]);
  const chooseGroup = useCallback(async (id: string) => {
    try {
      await api.command("/academic/me/group", { method: "PUT", body: { groupId: id } });
    } catch (error) {
      if (!(error instanceof ApiError) || ![404, 405].includes(error.status)) throw error;
    }
    await AsyncStorage.setItem(groupKey, id);
    refreshAcademic();
  }, [api, groupKey, refreshAcademic]);
  const navigate = useCallback((next: Route) => {
    if (!allowed(user.role, next)) return;
    setMenu(false);
    setStack((current) => [...current, next]);
    setVersion((value) => value + 1);
  }, [user.role]);
  const switchTab = (name: Tab) => {
    setMenu(false);
    setStack([{ name }]);
    setVersion((value) => value + 1);
  };
  const back = useCallback(() => {
    setMenu(false);
    setStack((current) => current.length > 1 ? current.slice(0, -1) : [{ name: "overview" }]);
    setVersion((value) => value + 1);
  }, []);
  const portal = useMemo(() => ({
    user, setUser, group, groupName, chooseGroup, refreshAcademic, navigate, back, signOut,
  }), [user, setUser, group, groupName, chooseGroup, refreshAcademic, navigate, back, signOut]);

  useEffect(() => {
    const handle = BackHandler.addEventListener("hardwareBackPress", () => {
      if (menu) { setMenu(false); return true; }
      if (stack.length > 1 || route.name !== "overview") { back(); return true; }
      return false;
    });
    return () => handle.remove();
  }, [back, menu, route.name, stack.length]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (status) => {
      if (status === "active") academicInfo.retry();
    });
    return () => sub.remove();
  }, [academicInfo.retry]);

  useEffect(() => {
    const openNotifications = (url: string | null | undefined) => {
      if (url === "burmalstu://notifications") navigate({ name: "notifications" });
    };
    void Linking.getInitialURL().then(openNotifications).catch(() => undefined);
    const subscription = Linking.addEventListener("url", ({ url }) => openNotifications(url));
    return () => subscription.remove();
  }, [navigate]);

  const pushError = usePush(user.id, feed.present, (entry) => {
    void feed.markRead(entry).catch(() => undefined);
    navigate(routeForNotice(entry));
  }, () => navigate({ name: "notifications" }));
  const activeTab = dock.some(([tab]) => tab === route.name) ? route.name : stack[0].name;
  return <PortalContext.Provider value={portal}>
    <View style={[styles.top, { backgroundColor: p.glass, borderBottomColor: p.edge }]}>
      {stack.length > 1 && <IconButton title={t("Назад", "Back")} onPress={back} icon={ArrowLeft} />}
      <Pressable onPress={() => switchTab("overview")} accessibilityRole="button"
        accessibilityLabel={`burmalstu, ${t(...titles.overview)}`} style={styles.brand}>
        <Svg width={25} height={21} viewBox="0 0 24 20" accessible={false}>
          {[5.2, 10.2, 15.2].map((y) => <Path key={y} d={`M2 ${y}c2.2-2 4.8-2 7 0s4.8 2 7 0 4.5-2 6-.6`}
            stroke={p.cta} strokeWidth={2.2} strokeLinecap="round" fill="none" />)}
        </Svg>
        <Text style={{ color: p.ink, fontWeight: "700", fontSize: 17, letterSpacing: -0.5 }}>burmalstu</Text>
      </Pressable>
      <View style={styles.headerActions}>
        <IconButton title={t(...titles.qr)} onPress={() => navigate({ name: "qr" })} icon={ScanLine} />
        <IconButton title={t("Поиск по порталу", "Search portal")} onPress={() => navigate({ name: "search" })} icon={Search} />
        <IconButton title={t("Уведомления", "Notifications")} onPress={() => navigate({ name: "notifications" })} icon={Bell} dot={unread} />
        <IconButton title={t("Другие разделы", "More sections")} onPress={() => setMenu((value) => !value)} icon={Menu} />
      </View>
    </View>
    <View style={{ flex: 1 }}>
      {feed.banner && <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><NoticeBanner feed={feed} /></View>}
      {menu ? <Page>
        <Card title={t("Другие разделы", "More sections")}>
          <RowMenu />
          <Entry title={t(...titles.profile)} detail={user.displayName} onPress={() => navigate({ name: "profile" })} />
          <View style={styles.headerActions}>
            <Button label={lang === "ru" ? "English" : "Русский"} onPress={() => setLang(lang === "ru" ? "en" : "ru")} />
            <Button label={p.dark ? t("Светлая тема", "Light theme") : t("Тёмная тема", "Dark theme")}
              onPress={() => setTheme((theme === "dark" || p.dark) ? "light" : "dark")} />
          </View>
        </Card>
      </Page> : <>
        {route.name !== "overview" && <View style={styles.heading}>
          <Label kind="title">{t(...titles[route.name])}</Label>
        </View>}
        {academicInfo.error != null && <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <ErrorState error={academicInfo.error} retry={academicInfo.retry} />
        </View>}
        {allowed(user.role, route) && <ScreenContent key={version} replaceRoute={next => setStack(s => [...s.slice(0, -1), next])} route={route} feed={feed} pushError={pushError} history={history}
          addReply={(turn) => setHistory((previous) => [...previous.slice(-19), turn])} />}
      </>}
    </View>
    <View style={[styles.dock, { borderColor: p.edge, backgroundColor: p.dock }]}>
      {Platform.OS === "ios" && <BlurView intensity={28} tint={p.dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />}
      {dock.map(([name, Icon, ru, en]) => {
        const selected = !menu && activeTab === name;
        const color = selected ? p.accent : p.muted;
        return <Pressable key={name} onPress={() => switchTab(name)} accessibilityRole="tab"
          accessibilityLabel={t(...titles[name])} accessibilityState={{ selected }}
          style={[styles.tab, selected && { backgroundColor: p.selected }]}>
          <Icon size={18} strokeWidth={2} color={color} importantForAccessibility="no" />
          <Text style={[styles.tabLabel, { color }]} numberOfLines={1}>{t(ru, en)}</Text>
        </Pressable>;
      })}
    </View>
  </PortalContext.Provider>;
}

function RowMenu() {
  const { t } = useSettings();
  const { user, navigate } = usePortal();
  const routes = ["qr", "messages", "portalPages", "settings", "notes", "tasks", "planner", "rooms", "requests", "tickets", "lead"] as const;
  return <>{routes.filter((name) => allowed(user.role, { name })).map((name) => <Entry key={name} title={t(...titles[name])}
    onPress={() => navigate({ name })} />)}</>;
}

function IconButton({ icon: Icon, title, onPress, dot }: {
  icon: typeof UserRound; title: string; onPress: () => void; dot?: boolean;
}) {
  const p = usePalette();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
    style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: p.selected }]}>
    <Icon color={p.ink} size={19} importantForAccessibility="no" />
    {dot && <View style={[styles.dot, { backgroundColor: p.cta }]} />}
  </Pressable>;
}

function ScreenContent({ route, replaceRoute, feed, pushError, history, addReply }: {
  replaceRoute: (next: Route) => void;
  route: Route; feed: NoticeFeed; pushError: unknown; history: AssistantTurn[]; addReply: (turn: AssistantTurn) => void;
}) {
  switch (route.name) {
    case "overview": return <Overview feed={feed} />;
    case "portalPages": return <PortalPages />;
    case "calendar": return <Calendar day={route.day ?? today()} mode={route.mode ?? (route.day ? "day" : "week")} select={(day, mode) => replaceRoute({ name: "calendar", day, mode })} />;
    case "study": return <Study />;
    case "grades": return <Grades />;
    case "workload": return <WorkloadView week={route.week ?? weekStart(today())} setWeek={week => replaceRoute({ name: "workload", week })} />;
    case "curriculum": return <Curriculum day={route.week ?? today()} setDay={week => replaceRoute({ name: "curriculum", week })} />;
    case "lesson": return <LessonDetail lesson={route.lesson} />;
    case "event": return route.groupEvent ? <EventForm initial={route.day} groupEvent /> : <EventEditor day={route.day} id={route.id} prompt={route.prompt} />;
    case "retakes": return <Retakes />;
    case "tasks": return <Tasks />;
    case "task": return <TaskForm day={route.day} record={route.task} groupTask={route.groupTask} />;
    case "planner": return <Planner initialText={route.prompt} week={route.week} compose={route.compose} />;
    case "notes": return <Notes />;
    case "note": return <NoteForm record={route.note} />;
    case "messages": return <Messages />;
    case "chat": return <Chat id={route.id} title={route.title} legacy={route.legacy} peer={route.peer} />;
    case "ai": return <Assistant history={history} addReply={addReply} />;
    case "notifications": return <NoticeList feed={feed} />;
    case "noticeSettings": return <NoticeSettings pushError={pushError} />;
    case "university": return <University />;
    case "rooms": return <Rooms transfer={route.transfer} />;
    case "classroomReservation": return <ClassroomReservation />;
    case "room": return <RoomDetail id={route.id} />;
    case "booking": return <BookingForm route={route} />;
    case "requests": return <Requests />;
    case "qr": return <ScanQr />;
    case "teachers": return <Teachers />;
    case "teacher": return <TeacherDetail info={route.teacher} />;
    case "teams": return <Teams />;
    case "tickets": return <Tickets draft={route.draft} />;
    case "lead": return <Lead />;
    case "search": return <PortalSearch />;
    case "groups": return <Groups />;
    case "settings": return <Settings />;
    case "profile": return <Profile />;
    case "documents": return <Exchange documents />;
    case "exchange": return <Exchange />;
  }
}

const styles = StyleSheet.create({
  top: {
    minHeight: 55, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, flexDirection: "row",
    alignItems: "center", gap: 5,
  },
  brand: { flexDirection: "row", alignItems: "center", flex: 1, gap: 5, minHeight: 44 },
  headerActions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  heading: { paddingHorizontal: 16, paddingTop: 15, maxWidth: 760, width: "100%", alignSelf: "center" },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  dot: { position: "absolute", right: 11, top: 9, width: 7, height: 7, borderRadius: 4 },
  dock: {
    marginHorizontal: 12, marginTop: 4, marginBottom: 7, padding: 4, maxWidth: 490, width: "94%",
    alignSelf: "center", borderWidth: 1, borderRadius: 30, flexDirection: "row", alignItems: "center",
    overflow: "hidden",
  },
  tab: { flex: 1, minHeight: 45, paddingHorizontal: 1, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 25 },
  tabLabel: { fontSize: 10, fontWeight: "600", textAlign: "center" },
});
