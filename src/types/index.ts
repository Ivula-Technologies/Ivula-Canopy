export type UserRole = 'super_admin' | 'org_admin' | 'org_leader' | 'member'
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'incomplete'
export type MemberStatus = 'active' | 'inactive' | 'pending'
export type EventStatus = 'upcoming' | 'active' | 'completed' | 'cancelled'
export type AttendanceMethod = 'admin' | 'qr' | 'self'

export interface Organization {
  id: string
  name: string
  slug: string
  description?: string
  logo_url?: string
  website?: string
  phone?: string
  address?: string
  /** IANA time zone, e.g. America/Chicago. Added by migration 011. */
  timezone?: string | null
  stripe_customer_id?: string
  stripe_subscription_id?: string
  stripe_price_id?: string
  subscription_status: SubscriptionStatus
  trial_ends_at?: string
  current_period_end?: string
  created_at: string
  updated_at: string
}

export interface Profile {
  id: string
  organization_id?: string
  email: string
  full_name?: string
  phone?: string
  avatar_url?: string
  role: UserRole
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Member {
  id: string
  organization_id: string
  profile_id?: string
  first_name: string
  last_name: string
  email?: string
  phone?: string
  date_of_birth?: string
  gender?: string
  address?: string
  join_date: string
  status: MemberStatus
  notes?: string
  custom_fields?: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface Team {
  id: string
  organization_id: string
  name: string
  description?: string
  team_type: string
  leader_id?: string
  parent_team_id?: string
  color?: string
  is_active: boolean
  created_at: string
  updated_at: string
  leader?: Member
  member_count?: number
}

export interface TeamMembership {
  id: string
  team_id: string
  member_id: string
  role: string
  joined_at: string
  member?: Member
  team?: Team
}

export interface Event {
  id: string
  organization_id: string
  team_id?: string
  title: string
  description?: string
  event_type: string
  location?: string
  budget?: number | null
  starts_at: string
  ends_at?: string
  checkin_token: string
  checkin_enabled: boolean
  status: EventStatus
  created_by?: string
  created_at: string
  updated_at: string
  team?: Team
  attendance_count?: number
}

export interface Attendance {
  id: string
  event_id: string
  member_id: string
  organization_id: string
  checked_in_at: string
  method: AttendanceMethod
  hours?: number | null
  notes?: string
  member?: Member
  event?: Event
}

export interface Donor {
  id: string
  organization_id: string
  member_id?: string | null
  first_name: string
  last_name: string
  email?: string | null
  phone?: string | null
  address?: string | null
  notes?: string | null
  is_anonymous: boolean
  created_at: string
  updated_at: string
  member?: Pick<Member, 'first_name' | 'last_name'> | null
  total_donated?: number
  donation_count?: number
}

export interface Donation {
  id: string
  organization_id: string
  donor_id?: string | null
  amount: number
  currency: string
  donated_at: string
  method: string
  campaign?: string | null
  notes?: string | null
  is_anonymous: boolean
  receipt_number?: string | null
  created_at: string
  updated_at: string
  donor?: Pick<Donor, 'id' | 'first_name' | 'last_name'> | null
}

export interface Announcement {
  id: string
  organization_id: string
  team_id?: string
  title: string
  body: string
  is_pinned: boolean
  published_at: string
  expires_at?: string
  created_by?: string
  created_at: string
  team?: Team
}

export interface Shift {
  id: string
  event_id: string
  organization_id: string
  title: string
  description?: string | null
  starts_at?: string | null
  ends_at?: string | null
  capacity: number
  /** When past volunteers were last asked to take an open spot (SQL 016). */
  cover_requested_at?: string | null
  created_at: string
  updated_at: string
  signup_count?: number
  signups?: ShiftSignup[]
}

export interface ShiftSignup {
  id: string
  shift_id: string
  event_id: string
  organization_id: string
  member_id?: string | null
  first_name: string
  last_name: string
  email: string
  phone?: string | null
  notes?: string | null
  status: 'confirmed' | 'cancelled'
  cancel_token?: string
  signed_up_at: string
  created_at: string
  shift?: Pick<Shift, 'id' | 'title'> | null
}

export type TaskStatus = 'todo' | 'in_progress' | 'done'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'

export interface Task {
  id: string
  organization_id: string
  team_id?: string | null
  assigned_to_member_id?: string | null
  created_by?: string | null
  title: string
  description?: string | null
  status: TaskStatus
  priority: TaskPriority
  due_date?: string | null
  completed_at?: string | null
  created_at: string
  updated_at: string
  team?: { name: string } | null
  assigned_to?: { first_name: string; last_name: string } | null
}

export interface Expense {
  id: string
  organization_id: string
  event_id?: string | null
  title: string
  amount: number
  currency: string
  category: string
  expense_date: string
  paid_to?: string | null
  notes?: string | null
  created_by?: string | null
  created_at: string
  updated_at: string
  event?: { title: string } | null
}

export interface Child {
  id: string
  organization_id: string
  first_name: string
  last_name: string
  birth_date?: string | null
  grade?: string | null
  allergies?: string | null
  medical_notes?: string | null
  guardian_member_id?: string | null
  guardian_name: string
  guardian_phone?: string | null
  authorized_pickups?: string | null
  notes?: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

/** A kids check-in as the desk sees it. The pickup code is left out on purpose. */
export interface ChildCheckin {
  id: string
  child_id: string
  event_id?: string | null
  room?: string | null
  checked_in_at: string
  checked_out_at?: string | null
  picked_up_by?: string | null
  checkout_method?: 'code' | 'override' | null
  checkout_note?: string | null
}

export interface DashboardStats {
  total_members: number
  active_members: number
  total_teams: number
  upcoming_events: number
  attendance_this_month: number
  new_members_this_month: number
  engagement_rate: number
}
