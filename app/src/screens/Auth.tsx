import { randomUUID } from "expo-crypto";
import { useRef, useState } from "react";
import { Linking } from "react-native";
import { z } from "zod";
import { ApiError, userSchema, type User } from "../api/client";
import { useAction, useSettings } from "../state";
import { ActionState, Button, Card, Field, Label, Page, Row } from "../ui";
import { emptyStudentProfile, StudentProfileFields, studentProfileComplete } from "./StudentProfile";

type Mode = "login" | "register" | "forgot" | "resend" | "confirm" | "support";
const resetLinkSchema = z.object({
  url: z.string().regex(/^https:\/\/t\.me\/[A-Za-z0-9_]{3,32}\?start=reset_password$/).nullable(),
});
const accessRequestSchema = z.object({ id: z.string().uuid() });

export function Auth({ onLogin }: { onLogin: (user: User) => void }) {
  const { t, lang, setLang, api } = useSettings();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [detailsStep, setDetailsStep] = useState(false);
  const [studentProfile, setStudentProfile] = useState(emptyStudentProfile);
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [result, setResult] = useState("");
  const [description, setDescription] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const submission = useRef<{ email: string; description: string; key: string } | null>(null);
  const action = useAction();
  const modes: Record<Mode, string> = {
    login: t("Вход в портал", "Sign in"),
    register: t("Регистрация", "Register"),
    forgot: t("Восстановление пароля", "Password recovery"),
    resend: t("Повторить письмо", "Resend verification"),
    confirm: t("Подтвердить почту", "Verify email"),
    support: t("Заявка в ИТ-поддержку", "IT support request"),
  };
  const needsEmail = mode !== "confirm" && mode !== "forgot";
  const needsPassword = mode === "login" || mode === "register";
  const submitLabels: Partial<Record<Mode, string>> = {
    login: t("Войти", "Sign in"),
    forgot: t("Открыть Telegram", "Open Telegram"),
    support: t("Отправить заявку", "Send request"),
  };
  const valid = (!needsEmail || z.string().email().safeParse(email.trim()).success) &&
    (!needsPassword || password.length >= (mode === "login" ? 1 : 12)) &&
    (!detailsStep || studentProfileComplete(studentProfile)) &&
    (mode !== "confirm" || Boolean(token.trim())) && (mode !== "support" || Boolean(description.trim()));

  const submit = () => action.run(async () => {
    const address = email.trim();
    const publicPost = { public: true, method: "POST" } as const;
    if (mode === "login") {
      onLogin(await api.login(address, password));
      return;
    }
    if (mode === "register") {
      const account = await api.request("/users", userSchema, {
        ...publicPost, body: { email: address, password, studentProfile },
      });
      setResult(account.role === "student"
        ? t("Учётная запись создана. Войдите в портал.", "Account created. Sign in to continue.")
        : t("Учётная запись создана.", "Account created."));
      changeMode("login", true);
      return;
    }
    if (mode === "forgot") {
      const { url } = await api.request("/password/telegram", resetLinkSchema, { public: true });
      if (!url) throw new ApiError(503, "telegram_reset_unavailable");
      await Linking.openURL(url);
      return;
    }
    if (mode === "support") {
      const text = description.trim();
      if (submission.current?.email !== address || submission.current.description !== text) {
        submission.current = { email: address, description: text, key: randomUUID() };
      }
      const { id } = await api.request("/support/access-requests", accessRequestSchema, {
        ...publicPost, body: { contactEmail: address, description: text }, idempotencyKey: submission.current.key,
      });
      setReceipt(id);
      setDescription("");
      return;
    }
    const commands = {
      resend: { path: "/email/resend", body: { email: address } },
      confirm: { path: "/email/confirm", body: { token: token.trim() } },
    };
    const { path, body } = commands[mode];
    await api.command(path, { ...publicPost, body });
    setResult(needsEmail
      ? t("Если почтовая доставка включена, проверьте почту.", "If email delivery is enabled, check your inbox.")
      : t("Готово. Теперь можно войти.", "Done. You can now sign in."));
    changeMode(mode === "resend" ? "confirm" : "login", true);
  });

  function changeMode(next: Mode, keepResult = false) {
    setMode(next);
    setDetailsStep(false);
    setPassword("");
    setToken("");
    setReceipt(null);
    action.clearError();
    if (!keepResult) setResult("");
  }

  return <Page>
    <Row style={{ justifyContent: "space-between" }}>
      <Label kind="title">burmalstu</Label>
      <Button label={lang === "ru" ? "English" : "Русский"} onPress={() => setLang(lang === "ru" ? "en" : "ru")} />
    </Row>
    <Card title={detailsStep ? t("Учебные данные", "Study details") : modes[mode]}>
      {mode === "register" && <Label kind="muted">{detailsStep
        ? t("Шаг 2 из 2", "Step 2 of 2") : t("Шаг 1 из 2", "Step 1 of 2")}</Label>}
      {!!result && <Label kind="accent">{result}</Label>}
      {mode === "forgot" && <Label>{t(
        "Откройте привязанного бота и нажмите Start, чтобы получить ссылку. Если привязки нет или Telegram недоступен, оставьте заявку.",
        "Open the linked bot and tap Start to get a reset link. If Telegram is unlinked or unavailable, send a support request.",
      )}</Label>}
      {needsEmail && !receipt && !detailsStep && <Field label={mode === "support" ? t("Email для ответа", "Contact email") : t("Почта", "Email")}
        value={email} onChangeText={setEmail}
        autoCapitalize="none" keyboardType="email-address" autoComplete="email" editable={!action.busy} maxLength={254} />}
      {detailsStep && <StudentProfileFields value={studentProfile} disabled={action.busy} onChange={(value) => {
        setStudentProfile(value);
        action.clearError();
      }} />}
      {mode === "confirm" && <Field label={t("Код из письма", "Email token")} value={token} onChangeText={setToken}
        autoCapitalize="none" secureTextEntry />}
      {needsPassword && !detailsStep && <Field label={t("Пароль", "Password")} value={password} onChangeText={setPassword}
        secureTextEntry autoComplete={mode === "login" ? "current-password" : "new-password"} maxLength={128} />}
      {mode === "support" && !receipt && <>
        <Field label={t("Опишите проблему со входом", "Describe the sign-in issue")} value={description}
          onChangeText={setDescription} multiline editable={!action.busy} maxLength={400} />
        <Label>{t("Если email аккаунта отличается, укажите его. Не указывайте пароли и коды.",
          "Include your account email if it differs. Keep passwords and codes private.")}</Label>
      </>}
      {receipt ? <Label kind="accent">{t("Заявка принята. Номер заявки", "Request received. Request ID")} {receipt}</Label> : <>
        <ActionState action={action} />
        <Button primary label={submitLabels[mode] ?? (detailsStep ? t("Создать аккаунт", "Create account") : t("Продолжить", "Continue"))}
          disabled={!valid || action.busy} onPress={() => {
            if (mode === "register" && !detailsStep) setDetailsStep(true);
            else void submit();
          }} />
        {detailsStep && <Button label={t("Назад", "Back")} disabled={action.busy}
          onPress={() => { setDetailsStep(false); action.clearError(); }} />}
      </>}
      {mode === "forgot" && <Button label={t("Оставить заявку в поддержку", "Contact support")}
        disabled={action.busy} onPress={() => changeMode("support")} />}
      {mode === "support" && <Button label={t("Назад к восстановлению", "Back to password recovery")}
        disabled={action.busy} onPress={() => changeMode("forgot")} />}
    </Card>
    <Card>
      {(mode === "login" ? ["register", "forgot", "resend", "confirm"] as const : ["login"] as const)
        .map((key) => <Button key={key} label={modes[key]} disabled={action.busy} onPress={() => changeMode(key)} />)}
    </Card>
  </Page>;
}
