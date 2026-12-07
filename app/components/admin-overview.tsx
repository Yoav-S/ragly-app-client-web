"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { apiGet, ApiError } from "@/lib/api";
import type { AdminOverview as OverviewData } from "@/lib/admin-overview";
import type { AdminTab } from "./admin-shell";
import { auth } from "@/lib/firebase";
import { errorMessage } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";

function stamp(value: string | null | undefined, locale: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatCount(value: number, locale: string): string {
  return value.toLocaleString(locale);
}

export function AdminOverviewPanel({ onTab }: { onTab: (tab: AdminTab) => void }) {
  const { t, locale } = useI18n();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const user = auth.currentUser;
      if (!user) return;
      setLoading(true);
      try {
        const row = await apiGet<OverviewData>("/admin/overview", await user.getIdToken());
        if (!cancelled) {
          setData(row);
          setError("");
        }
      } catch (err: unknown) {
        if (!cancelled) {
          if (err instanceof ApiError && err.status === 404) {
            setError(t("admin.overview_api_missing"));
          } else {
            setError(errorMessage(err, t));
          }
          setData(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  return (
    <section>
      <h1 className="text-2xl font-medium leading-tight text-foreground sm:text-[32px]">
        {t("admin.tab_overview")}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">{t("admin.overview_body")}</p>

      {error ? (
        <p className="mt-8 text-sm text-[#EF4444]" role="alert">
          {error}
        </p>
      ) : null}
      {loading && !data ? <p className="mt-8 text-sm text-muted">{t("loading")}</p> : null}

      {data ? (
        <div className="mt-6 grid gap-6">
          <section className="grid gap-3">
            <SectionTitle
              title={t("admin.overview_attention")}
              hint={t("admin.overview_attention_hint")}
            />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <ActionStat
                label={t("admin.overview_pending_businesses")}
                value={data.attention.businesses_pending}
                locale={locale}
                tone={data.attention.businesses_pending > 0 ? "warn" : "ok"}
                onClick={() => onTab("businesses")}
              />
              <ActionStat
                label={t("admin.overview_pending_branches")}
                value={data.attention.branches_pending}
                locale={locale}
                tone={data.attention.branches_pending > 0 ? "warn" : "ok"}
                onClick={() => onTab("businesses")}
              />
              <ActionStat
                label={t("admin.overview_reports_7d")}
                value={data.attention.review_reports_7d}
                locale={locale}
                tone={data.attention.review_reports_7d > 0 ? "warn" : "ok"}
              />
              <ActionStat
                label={t("admin.overview_invites_pending")}
                value={data.attention.invitations_pending}
                locale={locale}
                onClick={() => onTab("businesses")}
              />
            </div>
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title={t("admin.overview_queue")} empty={!data.queue.length} emptyText={t("admin.overview_queue_empty")}>
              <ul className="grid gap-2">
                {data.queue.map((item) => (
                  <li key={`${item.business_id}-${item.kind}-${item.waiting_since ?? ""}`}>
                    <Link
                      href={`/admin/businesses/${item.business_id}`}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3 hover:border-brand/40 hover:bg-[#F7F8FA]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-foreground">{item.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted">
                          {item.kind === "business"
                            ? t("admin.overview_queue_business")
                            : t("admin.overview_queue_branch")}
                          {item.city ? ` · ${item.city}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {stamp(item.waiting_since, locale)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel
              title={t("admin.overview_reports")}
              empty={!data.recent_reports.length}
              emptyText={t("admin.overview_reports_empty")}
            >
              <ul className="grid gap-2">
                {data.recent_reports.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/admin/businesses/${item.business_id}`}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3 hover:border-brand/40 hover:bg-[#F7F8FA]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-foreground">{item.business_name}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted">{item.reason}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted">{stamp(item.created_at, locale)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <section className="grid gap-3">
            <SectionTitle
              title={t("admin.overview_people")}
              hint={t("admin.overview_people_hint")}
              actionLabel={t("admin.tab_users")}
              onAction={() => onTab("users")}
            />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <MetricCard label={t("admin.overview_users_total")} value={data.people.users_total} locale={locale} />
              <MetricCard label={t("admin.overview_users_new_7d")} value={data.people.users_new_7d} locale={locale} />
              <MetricCard label={t("admin.overview_users_active_7d")} value={data.people.users_active_7d} locale={locale} />
              <MetricCard label={t("admin.overview_users_pets")} value={data.people.users_with_pets} locale={locale} />
              <MetricCard label={t("admin.overview_pets_total")} value={data.people.pets_total} locale={locale} />
              <MetricCard label={t("admin.overview_users_premium")} value={data.people.users_premium} locale={locale} />
            </div>
          </section>

          <section className="grid gap-3">
            <SectionTitle
              title={t("admin.overview_directory")}
              hint={t("admin.overview_directory_hint")}
              actionLabel={t("admin.tab_businesses")}
              onAction={() => onTab("businesses")}
            />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard label={t("admin.overview_biz_total")} value={data.directory.businesses_total} locale={locale} />
              <MetricCard label={t("admin.overview_biz_published")} value={data.directory.businesses_published} locale={locale} />
              <MetricCard label={t("admin.overview_branches_published")} value={data.directory.branches_published} locale={locale} />
              <MetricCard
                label={t("admin.overview_unowned")}
                value={data.directory.unowned_published}
                locale={locale}
                tone={data.directory.unowned_published > 0 ? "warn" : undefined}
              />
              <MetricCard label={t("admin.overview_biz_draft")} value={data.directory.businesses_draft} locale={locale} />
              <MetricCard label={t("admin.overview_biz_rejected")} value={data.directory.businesses_rejected} locale={locale} />
              <MetricCard label={t("admin.overview_biz_suspended")} value={data.directory.businesses_suspended} locale={locale} />
            </div>
          </section>

          <section className="grid gap-3">
            <SectionTitle
              title={t("admin.overview_engagement", { days: data.engagement.days })}
              hint={t("admin.overview_engagement_hint")}
              actionLabel={t("admin.tab_analytics")}
              onAction={() => onTab("analytics")}
            />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard label={t("dashboard.analytics_impressions")} value={data.engagement.impressions} locale={locale} />
              <MetricCard label={t("dashboard.analytics_views")} value={data.engagement.views} locale={locale} />
              <MetricCard label={t("dashboard.analytics_calls")} value={data.engagement.calls} locale={locale} />
              <MetricCard label={t("dashboard.analytics_directions")} value={data.engagement.directions} locale={locale} />
              <MetricCard label={t("dashboard.analytics_website")} value={data.engagement.website} locale={locale} />
              <MetricCard label={t("admin.overview_reviews_total")} value={data.engagement.reviews_total} locale={locale} />
              <MetricCard label={t("admin.overview_reviews_7d")} value={data.engagement.reviews_7d} locale={locale} />
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}

function SectionTitle({
  title,
  hint,
  actionLabel,
  onAction,
}: {
  title: string;
  hint: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-medium text-foreground">{title}</h2>
        <p className="mt-1 text-sm text-muted">{hint}</p>
      </div>
      {actionLabel && onAction ? (
        <button type="button" onClick={onAction} className="text-sm font-medium text-brand hover:underline">
          {actionLabel} →
        </button>
      ) : null}
    </div>
  );
}

function ActionStat({
  label,
  value,
  locale,
  tone,
  onClick,
}: {
  label: string;
  value: number;
  locale: string;
  tone?: "warn" | "ok";
  onClick?: () => void;
}) {
  const className =
    tone === "warn"
      ? "rounded-[20px] border border-[#F59E0B]/40 bg-[#FFFBEB] px-5 py-5 text-start sm:rounded-[24px] sm:px-6 sm:py-6"
      : "rounded-[20px] border border-line bg-surface px-5 py-5 text-start sm:rounded-[24px] sm:px-6 sm:py-6";
  const inner = (
    <>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 text-3xl font-medium leading-none text-foreground sm:mt-3 sm:text-[40px]">
        {formatCount(value, locale)}
      </p>
    </>
  );
  if (!onClick) {
    return <div className={className}>{inner}</div>;
  }
  return (
    <button type="button" onClick={onClick} className={`${className} hover:border-brand`}>
      {inner}
    </button>
  );
}

function MetricCard({
  label,
  value,
  locale,
  tone,
}: {
  label: string;
  value: number;
  locale: string;
  tone?: "warn";
}) {
  return (
    <div
      className={
        tone === "warn"
          ? "rounded-[20px] border border-[#F59E0B]/40 bg-[#FFFBEB] px-5 py-5 sm:rounded-[24px] sm:px-6"
          : "rounded-[20px] border border-line bg-surface px-5 py-5 sm:rounded-[24px] sm:px-6"
      }
    >
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 text-2xl font-medium leading-none text-foreground sm:text-3xl">
        {formatCount(value, locale)}
      </p>
    </div>
  );
}

function Panel({
  title,
  empty,
  emptyText,
  children,
}: {
  title: string;
  empty: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-[24px] border border-line bg-surface p-4 sm:rounded-[28px] sm:p-6">
      <h3 className="text-sm font-medium text-foreground">{title}</h3>
      <div className="mt-4">
        {empty ? <p className="text-sm text-muted">{emptyText}</p> : children}
      </div>
    </div>
  );
}
