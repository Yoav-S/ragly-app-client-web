"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { apiGet } from "@/lib/api";
import type {
  AdminUser,
  AdminUserCounts,
  AdminUserPage,
  AdminUserProvider,
  AdminUserSegment,
  AdminUserSort,
} from "@/lib/admin-users";
import { auth } from "@/lib/firebase";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";

const PAGE_SIZE = 10;
const EMPTY_COUNTS: AdminUserCounts = {
  total: 0,
  with_pets: 0,
  on_team: 0,
  premium: 0,
  unverified: 0,
};

function stamp(value: string | null | undefined, locale: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function initials(name: string | null, email: string): string {
  const source = (name || email || "?").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export function AdminUsers() {
  const { t, locale } = useI18n();
  const [counts, setCounts] = useState<AdminUserCounts>(EMPTY_COUNTS);
  const [items, setItems] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<AdminUserSegment>("all");
  const [provider, setProvider] = useState<AdminUserProvider>("all");
  const [sort, setSort] = useState<AdminUserSort>("recent");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const user = auth.currentUser;
      if (!user) return;
      try {
        const row = await apiGet<AdminUserCounts>("/admin/users/summary", await user.getIdToken());
        if (!cancelled) setCounts(row);
      } catch {
        /* list load surfaces the real error */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setPage(1);
  }, [query, segment, provider, sort]);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestRef.current;
    const handle = window.setTimeout(() => {
      void (async () => {
        const user = auth.currentUser;
        if (!user) return;
        setLoading(true);
        try {
          const params = new URLSearchParams({
            skip: String((page - 1) * PAGE_SIZE),
            limit: String(PAGE_SIZE),
            segment,
            provider,
            sort,
          });
          if (query.trim()) params.set("q", query.trim());
          const body = await apiGet<AdminUserPage>(
            `/admin/users/page?${params.toString()}`,
            await user.getIdToken(),
          );
          if (cancelled || requestId !== requestRef.current) return;
          setItems(body.items);
          setTotal(body.total);
          setError("");
        } catch (err: unknown) {
          if (!cancelled && requestId === requestRef.current) {
            if (err instanceof ApiError && err.status === 404) {
              setError(t("admin.users_api_missing"));
            } else {
              setError(errorMessage(err, t));
            }
          }
        } finally {
          if (!cancelled && requestId === requestRef.current) setLoading(false);
        }
      })();
    }, query.trim() ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [page, query, segment, provider, sort, t]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const stats = useMemo(
    () => [
      { id: "all" as const, label: t("admin.users_stat_total"), value: counts.total },
      { id: "pets" as const, label: t("admin.users_stat_pets"), value: counts.with_pets },
      { id: "team" as const, label: t("admin.users_stat_team"), value: counts.on_team },
      { id: "premium" as const, label: t("admin.users_stat_premium"), value: counts.premium },
    ],
    [counts, t],
  );

  return (
    <section>
      <h1 className="text-2xl font-medium leading-none text-foreground sm:text-[32px]">
        {t("admin.tab_users")}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">{t("admin.users_body")}</p>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => (
          <button
            key={stat.id}
            type="button"
            onClick={() => setSegment(stat.id)}
            className={
              segment === stat.id
                ? "rounded-[20px] border border-brand bg-surface px-5 py-5 text-start sm:rounded-[24px] sm:px-6 sm:py-6"
                : "rounded-[20px] border border-line bg-surface px-5 py-5 text-start hover:border-brand sm:rounded-[24px] sm:px-6 sm:py-6"
            }
          >
            <p className="text-sm text-muted">{stat.label}</p>
            <p className="mt-2 text-3xl font-medium leading-none text-foreground sm:mt-3 sm:text-[40px]">
              {stat.value}
            </p>
          </button>
        ))}
      </div>

      <div className="mt-6 overflow-hidden rounded-[24px] border border-line bg-surface sm:rounded-[28px]">
        <div className="flex flex-col gap-3 px-4 py-4 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <label className="block w-full max-w-xs sm:w-56">
              <span className="text-xs font-medium text-muted">{t("admin.users_search")}</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("admin.users_search_hint")}
                className="mt-1 h-10 w-full rounded-full border border-line bg-background px-4 text-sm text-foreground outline-none focus:border-brand"
              />
            </label>
            <div className="flex shrink-0 flex-wrap items-end justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSegment("all");
                  setProvider("all");
                  setSort("recent");
                  setPage(1);
                }}
                className="inline-flex h-10 items-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-foreground hover:border-brand"
              >
                {t("admin.reset_filters")}
              </button>
              <Pager page={page} pages={pageCount} disabled={loading} onPage={setPage} />
            </div>
          </div>

          <div className="grid min-w-0 gap-3 sm:grid-cols-3">
            <Select
              label={t("admin.users_filter_segment")}
              value={segment}
              onChange={(value) => setSegment(value as AdminUserSegment)}
            >
              <option value="all">{t("admin.filter_all")}</option>
              <option value="pets">{t("admin.users_filter_pets")}</option>
              <option value="team">{t("admin.users_filter_team")}</option>
              <option value="premium">{t("admin.users_filter_premium")}</option>
              <option value="unverified">{t("admin.users_filter_unverified")}</option>
              <option value="admins">{t("admin.users_filter_admins")}</option>
            </Select>
            <Select
              label={t("admin.users_filter_provider")}
              value={provider}
              onChange={(value) => setProvider(value as AdminUserProvider)}
            >
              <option value="all">{t("admin.filter_all")}</option>
              <option value="email">{t("admin.users_provider_email")}</option>
              <option value="google">{t("admin.users_provider_google")}</option>
            </Select>
            <Select
              label={t("admin.users_sort")}
              value={sort}
              onChange={(value) => setSort(value as AdminUserSort)}
            >
              <option value="recent">{t("admin.users_sort_recent")}</option>
              <option value="created">{t("admin.users_sort_created")}</option>
              <option value="name">{t("admin.users_sort_name")}</option>
            </Select>
          </div>
        </div>

        {error ? (
          <p className="px-4 pb-4 text-sm text-[#EF4444]" role="alert">
            {error}
          </p>
        ) : loading && items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted">{t("loading")}</p>
        ) : items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted">{t("admin.users_empty")}</p>
        ) : (
          <div className="px-3 pb-4 sm:px-6 sm:pb-5">
            <div className="mb-2 hidden px-4 text-xs font-medium text-muted lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7rem_7rem_8rem] lg:gap-4">
              <p>{t("admin.users_column_user")}</p>
              <p>{t("admin.users_column_activity")}</p>
              <p>{t("admin.users_column_pets")}</p>
              <p>{t("admin.users_column_plan")}</p>
              <p>{t("admin.users_column_joined")}</p>
            </div>
            <ul className={loading ? "grid gap-2 pointer-events-none opacity-50" : "grid gap-2"}>
              {items.map((user) => (
                <UserRow key={user.id} user={user} locale={locale} />
              ))}
            </ul>
            {pageCount > 1 ? (
              <div className="mt-4 flex justify-end border-t border-line pt-4">
                <Pager page={page} pages={pageCount} disabled={loading} onPage={setPage} />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

function UserRow({ user, locale }: { user: AdminUser; locale: string }) {
  const { t } = useI18n();
  const displayName = user.name?.trim() || user.email;
  const teamLabel = user.memberships.length
    ? user.memberships.length === 1
      ? user.memberships[0].business_name
      : t("admin.users_team_count", { count: user.memberships.length })
    : t("admin.users_no_team");
  const firstBusiness = user.memberships[0];

  return (
    <li className="rounded-2xl border border-line bg-surface px-3 py-3 sm:px-4">
      <div className="flex items-start gap-3 lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7rem_7rem_8rem] lg:items-center lg:gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={user.name} email={user.email} photoUrl={user.photo_url} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-medium text-foreground">{displayName}</p>
              {user.is_ragly_admin ? (
                <span className="inline-flex h-6 items-center rounded-full bg-[#111827] px-2 text-[11px] font-medium text-white">
                  {t("admin.users_badge_admin")}
                </span>
              ) : null}
              {!user.email_verified && user.auth_provider === "email" ? (
                <span className="inline-flex h-6 items-center rounded-full bg-[#FEF3C7] px-2 text-[11px] font-medium text-[#92400E]">
                  {t("admin.users_badge_unverified")}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-sm text-muted">{user.email}</p>
            <p className="mt-1 text-xs text-muted lg:hidden">
              {t(`admin.users_provider_${user.auth_provider}`)}
              {user.phone ? ` · ${user.phone}` : ""}
            </p>
          </div>
        </div>

        <div className="hidden min-w-0 lg:block">
          <p className="truncate text-sm text-foreground">
            {user.last_login_at
              ? t("admin.users_last_seen", { date: stamp(user.last_login_at, locale) })
              : t("admin.users_never_signed_in")}
          </p>
          <p className="mt-0.5 truncate text-xs text-muted">
            {t(`admin.users_provider_${user.auth_provider}`)}
            {user.phone ? ` · ${user.phone}` : ""}
          </p>
        </div>

        <div className="hidden lg:block">
          <p className="text-sm tabular-nums text-foreground">{user.pet_count}</p>
          {firstBusiness ? (
            <Link
              href={`/admin/businesses/${firstBusiness.business_id}`}
              className="mt-0.5 block truncate text-xs text-brand hover:underline"
            >
              {teamLabel}
            </Link>
          ) : (
            <p className="mt-0.5 truncate text-xs text-muted">{teamLabel}</p>
          )}
        </div>

        <div className="hidden lg:block">
          <PlanPill plan={user.plan} />
        </div>

        <div className="hidden lg:block">
          <p className="text-sm text-muted">{stamp(user.created_at, locale)}</p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 lg:hidden">
          <PlanPill plan={user.plan} />
          <span className="inline-flex h-7 items-center rounded-full bg-[#F3F4F6] px-2.5 text-xs text-muted">
            {t("admin.users_pets_count", { count: user.pet_count })}
          </span>
          <span className="text-xs text-muted">{stamp(user.created_at, locale)}</span>
        </div>
      </div>
    </li>
  );
}

function Avatar({
  name,
  email,
  photoUrl,
}: {
  name: string | null;
  email: string;
  photoUrl: string | null;
}) {
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt=""
        className="h-11 w-11 shrink-0 rounded-full object-cover"
      />
    );
  }
  return (
    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EEF3F2] text-sm font-medium text-brand">
      {initials(name, email)}
    </span>
  );
}

function PlanPill({ plan }: { plan: "free" | "premium" }) {
  const { t } = useI18n();
  return (
    <span
      className={
        plan === "premium"
          ? "inline-flex h-7 items-center rounded-full bg-brand/10 px-2.5 text-xs font-medium text-brand"
          : "inline-flex h-7 items-center rounded-full bg-[#F3F4F6] px-2.5 text-xs font-medium text-muted"
      }
    >
      {t(`admin.users_plan_${plan}`)}
    </span>
  );
}

function Pager({
  page,
  pages,
  disabled,
  onPage,
}: {
  page: number;
  pages: number;
  disabled?: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex shrink-0 items-center justify-end gap-2">
      <p className="text-sm text-muted" aria-live="polite">
        {t("admin.page_short", { page, pages })}
      </p>
      <IconButton label={t("admin.prev_page")} disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>
        <Chevron direction="left" />
      </IconButton>
      <IconButton label={t("admin.next_page")} disabled={disabled || page >= pages} onClick={() => onPage(page + 1)}>
        <Chevron direction="right" />
      </IconButton>
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-foreground hover:border-brand disabled:cursor-not-allowed disabled:text-muted disabled:hover:border-line"
    >
      {children}
    </button>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current stroke-2">
      {direction === "left" ? (
        <path d="M14.5 6.5 9 12l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M9.5 6.5 15 12l-5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="block text-xs text-muted">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 h-10 w-full rounded-full border border-line bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
      >
        {children}
      </select>
    </label>
  );
}
