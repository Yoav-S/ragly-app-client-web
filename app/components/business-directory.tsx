"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { LogoBadge } from "./business-logo";
import { BusinessPillView } from "./status-pill";
import { apiGet } from "@/lib/api";
import {
  clearAdminDirectoryFilters,
  readAdminDirectoryFilters,
  writeAdminDirectoryFilters,
  type OwnershipFilter,
  type StatusFilter,
} from "@/lib/admin-directory";
import { auth } from "@/lib/firebase";
import { errorMessage } from "@/lib/errors";
import { CATEGORIES, type Business, type BusinessCategory, type BusinessPage, type DirectoryFacets } from "@/lib/business";
import { useI18n } from "@/lib/i18n";

const PAGE_SIZE = 10;

type CachedPage = { items: Business[]; total: number; facets: DirectoryFacets };

const EMPTY_FACETS: DirectoryFacets = { status: {}, category: {}, ownership: {} };

function withCount(label: string, n: number | undefined) {
  return `${label} (${n ?? 0})`;
}

const directoryCache = new Map<string, CachedPage>();

export function BusinessDirectory({
  status,
  onStatusChange,
  query,
  onQueryChange,
  reloadKey,
  onResetFilters,
}: {
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  query: string;
  onQueryChange: (query: string) => void;
  reloadKey: number;
  onResetFilters: () => void;
}) {
  const { t } = useI18n();
  const [category, setCategory] = useState<BusinessCategory | "all">("all");
  const [ownership, setOwnership] = useState<OwnershipFilter>("all");
  const [page, setPage] = useState(1);
  const [filtersReady, setFiltersReady] = useState(false);
  const [items, setItems] = useState<Business[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<DirectoryFacets>(EMPTY_FACETS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [animate, setAnimate] = useState(false);
  const requestRef = useRef(0);
  const animateClearRef = useRef(0);
  const reloadRef = useRef(reloadKey);
  const skipPageReset = useRef(true);

  function cacheKey(nextPage: number) {
    return JSON.stringify({ status, category, ownership, q: query.trim(), page: nextPage, reloadKey });
  }

  async function loadPage(nextPage: number) {
    const user = auth.currentUser;
    if (!user) return;
    const key = cacheKey(nextPage);
    const hit = directoryCache.get(key);
    window.clearTimeout(animateClearRef.current);
    if (hit) {
      setItems(hit.items);
      setTotal(hit.total);
      setFacets(hit.facets);
      setLoading(false);
      setAnimate(false);
      setError("");
      return;
    }
    const requestId = ++requestRef.current;
    setAnimate(false);
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const params = new URLSearchParams({
        skip: String((nextPage - 1) * PAGE_SIZE),
        limit: String(PAGE_SIZE),
        sort: "name",
        ownership,
      });
      if (status !== "all") params.set("status", status);
      if (category !== "all") params.set("category", category);
      if (query.trim()) params.set("q", query.trim());
      const body = await apiGet<BusinessPage>(`/admin/businesses/page?${params}`, token);
      if (requestId !== requestRef.current) return;
      const nextFacets = body.facets ?? EMPTY_FACETS;
      directoryCache.set(key, { items: body.items, total: body.total, facets: nextFacets });
      setItems(body.items);
      setTotal(body.total);
      setFacets(nextFacets);
      setAnimate(true);
      setError("");
      animateClearRef.current = window.setTimeout(() => {
        if (requestId === requestRef.current) setAnimate(false);
      }, 750);
    } catch (err: unknown) {
      if (requestId === requestRef.current) setError(errorMessage(err, t));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }

  useLayoutEffect(() => {
    const saved = readAdminDirectoryFilters();
    setCategory(saved.category);
    setOwnership(saved.ownership);
    setPage(saved.page);
    setFiltersReady(true);
  }, []);

  useEffect(() => {
    if (!filtersReady) return;
    writeAdminDirectoryFilters({ status, category, ownership, query, page });
  }, [filtersReady, status, category, ownership, query, page]);

  useEffect(() => {
    if (!filtersReady) return;
    if (skipPageReset.current) {
      skipPageReset.current = false;
      return;
    }
    setPage(1);
  }, [filtersReady, status, category, ownership, query]);

  useEffect(() => {
    if (reloadRef.current === reloadKey) return;
    reloadRef.current = reloadKey;
    directoryCache.clear();
  }, [reloadKey]);

  useEffect(() => {
    return () => window.clearTimeout(animateClearRef.current);
  }, []);

  useEffect(() => {
    if (!filtersReady) return;
    const handle = window.setTimeout(() => {
      void loadPage(page);
    }, query.trim() ? 250 : 0);
    return () => window.clearTimeout(handle);
    // loadPage closes over the filters that this effect lists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersReady, status, category, ownership, query, page, reloadKey]);

  function resetFilters() {
    skipPageReset.current = true;
    clearAdminDirectoryFilters();
    setCategory("all");
    setOwnership("all");
    setPage(1);
    onResetFilters();
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mt-6">
      <div className="overflow-hidden rounded-[24px] border border-line bg-surface sm:rounded-[28px]">
        <div className="flex flex-col gap-3 px-4 py-4 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <label className="block w-full max-w-xs sm:w-52">
              <span className="text-xs font-medium text-muted">{t("admin.search")}</span>
              <input
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder={t("admin.search")}
                className="mt-1 h-10 w-full rounded-full border border-line bg-background px-4 text-sm text-foreground outline-none focus:border-brand"
              />
            </label>
            <div className="flex shrink-0 flex-wrap items-end justify-end gap-2">
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-foreground hover:border-brand"
              >
                {t("admin.reset_filters")}
              </button>
              <Pager page={page} pages={pageCount} disabled={loading} onPage={setPage} />
            </div>
          </div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-3">
            <Select label={t("business.category")} value={category} onChange={(value) => setCategory(value as BusinessCategory | "all")}>
              <option value="all">{withCount(t("admin.filter_all"), facets.category.all)}</option>
              {CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {withCount(t(`categories.${item}`), facets.category[item])}
                </option>
              ))}
            </Select>
            <Select label={t("admin.status_filter")} value={status} onChange={(value) => onStatusChange(value as StatusFilter)}>
              <option value="all">{withCount(t("admin.filter_all"), facets.status.all)}</option>
              <option value="published">{withCount(t("admin.published"), facets.status.published)}</option>
              <option value="pending_review">{withCount(t("admin.pending_review"), facets.status.pending_review)}</option>
              <option value="rejected">{withCount(t("admin.rejected"), facets.status.rejected)}</option>
              <option value="draft">{withCount(t("status.draft"), facets.status.draft)}</option>
              <option value="suspended">{withCount(t("admin.suspended"), facets.status.suspended)}</option>
            </Select>
            <Select label={t("admin.owner")} value={ownership} onChange={(value) => setOwnership(value as OwnershipFilter)}>
              <option value="all">{withCount(t("admin.filter_all"), facets.ownership.all)}</option>
              <option value="owned">{withCount(t("admin.owned"), facets.ownership.owned)}</option>
              <option value="unowned">{withCount(t("admin.not_owned"), facets.ownership.unowned)}</option>
            </Select>
          </div>
        </div>

        {error ? (
          <p className="px-4 pb-4 text-sm text-[#EF4444]" role="alert">
            {error}
          </p>
        ) : null}

        {loading && items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted">{t("loading")}</p>
        ) : items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted">{t("admin.directory_empty")}</p>
        ) : (
          <div className="px-3 pb-4 sm:px-6 sm:pb-5">
            <div className="mb-2 hidden px-4 text-xs font-medium text-muted lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_8.5rem_7rem] lg:gap-4">
              <p>{t("admin.column_business")}</p>
              <p>{t("admin.column_services")}</p>
              <p>{t("admin.column_status")}</p>
              <p>{t("admin.column_city")}</p>
            </div>
            <ul className={loading ? "grid gap-2 pointer-events-none opacity-50" : "grid gap-2"}>
              {items.map((business, index) => (
                <li
                  key={business.id}
                  className={animate ? "list-item-in" : undefined}
                  style={animate ? ({ "--item-delay": `${Math.min(index, 8) * 35}ms` } as CSSProperties) : undefined}
                >
                  <Link
                    href={`/admin/businesses/${business.id}`}
                    className="block rounded-2xl border border-line bg-surface px-3 py-3 hover:border-brand/40 hover:bg-[#F7F8FA] sm:px-4"
                  >
                    <div className="flex items-center gap-3 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_8.5rem_7rem] lg:gap-4">
                      <span className="flex min-w-0 flex-1 items-center gap-3">
                        <LogoBadge business={business} size="h-11 w-11" rounded="rounded-full" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-foreground">{business.name}</span>
                          <span className="mt-0.5 block truncate text-sm text-muted lg:hidden">{business.city || "—"}</span>
                        </span>
                      </span>
                      <span className="hidden min-w-0 lg:flex lg:flex-wrap lg:items-center lg:gap-1.5">
                        {business.categories.length ? (
                          business.categories.map((item) => (
                            <span key={item} className="inline-flex h-7 items-center rounded-full bg-[#F3F4F6] px-2.5 text-xs text-muted">
                              {t(`categories.${item}`)}
                            </span>
                          ))
                        ) : (
                          <span className="text-sm text-muted">{t("business.no_services_yet")}</span>
                        )}
                      </span>
                      <span className="shrink-0 whitespace-nowrap">
                        <BusinessPillView status={business.status} visible={business.visible !== false} />
                      </span>
                      <span className="hidden truncate text-sm text-muted lg:block">{business.city || "—"}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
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

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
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
