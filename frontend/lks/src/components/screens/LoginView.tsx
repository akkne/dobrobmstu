"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, MailCheck, Sparkles, UserPlus } from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PotokLogo } from "@/components/ui/PotokLogo";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PortalApiError } from "@/lib/api/client";
import { requestPasswordResetSso, resendVerificationSso } from "@/lib/api/sso";
import { mapApiErrorMessage, tr } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

type AuthTab = "signin" | "register" | "recovery";

export function LoginView() {
  const router = useRouter();
  const { lang, signInLive, registerLive, enterDemoMode } = usePortal();

  const [tab, setTab] = useState<AuthTab>("signin");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setSubmitting(true);
    try {
      await signInLive(email.trim(), password);
      router.push("/");
    } catch (err) {
      setError(
        err instanceof PortalApiError
          ? mapApiErrorMessage(err.code, lang, err.message)
          : tr(lang, "Сервер авторизации недоступен. Используйте деморежим.", "Auth service unavailable. Use Demo mode below."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setSubmitting(true);
    try {
      await registerLive(email.trim(), displayName.trim(), password);
      router.push("/");
    } catch (err) {
      setError(
        err instanceof PortalApiError
          ? mapApiErrorMessage(err.code, lang, err.message)
          : tr(lang, "Не удалось завершить регистрацию.", "Could not complete registration."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setSubmitting(true);
    try {
      await requestPasswordResetSso(email.trim(), lang);
      setInfo(
        tr(
          lang,
          "Если аккаунт существует, письмо для сброса пароля отправлено.",
          "If the account exists, a password reset email has been sent.",
        ),
      );
    } catch (err) {
      setError(
        err instanceof PortalApiError
          ? mapApiErrorMessage(err.code, lang, err.message)
          : tr(lang, "Не удалось отправить запрос.", "Could not submit reset request."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) return;
    setError("");
    setInfo("");
    setSubmitting(true);
    try {
      await resendVerificationSso(email.trim(), lang);
      setInfo(
        tr(
          lang,
          "Письмо для подтверждения email отправлено повторно.",
          "Verification email resent.",
        ),
      );
    } catch (err) {
      setError(
        err instanceof PortalApiError
          ? mapApiErrorMessage(err.code, lang, err.message)
          : tr(lang, "Не удалось отправить письмо.", "Could not resend verification email."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[460px] grid gap-4 py-6">
      <InteractiveCard
        rim
        dotGrid
        tilt={false}
        accent="blue"
        className="grid gap-4 bg-gradient-to-b from-glass-strong to-glass"
      >
        <div className="flex flex-col items-center text-center gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-[14px] bg-selected text-accent shadow-xs">
              <PotokLogo className="w-[24px] h-[20px] text-accent" />
            </span>
            <span className="text-[22px] font-bold tracking-[-0.03em] text-ink">
              {tr(lang, "поток.", "potok.")}
            </span>
          </div>
          <h1 className="text-[22px] font-bold text-ink">
            {tr(lang, "Вход в личный кабинет", "Sign in to Potok")}
          </h1>
          <p className="text-[13px] text-ink-muted">
            {tr(
              lang,
              "Единая учётная запись университета (SSO)",
              "Unified university account (SSO)",
            )}
          </p>
        </div>

        <div className="flex justify-center">
          <SegmentedControl<AuthTab>
            layoutId="login-auth-tab"
            ariaLabel={tr(lang, "Режим входа", "Authentication mode")}
            value={tab}
            onChange={(next) => {
              setTab(next);
              setError("");
              setInfo("");
            }}
            options={[
              { value: "signin", label: tr(lang, "Вход", "Sign in") },
              { value: "register", label: tr(lang, "Регистрация", "Register") },
              { value: "recovery", label: tr(lang, "Доступ", "Recovery") },
            ]}
          />
        </div>

        {tab === "signin" && (
          <form onSubmit={handleSignIn} className="grid gap-3">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@bmstu.ru"
                className="glass-inset rounded-[9px] px-3 py-2 text-[14px] text-ink"
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Пароль", "Password")}
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="glass-inset rounded-[9px] px-3 py-2 text-[14px] text-ink"
              />
            </label>
            {error && (
              <p role="alert" className="text-[13px] text-danger font-medium">
                {error}
              </p>
            )}
            <PrimaryPill type="submit" loading={submitting} className="w-full justify-center">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Войти", "Sign in")}</span>
            </PrimaryPill>
          </form>
        )}

        {tab === "register" && (
          <form onSubmit={handleRegister} className="grid gap-3">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Имя и фамилия", "Display name")}
              <input
                type="text"
                required
                maxLength={70}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={tr(lang, "Артём Соколов", "Artyom Sokolov")}
                className="glass-inset rounded-[9px] px-3 py-2 text-[14px] text-ink"
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@bmstu.ru"
                className="glass-inset rounded-[9px] px-3 py-2 text-[14px] text-ink"
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Пароль (от 8 символов)", "Password (min 8 chars)")}
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="glass-inset rounded-[9px] px-3 py-2 text-[14px] text-ink"
              />
            </label>
            {error && (
              <p role="alert" className="text-[13px] text-danger font-medium">
                {error}
              </p>
            )}
            <PrimaryPill type="submit" loading={submitting} className="w-full justify-center">
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Создать аккаунт", "Create account")}</span>
            </PrimaryPill>
          </form>
        )}

        {tab === "recovery" && (
          <form onSubmit={handleForgot} className="grid gap-3">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@bmstu.ru"
                className="glass-inset rounded-[9px] px-3 py-2 text-[14px] text-ink"
              />
            </label>
            {error && (
              <p role="alert" className="text-[13px] text-danger font-medium">
                {error}
              </p>
            )}
            {info && (
              <p role="status" className="text-[13px] text-success font-medium">
                {info}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <PrimaryPill type="submit" loading={submitting} className="flex-1 justify-center">
                {tr(lang, "Сбросить пароль", "Reset password")}
              </PrimaryPill>
              <GlassPill onClick={() => void handleResend()} disabled={!email.trim() || submitting}>
                <MailCheck className="h-4 w-4" aria-hidden="true" />
                <span>{tr(lang, "Подтвердить email", "Resend verification")}</span>
              </GlassPill>
            </div>
          </form>
        )}
      </InteractiveCard>

      <InteractiveCard accent="teal" tilt={false} className="grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <strong className="flex items-center gap-2 text-[14px] text-ink">
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Автономный деморежим", "Offline demo mode")}</span>
          </strong>
          <Chip neutral>{tr(lang, "Без входа", "Local")}</Chip>
        </div>
        <p className="text-[13px] text-ink-muted">
          {tr(
            lang,
            "Можно изучить расписание, планировщик, заметки и заявки с локальными демоданными.",
            "Explore timetable, workload planner, notes and requests locally without backend sign-in.",
          )}
        </p>
        <GlassPill
          onClick={() => {
            enterDemoMode();
            router.push("/");
          }}
          className="w-full justify-center"
        >
          {tr(lang, "Открыть деморежим", "Enter Demo mode")}
        </GlassPill>
      </InteractiveCard>
    </div>
  );
}
