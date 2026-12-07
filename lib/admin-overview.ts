export type AdminOverviewAttention = {
  businesses_pending: number;
  branches_pending: number;
  review_reports_7d: number;
  invitations_pending: number;
};

export type AdminOverviewPeople = {
  users_total: number;
  users_new_7d: number;
  users_active_7d: number;
  users_with_pets: number;
  users_premium: number;
  pets_total: number;
};

export type AdminOverviewDirectory = {
  businesses_total: number;
  businesses_published: number;
  businesses_draft: number;
  businesses_rejected: number;
  businesses_suspended: number;
  branches_published: number;
  unowned_published: number;
};

export type AdminOverviewEngagement = {
  days: number;
  impressions: number;
  views: number;
  calls: number;
  directions: number;
  website: number;
  reviews_total: number;
  reviews_7d: number;
};

export type AdminOverviewQueueItem = {
  business_id: string;
  name: string;
  kind: "business" | "branch";
  city: string;
  waiting_since: string | null;
};

export type AdminOverviewReportItem = {
  id: string;
  business_id: string;
  business_name: string;
  reason: string;
  created_at: string;
};

export type AdminOverview = {
  generated_at: string;
  attention: AdminOverviewAttention;
  people: AdminOverviewPeople;
  directory: AdminOverviewDirectory;
  engagement: AdminOverviewEngagement;
  queue: AdminOverviewQueueItem[];
  recent_reports: AdminOverviewReportItem[];
};
