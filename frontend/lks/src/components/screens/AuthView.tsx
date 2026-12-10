"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { emptyStudentProfile, StudentProfileFields, studentProfileComplete } from "@/components/shared/StudentProfileFields";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { BurmalstuLogo } from "@/components/ui/BurmalstuLogo";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PortalApiError } from "@/lib/api/client";
import {
  confirmEmailSso,
  registerSso,
  resendVerificationSso,
} from "@/lib/api/sso";
import { authDestination } from "@/lib/auth-navigation";
import { BRAND_NAME, mapApiErrorMessage, tr, word } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

type AuthMode = "signin" | "register" | "recovery" | "confirm";

const PasswordRecovery = dynamic(() => import("./PasswordRecovery").then((module) => module.PasswordRecovery), { ssr: false });

const fieldClass = "glass-inset rounded-[10px] px-3 py-2.5 text-[14px] text-ink";

export function AuthView() {
  const router = useRouter();
  const params = useSearchParams();
  const { lang, signInLive, enterDemoMode } = usePortal();

  const [mode, setMode] = useState<AuthMode>(() => {
    const requested = params.get("mode");
    return requested === "register" || requested === "confirm" || requested === "recovery"
      ? requested
      : "signin";
  });
  const [email, setEmail] = useState("");
  const [detailsStep, setDetailsStep] = useState(false);
  const [role, setRole] = useState<"student" | "teacher" | null>(null);
  const [teacherName, setTeacherName] = useState("");
  const [studentProfile, setStudentProfile] = useState(emptyStudentProfile);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<{ code: string; fallback?: string } | null>(null);
  const [status, setStatus] = useState<"passwordReset" | "resent" | "confirmed" | "accountCreated" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (detailsStep) titleRef.current?.focus();
  }, [detailsStep]);

  function showMode(next: AuthMode) {
    const url = new URL(location.href);
    url.searchParams.set("mode", next);
    if (next !== "recovery") url.searchParams.delete("support");
    history.replaceState(history.state, "", url);
    setMode(next);
    setDetailsStep(false);
  }

  function switchMode(next: AuthMode) {
    if (submittingRef.current || submitting) return;
    showMode(next);
    setPassword("");
    setToken("");
    setError(null);
    setStatus(null);
  }

  function showError(err: unknown) {
    if (err instanceof PortalApiError) {
      setError({ code: err.code, fallback: err.message });
    } else {
      setError({ code: "upstream_unavailable" });
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || submitting) return;
    if (mode === "register" && !detailsStep) {
      setError(null);
      setDetailsStep(true);
      return;
    }
    if (mode === "register" && (!role || (role === "student"
      ? !studentProfileComplete(studentProfile)
      : !teacherName.trim()))) {
      setError({ code: "invalid_input" });
      return;
    }
    submittingRef.current = true;
    setError(null);
    setStatus(null);
    setSubmitting(true);
    let navigating = false;
    try {
      if (mode === "register") {
        await registerSso(email.trim(), password, role === "teacher"
          ? { role, displayName: teacherName.trim() }
          : { role: "student", studentProfile }, lang);
        // If automatic sign-in fails, the account can already be used to sign in again.
        showMode("signin");
        setStatus("accountCreated");
      }
      if (mode === "confirm") {
        await confirmEmailSso(token.trim(), lang);
        setToken("");
        showMode("signin");
        setStatus("confirmed");
      }
      const user = await signInLive(email.trim(), password);
      if (!user) return;
      navigating = true;
      location.replace(authDestination(location.origin, location.hash, user.role));
    } catch (err) {
      if (err instanceof PortalApiError && err.code === "email_unconfirmed") {
        showMode("confirm");
        setStatus(null);
      } else {
        showError(err);
      }
    } finally {
      if (!navigating) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }

  async function resend() {
    if (submittingRef.current || submitting || !email.trim()) return;
    submittingRef.current = true;
    setError(null);
    setStatus(null);
    setSubmitting(true);
    try {
      await resendVerificationSso(email.trim(), lang);
      setStatus("resent");
    } catch (err) {
      showError(err);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const title = {
    signin: tr(lang, "Вход в Burmalstu", "Sign in to Burmalstu"),
    register: detailsStep
      ? tr(lang, "Роль и данные профиля", "Role and profile details")
      : tr(lang, "Регистрация в Burmalstu", "Register for Burmalstu"),
    recovery: tr(lang, "Восстановление доступа", "Recover access"),
    confirm: tr(lang, "Подтвердите email", "Verify your email"),
  }[mode];
  const action = {
    signin: submitting ? tr(lang, "Вход…", "Signing in…") : tr(lang, "Войти", "Sign in"),
    register: submitting
      ? tr(lang, "Создание…", "Creating…")
      : detailsStep ? tr(lang, "Создать аккаунт", "Create account") : tr(lang, "Продолжить", "Continue"),
    recovery: "",
    confirm: submitting
      ? tr(lang, "Проверка…", "Verifying…")
      : tr(lang, "Подтвердить и войти", "Verify and sign in"),
  }[mode];
  const messages = {
    passwordReset: tr(lang, "Пароль обновлён. Войдите с новым паролем.", "Password updated. Sign in with your new password."),
    resent: tr(lang, "Запрошен новый код подтверждения.", "A new verification code was requested."),
    confirmed: tr(lang, "Email подтверждён. Войдите в аккаунт.", "Email verified. You can now sign in."),
    accountCreated: tr(lang, "Аккаунт создан. Войдите, чтобы продолжить.", "Account created. Sign in to continue."),
  };
  const errorMessage = error
    ? error.code === "invalid_token"
      ? tr(lang, "Код неверный или истёк. Запросите новый код.", "The code is invalid or has expired. Request a new one.")
      : mapApiErrorMessage(error.code, lang, error.fallback)
    : "";

  return (
    <InteractiveCard
      rim
      dotGrid
      tilt={false}
      accent="blue"
      className="mx-auto w-full max-w-[440px] grid gap-5 bg-gradient-to-b from-glass-strong to-glass"
    >
      <div className="grid justify-items-center gap-2 text-center">
        <div className="flex items-center gap-2.5 text-[22px] font-bold tracking-[-0.035em] text-ink">
          <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-selected text-accent shadow-xs">
            <BurmalstuLogo className="w-[22px] h-[19px] text-accent" />
          </span>
          {word(lang, BRAND_NAME)}
        </div>
        <h1 ref={titleRef} tabIndex={-1} className="text-[22px] font-bold text-ink">{title}</h1>
        {mode === "register" && (
          <p className="text-[13px] text-ink-muted">
            {detailsStep ? tr(lang, "Шаг 2 из 2", "Step 2 of 2") : tr(lang, "Шаг 1 из 2", "Step 1 of 2")}
          </p>
        )}
        {mode === "confirm" && (
          <p className="text-[13px] text-ink-muted">
            {tr(lang, "Введите код из письма о подтверждении регистрации.", "Enter the code from your verification email.")}
          </p>
        )}
      </div>

      {mode === "recovery" ? (
        <PasswordRecovery lang={lang} fieldClass={fieldClass} onReset={() => {
          switchMode("signin");
          setStatus("passwordReset");
        }} />
      ) : (
        <form onSubmit={submit} noValidate={detailsStep} aria-busy={submitting} className="grid gap-3">
          {detailsStep ? (
            <>
              <fieldset disabled={submitting} className="grid gap-1 text-[13px] text-ink-secondary">
                <legend className="mb-1">{tr(lang, "Роль", "Role")}</legend>
                {(["teacher", "student"] as const).map((value) => (
                  <label key={value} className="glass-inset flex min-h-9 items-center gap-2 rounded-[10px] px-3 py-1.5">
                    <input type="radio" name="role" required checked={role === value} value={value}
                      onChange={() => { setRole(value); setError(null); }} className="accent-accent" />
                    {value === "teacher" ? tr(lang, "Преподаватель", "Teacher") : tr(lang, "Студент", "Student")}
                  </label>
                ))}
              </fieldset>
              {role === "student" && (
                <StudentProfileFields lang={lang} value={studentProfile} disabled={submitting}
                  groupErrorId={error?.code === "study_group_not_found" ? "auth-error" : undefined}
                  onChange={(value) => { setStudentProfile(value); setError(null); }} />
              )}
              {role === "teacher" && (
                <label className="grid gap-1 text-[13px] text-ink-secondary">
                  {tr(lang, "ФИО", "Full name")}
                  <input name="displayName" autoComplete="name" required maxLength={100} disabled={submitting}
                    value={teacherName} onChange={(event) => { setTeacherName(event.target.value); setError(null); }}
                    className={fieldClass} />
                </label>
              )}
            </>
          ) : (
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              Email
              <input
                type="email"
                name="email"
                autoComplete="username"
                required
                maxLength={254}
                disabled={submitting}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "auth-error" : undefined}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={fieldClass}
              />
            </label>
          )}
          {mode === "confirm" && (
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Код подтверждения", "Verification code")}
              <input
                name="code"
                autoComplete="one-time-code"
                required
                disabled={submitting}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "auth-error" : undefined}
                value={token}
                onChange={(event) => setToken(event.target.value)}
                className={fieldClass}
              />
            </label>
          )}
          {!detailsStep && (
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Пароль", "Password")}
              <input
                type="password"
                name="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                required
                minLength={mode === "register" ? 12 : undefined}
                maxLength={128}
                disabled={submitting}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "auth-error" : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={fieldClass}
              />
              {mode === "register" && (
                <span className="text-ink-muted">{tr(lang, "От 12 символов", "At least 12 characters")}</span>
              )}
            </label>
          )}
          {status && <p role="status" className="text-[13px] text-success">{messages[status]}</p>}
          {error && (
            <p id="auth-error" role="alert" aria-live="assertive" className="text-[13px] text-danger">
              {errorMessage}
            </p>
          )}
          <PrimaryPill type="submit" loading={submitting} className="w-full justify-center">
            {action}
          </PrimaryPill>
          {detailsStep && (
            <GlassPill disabled={submitting} className="justify-center"
              onClick={() => { setDetailsStep(false); setError(null); }}>
              {tr(lang, "Назад", "Back")}
            </GlassPill>
          )}
          {mode === "confirm" && (
            <GlassPill onClick={() => void resend()} disabled={!email.trim() || submitting} className="justify-center">
              {tr(lang, "Отправить код повторно", "Resend verification code")}
            </GlassPill>
          )}
        </form>
      )}

      <div className="grid justify-items-center gap-3 border-t border-hairline pt-4">
        {mode !== "confirm" && !detailsStep && (
          <div className="grid justify-items-center gap-2">
            <SegmentedControl<AuthMode>
              layoutId="auth-mode"
              ariaLabel={tr(lang, "Режим входа", "Authentication mode")}
              value={mode}
              onChange={switchMode}
              options={[
                { value: "signin", label: tr(lang, "Вход", "Sign in") },
                { value: "register", label: tr(lang, "Регистрация", "Register") },
              ]}
            />
            <button
              type="button"
              disabled={submitting}
              aria-pressed={mode === "recovery"}
              onClick={() => switchMode("recovery")}
              className={`min-h-8 rounded-full px-3 text-[13px] font-semibold transition-colors cursor-pointer ${
                mode === "recovery"
                  ? "bg-selected text-accent-text shadow-xs"
                  : "text-accent-text hover:underline"
              }`}
            >
              {tr(lang, "Забыли пароль", "Forgot password")}
            </button>
          </div>
        )}
        {mode === "confirm" && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => switchMode("signin")}
            className="min-h-8 text-[13px] font-semibold text-accent-text hover:underline cursor-pointer"
          >
            {tr(lang, "Вернуться ко входу", "Back to sign in")}
          </button>
        )}
        <button
          type="button"
          disabled={submitting}
          onClick={() => { enterDemoMode(); router.push("/"); }}
          className="min-h-8 text-[13px] text-ink-muted hover:underline cursor-pointer"
        >
          {tr(lang, "Деморежим портала", "Portal demo mode")}
        </button>
      </div>
    </InteractiveCard>
  );
}
