"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Card, inputClass } from "./form-controls";
import { apiGet } from "@/lib/api";
import type {
  AnalyticsDirectoryItem,
  AnalyticsSlice,
  Branch,
  ListingAnalytics,
} from "@/lib/business";
import { auth } from "@/lib/firebase";
import { useI18n } from "@/lib/i18n";

type BranchChoice = { id: string; address: string; city: string };
type RangeDays = 1 | 7 | 30 | 365;
type ReportTab = "overview" | "businesses" | "activity";

const PAGE_SIZE = 10;
const RANGE_OPTIONS: RangeDays[] = [1, 7, 30, 365];

function branchLabel(branch: BranchChoice): string {
  const line = [branch.address, branch.city].filter(Boolean).join(", ");
  return line || branch.id;
}

function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function hourRange(hour: number): string {
  return `${hourLabel(hour)}–${hourLabel((hour + 1) % 24)}`;
}

function formatDay(date: string, locale: string): string {
  const parts = date.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) return date;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day).toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
  });
}

function formatMonth(key: string, locale: string): string {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return new Date(year, month - 1, 1).toLocaleDateString(locale, {
    month: "short",
    year: "numeric",
  });
}

function byMonthFromDays(
  days: { date: string; views: number }[],
): { key: string; views: number }[] {
  const buckets = new Map<string, number>();
  for (const row of days) {
    const key = row.date.slice(0, 7);
    if (key.length !== 7) continue;
    buckets.set(key, (buckets.get(key) ?? 0) + row.views);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, views]) => ({ key, views }));
}

function RangeSelect({
  days,
  onDays,
}: {
  days: RangeDays;
  onDays: (value: RangeDays) => void;
}) {
  const { t } = useI18n();
  return (
    <label className="block shrink-0">
      <span className="sr-only">{t("dashboard.analytics_range")}</span>
      <select
        value={days}
        onChange={(event) => onDays(Number(event.target.value) as RangeDays)}
        className="h-10 w-full min-w-[7.5rem] rounded-2xl border border-line bg-surface px-3 text-sm font-medium text-foreground outline-none transition-colors focus:border-brand sm:w-auto"
      >
        {RANGE_OPTIONS.map((value) => (
          <option key={value} value={value}>
            {t(`dashboard.analytics_range_${value}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

function SearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  return (
    <label className="block w-full max-w-[12.5rem] shrink-0 sm:w-[12.5rem]">
      <span className="sr-only">{t("admin.analytics_search")}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} mt-0 h-10`}
        placeholder={t("admin.analytics_search_hint")}
      />
    </label>
  );
}

function ReportToolbar({
  tab,
  onTab,
  showBusinesses,
  query,
  onQuery,
  days,
  onDays,
}: {
  tab: ReportTab;
  onTab: (value: ReportTab) => void;
  showBusinesses: boolean;
  query?: string;
  onQuery?: (value: string) => void;
  days?: RangeDays;
  onDays?: (value: RangeDays) => void;
}) {
  const { t } = useI18n();
  const items: { id: ReportTab; label: string; hidden?: boolean }[] = [
    { id: "overview", label: t("admin.analytics_tab_overview") },
    { id: "businesses", label: t("admin.analytics_tab_businesses"), hidden: !showBusinesses },
    { id: "activity", label: t("admin.analytics_tab_activity") },
  ];
  const visible = items.filter((item) => !item.hidden);

  return (
    <div className="flex flex-col gap-3 border-b border-line pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <nav
        className="flex min-w-0 flex-1 flex-wrap gap-1"
        aria-label={t("admin.analytics_tabs")}
      >
        {visible.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTab(item.id)}
              className={`h-10 shrink-0 rounded-xl px-3 text-sm font-medium transition-colors ${
                active
                  ? "bg-brand text-white"
                  : "text-muted hover:bg-[#EEF3F2] hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {onQuery ? <SearchField value={query ?? ""} onChange={onQuery} /> : null}
        {onDays && days != null ? <RangeSelect days={days} onDays={onDays} /> : null}
      </div>
    </div>
  );
}

export function AnalyticsPanel({
  businessId,
  branches,
  days: daysProp,
  onDays,
}: {
  businessId: string;
  branches: BranchChoice[];
  days?: RangeDays;
  onDays?: (value: RangeDays) => void;
}) {
  const { t, locale } = useI18n();
  const many = branches.length > 1;
  const [locationId, setLocationId] = useState(many ? "" : (branches[0]?.id ?? ""));
  const [innerDays, setInnerDays] = useState<RangeDays>(30);
  const days = daysProp ?? innerDays;
  const setDays = onDays ?? setInnerDays;
  const [data, setData] = useState<ListingAnalytics | null>(null);
  const [loadedDays, setLoadedDays] = useState<RangeDays>(days);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<ReportTab>("overview");
  const dataRef = useRef(data);
  const loadedDaysRef = useRef(loadedDays);
  dataRef.current = data;
  loadedDaysRef.current = loadedDays;

  useEffect(() => {
    if (!locationId) return;
    if (!branches.some((branch) => branch.id === locationId)) {
      setLocationId(many ? "" : (branches[0]?.id ?? ""));
    }
  }, [branches, locationId, many]);

  useEffect(() => {
    if (!businessId || (!locationId && !branches.length)) {
      setData(null);
      setError("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    if (dataRef.current && days !== loadedDaysRef.current) setError("");
    void (async () => {
      const user = auth.currentUser;
      if (!user) return;
      try {
        const query = new URLSearchParams({ days: String(days) });
        if (locationId) query.set("location_id", locationId);
        const row = await apiGet<ListingAnalytics>(
          `/businesses/${businessId}/analytics?${query.toString()}`,
          await user.getIdToken(),
        );
        if (!cancelled) {
          setData(row);
          setLoadedDays(days);
          setError("");
        }
      } catch {
        if (!cancelled) {
          if (dataRef.current) {
            if (days !== loadedDaysRef.current) setDays(loadedDaysRef.current);
            setError(t("dashboard.analytics_keep_last"));
          } else {
            setError(t("dashboard.analytics_error"));
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId, locationId, days, branches.length, setDays, t]);

  if (!branches.length) {
    return (
      <Card className="mt-6">
        <p className="text-sm leading-6 text-muted">{t("dashboard.analytics_no_branches")}</p>
      </Card>
    );
  }

  return (
    <section className="mt-6 grid gap-4">
      {many ? (
        <Card>
          <label className="block max-w-md">
            <span className="text-sm font-medium text-foreground">{t("dashboard.analytics_branch")}</span>
            <select
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              className={inputClass}
            >
              <option value="">{t("dashboard.analytics_all_branches")}</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branchLabel(branch)}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-3 text-xs leading-5 text-muted">{t("dashboard.analytics_privacy")}</p>
        </Card>
      ) : (
        <p className="text-sm text-muted">{t("dashboard.analytics_privacy")}</p>
      )}

      <AnalyticsReport
        data={data}
        loading={loading}
        error={error}
        locale={locale}
        tab={tab}
        onTab={setTab}
        days={days}
        onDays={onDays ? undefined : setDays}
        onSelectBranch={many ? setLocationId : undefined}
        showBusinesses={false}
      />
    </section>
  );
}

export function AdminAnalytics() {
  const { t, locale } = useI18n();
  const [directory, setDirectory] = useState<AnalyticsDirectoryItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [businessId, setBusinessId] = useState("");
  const [days, setDays] = useState<RangeDays>(30);
  const [loadedDays, setLoadedDays] = useState<RangeDays>(30);
  const [tab, setTab] = useState<ReportTab>("overview");
  const [overview, setOverview] = useState<ListingAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [directoryError, setDirectoryError] = useState("");
  const overviewRef = useRef(overview);
  const loadedDaysRef = useRef(loadedDays);
  overviewRef.current = overview;
  loadedDaysRef.current = loadedDays;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const user = auth.currentUser;
      if (!user) return;
      try {
        const rows = await apiGet<AnalyticsDirectoryItem[]>(
          "/admin/analytics/directory",
          await user.getIdToken(),
        );
        if (!cancelled) {
          setDirectory(rows);
          setDirectoryError("");
        }
      } catch {
        if (!cancelled) setDirectoryError(t("dashboard.analytics_error"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    if (overviewRef.current && days !== loadedDaysRef.current) setError("");
    void (async () => {
      const user = auth.currentUser;
      if (!user) return;
      try {
        const row = await apiGet<ListingAnalytics>(
          `/admin/analytics/overview?days=${days}`,
          await user.getIdToken(),
        );
        if (!cancelled) {
          setOverview(row);
          setLoadedDays(days);
          setError("");
        }
      } catch {
        if (!cancelled) {
          if (overviewRef.current) {
            if (days !== loadedDaysRef.current) setDays(loadedDaysRef.current);
            setError(t("dashboard.analytics_keep_last"));
          } else {
            setError(t("dashboard.analytics_error"));
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [days, t]);

  const filtered = useMemo(() => {
    const rows = directory ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => row.name.toLowerCase().includes(needle));
  }, [directory, query]);

  const selected = directory?.find((row) => row.id === businessId) ?? null;

  useEffect(() => {
    if (!businessId) return;
    if (selected) return;
    setBusinessId("");
  }, [businessId, selected]);

  useEffect(() => {
    setTab("overview");
  }, [businessId]);

  return (
    <section>
      <h1 className="text-2xl font-medium leading-none text-foreground sm:text-[32px]">
        {t("admin.tab_analytics")}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">{t("admin.analytics_body")}</p>
      {directory === null && !directoryError ? (
        <p className="mt-8 text-sm text-muted">{t("loading")}</p>
      ) : directoryError && !directory?.length ? (
        <p className="mt-8 text-sm text-[#EF4444]" role="alert">
          {directoryError}
        </p>
      ) : directory?.length ? (
        selected ? (
          <div className="mt-6 grid gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <button
                  type="button"
                  onClick={() => setBusinessId("")}
                  className="text-sm font-medium text-brand"
                >
                  ← {t("admin.analytics_back_all")}
                </button>
                <h2 className="mt-2 text-xl font-medium text-foreground">{selected.name}</h2>
              </div>
              <RangeSelect days={days} onDays={setDays} />
            </div>
            <AnalyticsPanel
              businessId={selected.id}
              branches={selected.locations}
              days={days}
              onDays={setDays}
            />
          </div>
        ) : (
          <div className="mt-6 grid gap-4">
            <AnalyticsReport
              data={overview}
              loading={loading}
              error={error}
              locale={locale}
              tab={tab}
              onTab={setTab}
              query={query}
              onQuery={setQuery}
              days={days}
              onDays={setDays}
              onSelectBusiness={setBusinessId}
              businessesTitle={t("admin.analytics_by_business")}
              searchFilter={query}
              showBusinesses
            />
            {!businessId && filtered.length === 0 ? (
              <p className="text-sm text-muted">{t("admin.analytics_none")}</p>
            ) : null}
          </div>
        )
      ) : (
        <p className="mt-8 rounded-3xl border border-line bg-surface px-6 py-20 text-center text-sm text-muted">
          {t("admin.analytics_empty")}
        </p>
      )}
    </section>
  );
}

function AnalyticsReport({
  data,
  loading,
  error,
  locale,
  tab,
  onTab,
  query,
  onQuery,
  days,
  onDays,
  onSelectBranch,
  onSelectBusiness,
  businessesTitle,
  searchFilter,
  showBusinesses,
}: {
  data: ListingAnalytics | null;
  loading: boolean;
  error: string;
  locale: string;
  tab: ReportTab;
  onTab: (value: ReportTab) => void;
  query?: string;
  onQuery?: (value: string) => void;
  days?: RangeDays;
  onDays?: (value: RangeDays) => void;
  onSelectBranch?: (id: string) => void;
  onSelectBusiness?: (id: string) => void;
  businessesTitle?: string;
  searchFilter?: string;
  showBusinesses: boolean;
}) {
  const { t } = useI18n();
  const businessRows = useMemo(() => {
    const rows = data?.businesses ?? [];
    const needle = searchFilter?.trim().toLowerCase() ?? "";
    if (!needle) return rows;
    return rows.filter((row) => row.name.toLowerCase().includes(needle));
  }, [data?.businesses, searchFilter]);

  if (loading && !data) {
    return <p className="text-sm text-muted">{t("loading")}</p>;
  }
  if (!data) {
    if (!error) return null;
    return (
      <p className="text-sm text-[#EF4444]" role="alert">
        {error}
      </p>
    );
  }

  const activeTab =
    tab === "businesses" && (!showBusinesses || !data.businesses.length) ? "overview" : tab;
  const monthRows = byMonthFromDays(data.by_day);
  const dayTotal = data.by_day.reduce((sum, row) => sum + row.views, 0);
  const hourTotal = data.by_hour.reduce((sum, row) => sum + row.views, 0);

  return (
    <>
      <ReportToolbar
        tab={activeTab}
        onTab={onTab}
        showBusinesses={showBusinesses && data.businesses.length > 0}
        query={query}
        onQuery={onQuery}
        days={days}
        onDays={onDays}
      />
      {error ? (
        <p className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]" role="alert">
          {error}
        </p>
      ) : null}

      {activeTab === "overview" ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={t("dashboard.analytics_impressions")} value={data.totals.impressions} locale={locale} />
          <Stat label={t("dashboard.analytics_views")} value={data.totals.views} locale={locale} />
          <Stat label={t("dashboard.analytics_visitors")} value={data.totals.unique_visitors} locale={locale} />
          <Stat label={t("dashboard.analytics_calls")} value={data.totals.calls} locale={locale} />
          <Stat label={t("dashboard.analytics_directions")} value={data.totals.directions} locale={locale} />
          <Stat label={t("dashboard.analytics_website")} value={data.totals.website} locale={locale} />
          <Stat label={t("dashboard.analytics_instagram")} value={data.totals.instagram} locale={locale} />
        </div>
      ) : null}

      {activeTab === "businesses" ? (
        <SliceTable
          title={businessesTitle ?? t("admin.analytics_by_business")}
          column={t("admin.analytics_business")}
          rows={businessRows}
          locale={locale}
          onSelect={onSelectBusiness}
          paginate
        />
      ) : null}

      {activeTab === "activity" ? (
        <div className="grid gap-4">
          {data.branches.length > 1 || (data.scope === "business" && data.branches.length > 0) ? (
            <SliceTable
              title={t("dashboard.analytics_by_branch")}
              column={t("dashboard.analytics_branch")}
              rows={data.branches}
              locale={locale}
              onSelect={onSelectBranch}
              paginate
            />
          ) : null}

          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard
              title={t("dashboard.analytics_busy")}
              hint={t("admin.analytics_busy_hint")}
              totalLabel={t("dashboard.analytics_views")}
              total={data.busy_hours.reduce((sum, row) => sum + row.views, 0)}
              locale={locale}
            >
              {data.busy_hours.length ? (
                <ul className="grid gap-3">
                  {data.busy_hours.map((slot) => (
                    <li key={slot.hour} className="grid gap-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="font-medium text-foreground">{hourRange(slot.hour)}</span>
                        <span className="tabular-nums text-muted">
                          {slot.views.toLocaleString(locale)} · {Math.round(slot.share * 100)}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#EEF3F2]">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${Math.max(4, Math.round(slot.share * 100))}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyChart message={t("dashboard.analytics_busy_empty")} />
              )}
            </ChartCard>

            <ChartCard
              title={t("dashboard.analytics_by_hour")}
              hint={t("admin.analytics_hour_hint")}
              totalLabel={t("dashboard.analytics_views")}
              total={hourTotal}
              locale={locale}
            >
              <MetricBars
                items={data.by_hour.map((row) => ({
                  key: String(row.hour),
                  label: hourLabel(row.hour),
                  value: row.views,
                  highlight: data.busy_hours.some((slot) => slot.hour === row.hour),
                }))}
                locale={locale}
                empty={t("dashboard.analytics_empty")}
                maxVisible={12}
              />
            </ChartCard>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard
              title={t("dashboard.analytics_by_day")}
              hint={t("admin.analytics_day_hint")}
              totalLabel={t("dashboard.analytics_views")}
              total={dayTotal}
              locale={locale}
            >
              <MetricBars
                items={data.by_day.map((row) => ({
                  key: row.date,
                  label: formatDay(row.date, locale),
                  value: row.views,
                }))}
                locale={locale}
                empty={t("dashboard.analytics_empty")}
                reverse
              />
            </ChartCard>

            <ChartCard
              title={t("dashboard.analytics_by_month")}
              hint={t("admin.analytics_month_hint")}
              totalLabel={t("dashboard.analytics_views")}
              total={monthRows.reduce((sum, row) => sum + row.views, 0)}
              locale={locale}
            >
              <MetricBars
                items={monthRows.map((row) => ({
                  key: row.key,
                  label: formatMonth(row.key, locale),
                  value: row.views,
                }))}
                locale={locale}
                empty={t("dashboard.analytics_empty")}
              />
            </ChartCard>
          </div>
        </div>
      ) : null}
    </>
  );
}

function ChartCard({
  title,
  hint,
  total,
  totalLabel,
  locale,
  children,
}: {
  title: string;
  hint: string;
  total: number;
  totalLabel: string;
  locale: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-foreground">{title}</h3>
          <p className="mt-1 text-xs text-muted">{hint}</p>
        </div>
        <div className="rounded-2xl bg-[#EEF3F2] px-3 py-2 text-end">
          <p className="text-[11px] uppercase tracking-wide text-muted">{totalLabel}</p>
          <p className="mt-0.5 text-lg font-medium tabular-nums leading-none text-foreground">
            {total.toLocaleString(locale)}
          </p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
      {message}
    </div>
  );
}

function MetricBars({
  items,
  locale,
  empty,
  reverse,
  maxVisible,
}: {
  items: { key: string; label: string; value: number; highlight?: boolean }[];
  locale: string;
  empty: string;
  reverse?: boolean;
  maxVisible?: number;
}) {
  const { t } = useI18n();
  const max = Math.max(0, ...items.map((item) => item.value));
  if (!max) {
    return <EmptyChart message={empty} />;
  }

  const ranked = [...items].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const base = reverse ? [...items].reverse() : items;
  const withData = base.filter((item) => item.value > 0);
  const source = withData.length ? withData : base;
  const visible =
    maxVisible && source.length > maxVisible ? ranked.slice(0, maxVisible) : source;
  const hidden = Math.max(0, source.length - visible.length);

  return (
    <div className="grid max-h-80 gap-2.5 overflow-y-auto pe-1">
      {visible.map((item) => {
        const width = Math.max(6, Math.round((item.value / max) * 100));
        return (
          <div
            key={item.key}
            className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[5.5rem_minmax(0,1fr)_3.5rem]"
          >
            <span className="truncate text-xs font-medium text-foreground sm:text-sm">{item.label}</span>
            <div className="h-2.5 overflow-hidden rounded-full bg-[#EEF3F2]">
              <div
                className={`h-full rounded-full ${item.highlight ? "bg-brand" : "bg-[#7EB6AB]"}`}
                style={{ width: `${width}%` }}
              />
            </div>
            <span className="text-end text-xs tabular-nums text-foreground sm:text-sm">
              {item.value.toLocaleString(locale)}
            </span>
          </div>
        );
      })}
      {hidden > 0 ? (
        <p className="pt-1 text-xs text-muted">
          {t("admin.analytics_more_hours", { count: hidden })}
        </p>
      ) : null}
    </div>
  );
}

function SliceTable({
  title,
  column,
  rows,
  locale,
  onSelect,
  paginate,
}: {
  title: string;
  column: string;
  rows: AnalyticsSlice[];
  locale: string;
  onSelect?: (id: string) => void;
  paginate?: boolean;
}) {
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));

  useEffect(() => {
    setPage(1);
  }, [rows]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const visible = paginate
    ? rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    : rows;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        {paginate && rows.length > PAGE_SIZE ? (
          <Pager page={page} pages={pageCount} onPage={setPage} />
        ) : null}
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[44rem] text-start text-sm">
          <thead>
            <tr className="text-muted">
              <th className="pb-2 pe-4 text-start font-medium">{column}</th>
              <th className="pb-2 pe-4 text-start font-medium">{t("dashboard.analytics_impressions")}</th>
              <th className="pb-2 pe-4 text-start font-medium">{t("dashboard.analytics_views")}</th>
              <th className="pb-2 pe-4 text-start font-medium">{t("dashboard.analytics_visitors")}</th>
              <th className="pb-2 pe-4 text-start font-medium">{t("dashboard.analytics_calls")}</th>
              <th className="pb-2 pe-4 text-start font-medium">{t("dashboard.analytics_directions")}</th>
              <th className="pb-2 pe-4 text-start font-medium">{t("dashboard.analytics_website")}</th>
              <th className="pb-2 text-start font-medium">{t("dashboard.analytics_instagram")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="py-2 pe-4 text-start">
                  {onSelect ? (
                    <button
                      type="button"
                      onClick={() => onSelect(row.id)}
                      className="text-start font-medium text-foreground hover:text-brand"
                    >
                      {row.name}
                    </button>
                  ) : (
                    <span className="font-medium text-foreground">{row.name}</span>
                  )}
                </td>
                <MetricCell value={row.totals.impressions} locale={locale} />
                <MetricCell value={row.totals.views} locale={locale} />
                <MetricCell value={row.totals.unique_visitors} locale={locale} />
                <MetricCell value={row.totals.calls} locale={locale} />
                <MetricCell value={row.totals.directions} locale={locale} />
                <MetricCell value={row.totals.website} locale={locale} />
                <MetricCell value={row.totals.instagram} locale={locale} last />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paginate && rows.length > PAGE_SIZE ? (
        <div className="mt-4 flex justify-end border-t border-line pt-4">
          <Pager page={page} pages={pageCount} onPage={setPage} />
        </div>
      ) : null}
    </Card>
  );
}

function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex shrink-0 items-center justify-end gap-2">
      <p className="text-sm text-muted" aria-live="polite">
        {t("admin.page_short", { page, pages })}
      </p>
      <button
        type="button"
        aria-label={t("admin.prev_page")}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-foreground hover:border-brand disabled:cursor-not-allowed disabled:text-muted"
      >
        ‹
      </button>
      <button
        type="button"
        aria-label={t("admin.next_page")}
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-foreground hover:border-brand disabled:cursor-not-allowed disabled:text-muted"
      >
        ›
      </button>
    </div>
  );
}

function MetricCell({
  value,
  locale,
  last,
}: {
  value: number;
  locale: string;
  last?: boolean;
}) {
  return (
    <td className={`py-2 text-start tabular-nums text-foreground ${last ? "" : "pe-4"}`}>
      {value.toLocaleString(locale)}
    </td>
  );
}

function Stat({ label, value, locale }: { label: string; value: number; locale: string }) {
  return (
    <Card>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 text-3xl font-medium leading-none text-foreground">{value.toLocaleString(locale)}</p>
    </Card>
  );
}

export function analyticsBranches(branches: Branch[]): BranchChoice[] {
  return branches.map((branch) => ({
    id: branch.id,
    address: branch.address,
    city: branch.city,
  }));
}
