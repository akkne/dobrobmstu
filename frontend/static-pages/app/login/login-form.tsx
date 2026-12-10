"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiError, api, type Locale } from "../../../admin/src/contracts";

export function LoginForm({ locale, accountUrl }: { locale: Locale; accountUrl: string }) {
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const ru = locale === "ru";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setWorking(true);
    setError("");
    try {
      // The gateway forwards the Secure, HttpOnly cookie. The browser never stores the response tokens.
      await api("/api/v1/session", locale, {
        method: "POST",
        body: JSON.stringify({ login: String(data.get("login")).trim(), password: String(data.get("password")) }),
      });
      const profile = await api<{ role: string }>("/api/v1/users/me", locale);
      if (profile.role === "admin") router.replace("/admin/news");
      else setError(ru ? "Для управления новостями нужна роль администратора." : "You need an administrator account to manage news.");
    } catch (error) {
      setError(error instanceof ApiError && error.message
        ? error.message
        : ru ? "Не удалось выполнить вход." : "Could not sign in.");
    } finally {
      setWorking(false);
    }
  }

  return <form onSubmit={submit} className="login-form">
    <label>{ru ? "Электронная почта" : "Email"}
      <input name="login" type="email" autoComplete="username" required maxLength={254} />
    </label>
    <label>{ru ? "Пароль" : "Password"}
      <input name="password" type="password" autoComplete="current-password" required maxLength={128} />
    </label>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary" type="submit" disabled={working}>{working ? (ru ? "Входим…" : "Signing in…") : (ru ? "Войти" : "Sign in")}</button>
    <a href={accountUrl}>{ru ? "Открыть личный кабинет" : "Open your account"}</a>
  </form>;
}
