"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { CalendarPlus, RefreshCw, ShieldCheck, UserPlus } from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { PortalApiError } from "@/lib/api/client";
import { createAdminUser, listAdminUsers, updateAdminUserAccess } from "@/lib/api/sso";
import { openAuth } from "@/lib/auth-navigation";
import { DEMO_ROLES, mapApiErrorMessage, tr, word } from "@/lib/i18n/dictionaries";
import { SsoRoleSchema, type SsoRole, type SsoUser } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

export function AdminView({ embedded = false }: { embedded?: boolean }) {
  const { lang, authMode, ssoUser, effectiveRole, bookings, setRole, announce } = usePortal();

  const [users, setUsers] = useState<SsoUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [newRole, setNewRole] = useState<SsoRole>("student");
  const [leadGroupId, setLeadGroupId] = useState("");
  const [leadGroups, setLeadGroups] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);

  const loadUsers = useCallback(async () => {
    if (authMode !== "live" || !ssoUser || effectiveRole !== "admin") return;
    setLoading(true);
    setLoadError("");
    try {
      const list = await listAdminUsers(lang);
      setUsers(list);
    } catch (err) {
      setLoadError(
        err instanceof PortalApiError
          ? mapApiErrorMessage(err.code, lang, err.message)
          : tr(lang, "Не удалось загрузить пользователей SSO.", "Could not load SSO users."),
      );
    } finally {
      setLoading(false);
    }
  }, [authMode, ssoUser, effectiveRole, lang]);

  useEffect(() => {
    if (authMode !== "live" || !ssoUser || effectiveRole !== "admin") return;
    let active = true;
    void listAdminUsers(lang)
      .then((list) => {
        if (active) {
          setUsers(list);
          setLoadError("");
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof PortalApiError
            ? mapApiErrorMessage(err.code, lang, err.message)
            : tr(lang, "Не удалось загрузить пользователей SSO.", "Could not load SSO users."),
        );
      });
    return () => {
      active = false;
    };
  }, [authMode, ssoUser, effectiveRole, lang]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await createAdminUser(
        { email: email.trim(), displayName: displayName.trim(), password, role: newRole,
          leadGroupId: newRole === "lead" ? leadGroupId.trim() : undefined },
        lang,
      );
      setUsers((prev) => [created, ...prev]);
      setEmail("");
      setDisplayName("");
      setPassword("");
      announce(tr(lang, "Пользователь создан", "User created"));
    } catch (err) {
      announce(
        err instanceof PortalApiError
          ? mapApiErrorMessage(err.code, lang, err.message)
          : tr(lang, "Не удалось создать пользователя.", "Failed to create user."),
      );
    } finally {
      setCreating(false);
    }
  };

  const handlePatch = async (userId: string, patch: { role?: SsoRole; disabled?: boolean; leadGroupId?: string }) => {
    try {
      const updated = await updateAdminUserAccess(userId, patch, lang);
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      announce(tr(lang, "Права обновлены", "User access updated"));
    } catch (err) {
      announce(
        err instanceof PortalApiError
          ? mapApiErrorMessage(err.code, lang, err.message)
          : tr(lang, "Не удалось обновить права.", "Could not update user."),
      );
    }
  };

  const pendingBookingsCount = bookings.filter((b) => b.status === "pending").length;
  const roleOptions = SsoRoleSchema.options.map((role) => (
    <option key={role} value={role}>{word(lang, DEMO_ROLES[role])}</option>
  ));

  return (
    <div className="grid gap-5">
      {!embedded && <PageHeader
        title={tr(lang, "Администрирование", "Administration")}
        subtitle={tr(
          lang,
          "Учётные записи Burmalstu SSO, роли доступа и очередь аудиторных заявок",
          "Burmalstu SSO user accounts, access roles and classroom booking queue",
        )}
        actions={
          <Link href="/requests" className="btn-glass-pill">
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            <span>
              {tr(lang, `Очередь заявок (${pendingBookingsCount})`, `Requests queue (${pendingBookingsCount})`)}
            </span>
          </Link>
        }
      />}

      {effectiveRole !== "admin" ? (
        <InteractiveCard rim dotGrid tilt={false} accent="amber" className="grid gap-3 max-w-[600px]">
          <div className="flex items-center gap-2 font-semibold text-ink">
            <ShieldCheck className="h-5 w-5 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Требуются права администратора", "Administrator access required")}</span>
          </div>
          <p className="text-[14px] text-ink-muted">
            {tr(
              lang,
              "Управление пользователями и подтверждение бронирований доступны с ролью Администратор.",
              "User management and booking approval require the Administrator role.",
            )}
          </p>
          {authMode === "demo" && (
            <div className="flex flex-wrap gap-2">
              <PrimaryPill onClick={() => openAuth()}>
                {tr(lang, "Войти через SSO", "Sign in via SSO")}
              </PrimaryPill>
              <GlassPill onClick={() => setRole("admin")}>
                {tr(lang, "Включить демороль «Администратор»", "Switch to Administrator demo role")}
              </GlassPill>
            </div>
          )}
        </InteractiveCard>
      ) : authMode !== "live" || !ssoUser ? (
        <InteractiveCard rim dotGrid tilt={false} accent="violet" className="grid gap-3 max-w-[680px]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold text-ink">
              {tr(lang, "Режим администратора (Демо)", "Administrator mode (Demo)")}
            </h2>
            <Chip neutral>{tr(lang, "Офлайн", "Offline")}</Chip>
          </div>
          <p className="text-[14px] text-ink-muted">
            {tr(
              lang,
              "Управление пользователями SSO (/api/v1/admin/users) активно при подключённом сервере авторизации. В деморежиме вы можете подтверждать и отклонять заявки на аудитории и пересдачи.",
              "SSO user directory management (/api/v1/admin/users) requires an active live SSO session. In demo mode you can approve/reject classroom and retake requests.",
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/requests" className="btn-primary-pill">
              {tr(lang, "Открыть очередь заявок", "Open requests queue")}
            </Link>
            <GlassPill onClick={() => openAuth()}>
              {tr(lang, "Войти через SSO", "Sign in via SSO")}
            </GlassPill>
          </div>
        </InteractiveCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4 items-start">
          <InteractiveCard rim dotGrid tilt={false} accent="blue" className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-semibold text-ink">
                {tr(lang, "Пользователи SSO", "SSO Users")}
              </h2>
              <GlassPill onClick={() => void loadUsers()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{tr(lang, "Обновить", "Refresh")}</span>
              </GlassPill>
            </div>

            {loadError && (
              <StateBlock
                variant="error"
                message={loadError}
                retryLabel={tr(lang, "Обновить", "Refresh")}
                onRetry={() => void loadUsers()}
              />
            )}

            <div className="grid divide-y divide-hairline">
              {users.map((u) => (
                <div key={u.id} className="grid gap-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block truncate text-[14px] text-ink">{u.displayName}</strong>
                      <span className="block truncate text-[12px] text-ink-muted">{u.email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Chip neutral={u.disabled}>
                        {u.disabled ? tr(lang, "Отключён", "Disabled") : word(lang, DEMO_ROLES[u.role])}
                      </Chip>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={tr(lang, `Роль для ${u.email}`, `Role for ${u.email}`)}
                      value={u.role}
                      onChange={(e) => {
                        const role = SsoRoleSchema.parse(e.target.value);
                        if (role === "lead" && !leadGroups[u.id]?.trim()) {
                          setLoadError(tr(lang, "Сначала укажите группу старосты.", "Enter the representative’s group first."));
                          return;
                        }
                        void handlePatch(u.id, { role, leadGroupId: role === "lead" ? leadGroups[u.id].trim() : undefined });
                      }}
                      className="glass-inset rounded-[8px] px-2.5 py-1 text-[13px] text-ink"
                    >
                      {roleOptions}
                    </select>
                    <input
                      aria-label={tr(lang, "Группа старосты", "Representative group")}
                      placeholder={tr(lang, "Группа старосты", "Representative group")}
                      className="glass-inset rounded-[8px] px-2.5 py-1 text-[13px]"
                      value={leadGroups[u.id] ?? u.leadGroupId ?? ""}
                      maxLength={128}
                      onChange={(e) => setLeadGroups((prev) => ({ ...prev, [u.id]: e.target.value }))}
                    />
                    {u.role === "lead" && <GlassPill
                      onClick={() => void handlePatch(u.id, { leadGroupId: leadGroups[u.id]?.trim() || u.leadGroupId || undefined })}
                    >{tr(lang, "Сохранить группу", "Save group")}</GlassPill>}
                    <DangerPill
                      onClick={() => void handlePatch(u.id, { disabled: !u.disabled })}
                      className="!min-h-[30px] !px-3 !text-[12px]"
                    >
                      {u.disabled ? tr(lang, "Включить", "Enable") : tr(lang, "Отключить", "Disable")}
                    </DangerPill>
                  </div>
                </div>
              ))}
            </div>
          </InteractiveCard>

          <InteractiveCard rim dotGrid tilt={false} accent="emerald" className="grid gap-3">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink">
              <UserPlus className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Создать пользователя", "Create user")}</span>
            </h2>
            <form onSubmit={handleCreate} className="grid gap-2.5">
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Имя", "Display name")}
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                />
              </label>
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                />
              </label>
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Пароль", "Password")}
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                />
              </label>
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Роль", "Role")}
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as SsoRole)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                >
                  {roleOptions}
                </select>
              </label>
              {newRole === "lead" && <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Группа старосты", "Representative group")}
                <input required value={leadGroupId} maxLength={128} onChange={(e) => setLeadGroupId(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px]" />
              </label>}
              <div>
                <PrimaryPill type="submit" loading={creating}>
                  {tr(lang, "Добавить пользователя", "Add user")}
                </PrimaryPill>
              </div>
            </form>
          </InteractiveCard>
        </div>
      )}
    </div>
  );
}
