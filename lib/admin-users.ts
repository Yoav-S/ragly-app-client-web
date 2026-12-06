export type AdminUserSegment = "all" | "pets" | "team" | "premium" | "unverified" | "admins";
export type AdminUserProvider = "all" | "email" | "google";
export type AdminUserSort = "recent" | "created" | "name";

export type AdminUserMembership = {
  business_id: string;
  business_name: string;
  role: string;
};

export type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  photo_url: string | null;
  auth_provider: "email" | "google";
  email_verified: boolean;
  created_at: string;
  last_login_at: string | null;
  plan: "free" | "premium";
  is_ragly_admin: boolean;
  pet_count: number;
  memberships: AdminUserMembership[];
};

export type AdminUserCounts = {
  total: number;
  with_pets: number;
  on_team: number;
  premium: number;
  unverified: number;
};

export type AdminUserPage = {
  items: AdminUser[];
  total: number;
  has_more: boolean;
};
