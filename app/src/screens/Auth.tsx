import { useState } from "react";
import { z } from "zod";
import { userSchema, type User } from "../api/client";
import { useAction, useSettings } from "../state";
import { ActionState, Button, Card, Field, Label, Page, Row } from "../ui";

import { emptyStudentProfile, StudentProfileFields, studentProfileComplete } from "./StudentProfile";

type Mode = "login" | "register" | "forgot" | "resend" | "confirm" | "reset";

export function Auth({ onLogin }: { onLogin: (user: User) => void }) {
  const { t, lang, setLang, api } = useSettings();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [detailsStep, setDetailsStep] = useState(false);
  const [studentProfile, setStudentProfile] = useState(emptyStudentProfile);
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [result, setResult] = useState("");
  const action = useAction();
  const modes: Record<Mode, string> = {
    login: t("Вход в портал", "Sign in"),
    register: t("Регистрация", "Register"),
    forgot: t("Запросить сброс пароля", "Request a password reset"),
    resend: t("Повторить письмо", "Resend verification"),
    confirm: t("Подтвердить почту", "Verify email"),
    reset: t("Задать новый пароль", "Set a new password"),
  };
  const needsEmail = mode !== "confirm" && mode !== "reset";
  const needsPassword = mode === "login" || mode === "register" || mode === "reset";
  const valid = (!needsEmail || z.string().email().safeParse(email.trim()).success) &&
    (!needsPassword || password.length >= (mode === "login" ? 1 : 12)) &&
    (!detailsStep || studentProfileComplete(studentProfile)) && (needsEmail || Boolean(token.trim()));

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
    const commands = {
      forgot: { path: "/password/forgot", body: { email: address } },
      resend: { path: "/email/resend", body: { email: address } },
      confirm: { path: "/email/confirm", body: { token: token.trim() } },
      reset: { path: "/password/reset", body: { token: token.trim(), newPassword: password } },
    };
    const { path, body } = commands[mode];
    await api.command(path, { ...publicPost, body });
    setResult(needsEmail
      ? t("Если почтовая доставка включена, проверьте почту.", "If email delivery is enabled, check your inbox.")
      : t("Готово. Теперь можно войти.", "Done. You can now sign in."));
    changeMode(mode === "forgot" ? "reset" : mode === "resend" ? "confirm" : "login", true);
  });

  function changeMode(next: Mode, keepResult = false) {
    setMode(next);
    setDetailsStep(false);
    setPassword("");
    setToken("");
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
      {needsEmail && !detailsStep && <Field label={t("Почта", "Email")} value={email} onChangeText={setEmail}
        autoCapitalize="none" keyboardType="email-address" autoComplete="email" editable={!action.busy} maxLength={254} />}
      {detailsStep && <StudentProfileFields value={studentProfile} onChange={setStudentProfile} disabled={action.busy} />}
      {!needsEmail && <Field label={t("Код из письма", "Email token")} value={token} onChangeText={setToken}
        autoCapitalize="none" secureTextEntry />}
      {needsPassword && !detailsStep && <Field label={t("Пароль", "Password")} value={password} onChangeText={setPassword}
        secureTextEntry autoComplete={mode === "login" ? "current-password" : "new-password"} maxLength={128} />}
      <ActionState action={action} />
      <Button primary label={mode === "login"
        ? t("Войти", "Sign in")
        : detailsStep ? t("Создать аккаунт", "Create account") : t("Продолжить", "Continue")}
        disabled={!valid || action.busy} onPress={() => {
          if (mode === "register" && !detailsStep) setDetailsStep(true);
          else void submit();
        }} />
      {detailsStep && <Button label={t("Назад", "Back")} disabled={action.busy} onPress={() => setDetailsStep(false)} />}
    </Card>
    <Card>
      {(mode === "login" ? ["register", "forgot", "resend", "confirm", "reset"] as const : ["login"] as const)
        .map((key) => <Button key={key} label={modes[key]} disabled={action.busy} onPress={() => changeMode(key)} />)}
    </Card>
  </Page>;
}
