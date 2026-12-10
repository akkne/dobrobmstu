import { useState } from "react";
import { z } from "zod";
import { userSchema, type User } from "../api/client";
import { useAction, useSettings } from "../state";
import { ActionState, Button, Card, Field, Label, Page, Row } from "../ui";

type Mode = "login" | "register" | "forgot" | "resend" | "confirm" | "reset";

export function Auth({ onLogin }: { onLogin: (user: User) => void }) {
  const { t, lang, setLang, api } = useSettings();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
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
    (mode !== "register" || Boolean(displayName.trim())) && (needsEmail || Boolean(token.trim()));

  const submit = () => action.run(async () => {
    const address = email.trim();
    const publicPost = { public: true, method: "POST" } as const;
    if (mode === "login") {
      onLogin(await api.login(address, password));
      return;
    }
    if (mode === "register") {
      const account = await api.request("/users", userSchema, {
        ...publicPost, body: { email: address, displayName: displayName.trim(), password },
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
    setPassword("");
    setToken("");
    if (!keepResult) setResult("");
  }

  return <Page>
    <Row style={{ justifyContent: "space-between" }}>
      <Label kind="title">burmalstu</Label>
      <Button label={lang === "ru" ? "English" : "Русский"} onPress={() => setLang(lang === "ru" ? "en" : "ru")} />
    </Row>
    <Card title={modes[mode]}>
      {!!result && <Label kind="accent">{result}</Label>}
      {needsEmail && <Field label={t("Почта", "Email")} value={email} onChangeText={setEmail}
        autoCapitalize="none" keyboardType="email-address" autoComplete="email" editable={!action.busy} maxLength={254} />}
      {mode === "register" && <Field label={t("Имя", "Name")} value={displayName} onChangeText={setDisplayName} maxLength={100} />}
      {!needsEmail && <Field label={t("Код из письма", "Email token")} value={token} onChangeText={setToken}
        autoCapitalize="none" secureTextEntry />}
      {needsPassword && <Field label={t("Пароль", "Password")} value={password} onChangeText={setPassword}
        secureTextEntry autoComplete={mode === "login" ? "current-password" : "new-password"} maxLength={128} />}
      <ActionState action={action} />
      <Button primary label={mode === "login" ? t("Войти", "Sign in") : t("Продолжить", "Continue")}
        disabled={!valid || action.busy} onPress={() => void submit()} />
    </Card>
    <Card>
      {(mode === "login" ? ["register", "forgot", "resend", "confirm", "reset"] as const : ["login"] as const)
        .map((key) => <Button key={key} label={modes[key]} disabled={action.busy} onPress={() => changeMode(key)} />)}
    </Card>
  </Page>;
}
