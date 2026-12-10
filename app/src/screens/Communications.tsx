import { useEffect, useRef, useState } from "react";
import { Linking, type ScrollView, View } from "react-native";
import { Paperclip, Plus, Send, Sparkles } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { getDocumentAsync } from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";
import { createConversation, markDirectRead, type Recipient, postMessage, readConversations, readHistory, readNewMessages, searchRecipients } from "../api/messenger";
import { ApiError } from "../api/client";
import { asPortalTask, readWorkTasks } from "../api/workload";
import { z } from "zod";
import { assistant, items, note, query, search as searchContract, segment, teacher, ticket } from "../api/contracts";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, useConfirm, usePalette } from "../ui";
import { resolveLesson, LessonRow } from "./Study";
import { addDays, today, weekStart } from "../dates";
import { useMessengerUpdates } from "../useMessengerUpdates";
import { useSchedule } from "../schedule";

export function Messages() {
  const { api, t, lang } = useSettings();
  const { navigate, user } = usePortal();
  const [filter, setFilter] = useState("");
  const [starting, setStarting] = useState(false);
  const [name, setName] = useState("");
  const [phrase, setPhrase] = useState("");
  const action = useAction();
  const resource = useResource(() => readConversations(api, user.id), `${user.id}:${lang}`);
  useMessengerUpdates(api, user.id, resource.data?.canStartConversation === true, resource.retry);
  const recipients = useResource(() => searchRecipients(api, phrase), `${lang}:${phrase}`, starting && phrase.length >= 2);
  const records = resource.data?.threads.filter((item) => [t(item.titleRu, item.titleEn), t(item.lastPreviewRu ?? "", item.lastPreviewEn ?? "")]
    .some((value) => value.toLowerCase().includes(filter.trim().toLowerCase())));
  const find = () => phrase === name.trim() ? recipients.retry() : setPhrase(name.trim());
  return <Page>
    {resource.data?.canStartConversation && <Row><Button primary icon={Plus} label={t("Новый диалог", "New conversation")}
      disabled={action.busy} onPress={() => setStarting((value) => !value)} /></Row>}
    {starting && <Card>
      <Field label={t("ФИО собеседника", "Recipient name")} value={name} onChangeText={setName}
        maxLength={100} returnKeyType="search" onSubmitEditing={find} />
      <Row><Button label={t("Найти", "Search")} disabled={name.trim().length < 2} onPress={find} /></Row>
      {phrase.length >= 2 && <Data resource={recipients} empty={t("Никого не нашли", "No users found")}>
        {(people) => people.filter((person) => person.id !== user.id).map((person) => <Entry key={person.id}
          title={person.fullName} detail={person.groupName} onPress={() => void action.run(async () => {
            const existing = resource.data?.threads.find((thread) =>
              thread.memberIds.length === 2 && thread.memberIds.includes(user.id) && thread.memberIds.includes(person.id));
            const id = existing?.id ?? await createConversation(api, person.id);
            navigate({ name: "chat", id, title: person.fullName, legacy: false, peer: person });
          })} />)}
      </Data>}
      <ActionState action={action} />
    </Card>}
    <Card>
      <Field label={t("Поиск по диалогам", "Search conversations")} value={filter} onChangeText={setFilter} />
      <Data resource={{ ...resource, data: records }} empty={t("Диалогов пока нет", "No conversations yet")}>
        {(list) => list.map((item) => <Entry key={item.id}
          title={t(item.titleRu, item.titleEn)} detail={t(item.lastPreviewRu ?? "", item.lastPreviewEn ?? "")}
          right={item.unread ? t("Новое", "New") : undefined}
          onPress={() => navigate({ name: "chat", id: item.id, title: t(item.titleRu, item.titleEn), legacy: item.legacy, peer: item.peer })} />)}
      </Data>
    </Card>
  </Page>;
}

export function Chat({ id, title, legacy, peer }: { id: string; title: string; legacy?: boolean; peer?: Recipient }) {
  const { api, t, lang } = useSettings();
  const p = usePalette();
  const { user } = usePortal();
  const path = `/messenger/conversations/${segment(id)}`;
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [showPeer, setShowPeer] = useState(false);
  const [file, setFile] = useState<{ attachmentName: string; attachmentBase64: string }>();
  const draft = useRef<{ id: string; body: string } | null>(null);
  const [earlier, setEarlier] = useState<Awaited<ReturnType<typeof readHistory>>>([]);
  const lastSeq = useRef(0);
  const result = useResource(() => !legacy && lastSeq.current > 0
    ? readNewMessages(api, id, lastSeq.current)
    : readHistory(api, id, legacy ?? false), `${user.id}:${id}:${lang}`);
  const messages = [...new Map([...earlier, ...(result.data ?? [])].map(item => [item.id, item])).values()]
    .sort((a, b) => legacy ? a.sentAt.localeCompare(b.sentAt) : (a.seq ?? 0) - (b.seq ?? 0));
  const earliest = messages[0]?.seq;
  useEffect(() => {
    if (!result.data?.length || legacy) return;
    const tail = result.data;
    const seq = tail[tail.length - 1].seq;
    if (seq) {
      lastSeq.current = Math.max(lastSeq.current, seq);
      void markDirectRead(user.id, id, seq).catch(() => undefined);
    }
    setEarlier(old => [...new Map([...old, ...tail].map(item => [item.id, item])).values()]);
  }, [id, legacy, result.data, user.id]);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollOnLayout = useRef(true);
  const retry = result.retry;
  const action = useAction();
  useMessengerUpdates(api, user.id, !legacy, retry);
  const pick = () => action.run(async () => {
    const picked = await getDocumentAsync({ copyToCacheDirectory: true });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    const cached = new File(asset.uri);
    try {
      if (cached.size > 256 * 1024 || !safeAttachmentName(asset.name)) throw new ApiError(400, "attachment_invalid");
      setFile({ attachmentName: asset.name, attachmentBase64: await cached.base64() });
    } finally {
      if (cached.exists) cached.delete();
    }
  });
  const send = () => action.run(async () => {
    const body = { text: text.trim(), ...file };
    const fingerprint = JSON.stringify(body);
    if (draft.current?.body !== fingerprint) draft.current = { id: randomUUID(), body: fingerprint };
    await postMessage(api, id, draft.current.id, body);
    draft.current = null;
    setText("");
    setFile(undefined);
    scrollOnLayout.current = true;
    retry();
  });
  const openFile = (messageId: string) => action.run(async () => {
    if (!await isAvailableAsync()) throw new ApiError(0, "sharing_unavailable");
    const attachment = await api.request(`${path}/messages/${segment(messageId)}/attachment`,
      z.object({ name: z.string().refine(safeAttachmentName), base64: z.string() }));
    const directory = new Directory(Paths.cache, randomUUID());
    directory.create();
    try {
      const file = new File(directory, attachment.name);
      await file.write(attachment.base64, { encoding: "base64" });
      await shareAsync(file.uri, { mimeType: "application/octet-stream" });
    } finally {
      if (directory.exists) directory.delete();
    }
  });
  return <View style={{ flex: 1 }}>
    <Page scrollRef={scroll} onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
      scrollOnLayout.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 48;
    }} onContentSizeChange={() => {
      if (scrollOnLayout.current && messages.length) {
        scroll.current?.scrollToEnd({ animated: false });
      }
    }}>
    <Card title={title}>{peer && <>
      <Button variant="plain" label={t("Профиль собеседника", "Contact profile")} onPress={() => setShowPeer(!showPeer)} />
      {showPeer && <Label>{[peer.fullName, { student: t("Студент", "Student"), teacher: t("Преподаватель", "Instructor"),
        lead: t("Староста", "Group representative"), admin: t("Администратор", "Administrator") }[peer.role], peer.groupName,
        peer.department, peer.faculty].filter(Boolean).join(" · ")}</Label>}
    </>}</Card>
    <Field label={t("Поиск сообщений", "Search messages")} value={search} onChangeText={setSearch} />
    {earliest !== undefined && earliest > 1 && <Row><Button label={t("Более ранние сообщения", "Earlier messages")}
      disabled={action.busy} onPress={() => void action.run(async () => {
        const previous = await readHistory(api, id, false, earliest);
        setEarlier((current) => [...previous, ...current]);
      })} /></Row>}
    <Data resource={{ ...result, loading: result.loading && !result.data,
      data: result.data && messages
        .filter((item) => item.text.toLowerCase().includes(search.trim().toLowerCase())) }}
      empty={search.trim() ? t("Совпадений нет", "No matches") : t("Сообщений пока нет", "No messages yet")}>
      {(records) => records.map((item) => <View key={item.id} style={{
        maxWidth: "92%", minWidth: "45%", alignSelf: (item.own ?? item.authorId === user.id) ? "flex-end" : "flex-start",
        borderRadius: 18, borderWidth: 1, borderColor: p.edge, padding: 12, gap: 5,
        backgroundColor: (item.own ?? item.authorId === user.id) ? p.selected : p.glass,
      }}>
        <Label kind="muted">{item.authorName ? `${item.authorName} · ` : ""}{item.sentAt.slice(11, 16)}</Label>
        <Label>{item.text}</Label>
        {!!item.attachmentName && <Button label={item.attachmentName} disabled={action.busy}
          onPress={() => void openFile(item.id)} />}
      </View>)}
    </Data>
    </Page>
    <View style={{ paddingHorizontal: 16, paddingBottom: 8, maxWidth: 760, width: "100%", alignSelf: "center" }}>
      <Card>
        {file && <Row><Button variant="plain" label={`${t("Удалить", "Remove")} · ${file.attachmentName}`}
          disabled={action.busy} onPress={() => setFile(undefined)} /></Row>}
        <Row style={{ flexWrap: "nowrap", alignItems: "flex-end" }}>
          {legacy && <Button icon={Paperclip} iconOnly label={t("Прикрепить файл", "Attach file")}
            disabled={action.busy} onPress={() => void pick()} />}
          <View style={{ flex: 1 }}><Field label={t("Сообщение", "Message")} value={text} onChangeText={setText}
            editable={!action.busy} maxLength={legacy ? 2000 : 4000} returnKeyType="send"
            onSubmitEditing={() => { if (text.trim() || file) void send(); }} /></View>
          <Button primary icon={Send} iconOnly label={t("Отправить", "Send")}
            disabled={(!text.trim() && !file) || action.busy} onPress={() => void send()} />
        </Row>
        <ActionState action={action} />
      </Card>
    </View>
  </View>;
}

function safeAttachmentName(name: string) {
  return name.length > 0 && name.length <= 255 && name !== "." && name !== ".." &&
    !/[\/\\\u0000-\u001f\u007f]/.test(name);
}

export type AssistantTurn = { id: string; question: string; answer: z.infer<typeof assistant> };

export function Assistant({ history, addReply }: { history: AssistantTurn[]; addReply: (turn: AssistantTurn) => void }) {
  const { api, t } = useSettings();
  const { group, navigate } = usePortal();
  const [input, setInput] = useState("");
  const action = useAction();
  const sourceAction = useAction();
  const ask = (question: string) => action.run(async () => {
    const answer = await api.request("/assistant/questions", assistant, {
      method: "POST", body: { question, ...(group ? { groupId: group } : {}) },
    });
    addReply({ id: randomUUID(), question, answer });
    setInput("");
  });
  function source(src: z.infer<typeof assistant>["sources"][number]) {
    if (src.kind === "book") {
      const url = src.href;
      if (url && /^https:\/\/library\.bmstu\.ru\/Catalog\/Details\/(?:[A-Za-z0-9_.-]+\/)?[A-Za-z0-9_-]+$/i.test(url))
        void sourceAction.run(() => Linking.openURL(url));
    } else if (src.kind === "room") navigate({ name: "room", id: src.id });
    else if (src.kind === "teacher") {
      void sourceAction.run(async () => {
        const { items: instructors } = await api.request("/schedule-catalog/teachers", items(teacher));
        const match = instructors.find((item) => item.id === src.id || item.displayName === src.label);
        if (match) navigate({ name: "teacher", teacher: match });
        else navigate({ name: "teachers" });
      });
    }
    else if (src.kind === "task") navigate({ name: "tasks" });
    else if (src.kind === "lesson" && src.startsAt && (src.groupId || group)) {
      void sourceAction.run(async () => {
        const lesson = await resolveLesson(api, src.groupId ?? group!, src.id, src.startsAt!);
        if (lesson) navigate({ name: "lesson", lesson });
        else navigate({ name: "calendar" });
      });
    } else navigate({ name: "calendar" });
  }
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  return <View style={{ flex: 1 }}>
    <Page scrollRef={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
    {!history.length && <Card icon={Sparkles} title={t("Чем помочь сегодня?", "How can I help today?")}>
      {([
        ["Во сколько начинается следующая пара?", "When is my next class?"],
        ["Распредели мою учебную нагрузку на неделю", "Plan my workload for this week"],
        ["Добавь тренировку завтра с 18:00 до 19:00", "Add training tomorrow from 18:00 to 19:00"],
      ] as const).map(([ru, en]) => <Button key={en} label={t(ru, en)} disabled={action.busy} onPress={() => setInput(t(ru, en))} />)}
    </Card>}
    {history.map(({ id, question, answer }) => <Card title={question} key={id}>
      <View accessibilityLiveRegion="polite"><Label>{answer.text}</Label></View>
      {!!answer.sources.length && <Row>{answer.sources.filter(src => src.kind !== "book" || Boolean(src.href)).map(src =>
        <Button key={src.kind + src.id} label={src.label ?? t("Открыть источник", "Open source")} onPress={() => source(src)} />)}</Row>}
      {answer.intent && <Button icon={Sparkles} label={answer.intent === "create_event" ? t("Перейти к событию", "Continue to event")
        : t("Открыть планировщик", "Open planner")} onPress={() => navigate(answer.intent === "create_event"
          ? { name: "event", day: today(), prompt: question } : { name: "planner", prompt: answer.intent === "workload_plan" ? question : undefined,
            compose: answer.intent === "workload_plan" })} />}
      {answer.action && <Button label={t("Проверить черновик обращения", "Review ticket draft")}
        onPress={() => navigate({ name: "tickets", draft: answer.action! })} />}
    </Card>)}
    <ActionState action={sourceAction} />
    </Page>
    <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><Card>
      <Field label={t("Задать вопрос", "Ask a question")} value={input} onChangeText={setInput} multiline
        editable={!action.busy} maxLength={300} />
      <Button primary icon={Send} label={t("Отправить", "Send")} disabled={!input.trim() || action.busy} onPress={() => void ask(input.trim())} />
      <ActionState action={action} />
    </Card></View>
  </View>;
}

type TicketDraft = { service: string; location: string; description: string };

export function Tickets({ draft }: { draft?: TicketDraft }) {
  const { api, t, lang } = useSettings();
  const [service, setService] = useState(draft?.service ?? "");
  const [location, setLocation] = useState(draft?.location ?? "");
  const [description, setDescription] = useState(draft?.description ?? "");
  const [form, showForm] = useState(Boolean(draft));
  const result = useResource(() => api.request("/tickets", items(ticket)).then((r) => r.items), lang);
  const action = useAction();
  const confirm = useConfirm();
  const statuses: Record<string, string> = {
    pending: t("Принято", "Received"), in_progress: t("В работе", "In progress"), resolved: t("Решено", "Resolved"),
  };
  return <Page>
    <Card title={t("Обращение в службу", "Contact campus support")}>
      {form ? <>
        <Field label={t("Служба", "Service")} value={service} onChangeText={setService} maxLength={120} />
        <Field label={t("Место", "Location")} value={location} onChangeText={setLocation} maxLength={160} />
        <Field label={t("Описание", "Description")} value={description} onChangeText={setDescription} multiline maxLength={1000} />
        <ActionState action={action} />
        <Row>
          <Button primary label={t("Отправить", "Submit")} disabled={action.busy || !service.trim() || !location.trim() || !description.trim()}
            onPress={() => confirm(t("Отправить обращение?", "Submit this ticket?"), () => void action.run(async () => {
              await api.request("/tickets", ticket, { method: "POST", body: {
                service: service.trim(), location: location.trim(), description: description.trim(),
              } });
              showForm(false);
              setService("");
              setLocation("");
              setDescription("");
              result.retry();
            }))} />
          <Button label={t("Отмена", "Cancel")} disabled={action.busy} onPress={() => showForm(false)} />
        </Row>
      </> : <Button primary label={t("Создать обращение", "New ticket")} onPress={() => showForm(true)} />}
    </Card>
    <Card title={t("Мои обращения", "My tickets")}>
      <Data resource={result}>{(list) => list.map((item) => <Entry key={item.id}
        title={`${item.service} · ${item.location}`} detail={item.description}
        right={statuses[item.status] ?? item.status} />)}</Data>
      <Button label={t("Проверить статус", "Check status")} disabled={result.loading} onPress={result.retry} />
    </Card>
  </Page>;
}

export function Search() {
  const { api, t, lang } = useSettings();
  const { group, navigate } = usePortal();
  const [input, setInput] = useState("");
  const [phrase, setPhrase] = useState("");
  const resource = useResource(() => api.request(query("/search", { q: phrase }), searchContract),
    `${lang}:${phrase}`, Boolean(phrase));
  return <Page>
    <Card>
      <Field label={t("Поиск по порталу", "Search portal")} value={input} onChangeText={setInput} returnKeyType="search"
        onSubmitEditing={() => setPhrase(input.trim())} maxLength={200} />
      <Button primary label={t("Найти", "Search")} disabled={!input.trim()} onPress={() => {
        if (input.trim() === phrase) resource.retry();
        else setPhrase(input.trim());
      }} />
    </Card>
    {!!phrase && <>
      <Card title={t("Группы, аудитории и люди", "Groups, rooms and people")}>
        <Data resource={resource}>{(res) => <>
          {!res.groups.length && !res.rooms.length && !res.teachers.length &&
            <Label kind="muted">{t("Совпадений нет", "No matches")}</Label>}
          {res.groups.map((item) => <Entry key={item.id} title={item.name} detail={item.faculty} onPress={() => navigate({ name: "groups" })} />)}
          {res.rooms.map((item) => <Entry key={item.id} title={item.label} detail={t(item.buildingRu, item.buildingEn)}
            onPress={() => navigate({ name: "room", id: item.id })} />)}
          {res.teachers.map((item) => <Entry key={item.id} title={item.displayName} detail={item.disciplines.join(", ")}
            onPress={() => navigate({ name: "teacher", teacher: item })} />)}
        </>}</Data>
      </Card>
      <PersonalSearch phrase={phrase} group={group} />
    </>}
  </Page>;
}

function PersonalSearch({ phrase, group }: { phrase: string; group: string | null }) {
  const { api, lang, t } = useSettings();
  const { navigate } = usePortal();
  const matches = (...text: (string | null | undefined)[]) => text.some((value) => value?.toLowerCase().includes(phrase.toLowerCase()));
  const start = weekStart(today());
  const lessons = useSchedule(api, group, start, addDays(start, 14));
  const tasks = useResource(() => readWorkTasks(api).then((list) => list.map(asPortalTask)), lang);
  const notes = useResource(() => api.request("/notes", items(note)).then((r) => r.items), lang);
  const links = [
    ["tasks", t("Задачи", "Tasks")], ["rooms", t("Аудитории", "Rooms")],
    ["teachers", t("Преподаватели", "Instructors")], ["documents", t("Документы", "Documents")],
    ["teams", t("Команды", "Teams")], ["tickets", t("Обращения", "Support tickets")],
    ["calendar", t("Календарь", "Calendar")], ["notes", t("Заметки", "Notes")],
  ] as const;
  const sections = links.filter(([, label]) => matches(label));
  return <>
    {!!sections.length && <Card title={t("Разделы", "Sections")}>{sections.map(([key, label]) => <Entry key={key}
      title={label} onPress={() => navigate({ name: key })} />)}</Card>}
    {!!group && <Card title={t("Занятия", "Classes")}><Data resource={{ ...lessons, data: lessons.data?.filter(
      (item) => matches(item.title, item.teacher, item.room, item.topic)) }}>
      {(list) => list.map((item) => <LessonRow lesson={item} key={item.id} />)}</Data></Card>}
    <Card title={t("Задачи", "Tasks")}><Data resource={{ ...tasks, data: tasks.data?.filter(
      (item) => matches(item.title, item.description, item.subject)) }}>
      {(list) => list.map((item) => <Entry key={item.id} title={item.title}
        onPress={() => navigate({ name: "task", task: item })} />)}</Data></Card>
    <Card title={t("Заметки", "Notes")}><Data resource={{ ...notes, data: notes.data?.filter(
      (item) => matches(item.title, item.subtitle, item.text)) }}>
      {(list) => list.map((item) => <Entry key={item.id} title={item.title}
        onPress={() => navigate({ name: "note", note: item })} />)}</Data></Card>
  </>;
}
