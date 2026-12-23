export type UserRole = 'student' | 'faculty' | 'admin';

export interface UserProfile {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  avatar_url?: string | null;
  is_demo: number;
  college_id?: number | null;
  college_name?: string | null;
  university_name?: string | null;
  department?: string | null;
  branch?: string | null;
  course?: string | null;
  regulation?: string | null;
  academic_year?: string | null;
  semester?: number | null;
  roll_number?: string | null;
  registration_number?: string | null;
  admission_year?: number | null;
  official_email?: string | null;
  verification_status: 'unverified' | 'pending_verification' | 'verified' | 'demo';
  digilocker_status: 'skipped' | 'consent_pending' | 'connected_sandbox';
  digital_id_code?: string | null;
  privacy_contact_visibility?: 'nobody' | 'friends' | 'college';
  privacy_allow_messages?: 'nobody' | 'friends' | 'everyone';
  company_share_consent?: number;
  xp: number;
  coins: number;
  streak: number;
  level: number;
  bio?: string | null;
}

export interface DemoAccount {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  avatar_url?: string | null;
  branch?: string | null;
  roll_number?: string | null;
  department?: string | null;
}

export interface College {
  id: number;
  name: string;
  university: string;
  state: string;
  country: string;
  code: string;
  status: string;
}

export type NavSection =
  | 'dashboard'
  | 'video-classes'
  | 'digital-id'
  | 'attendance'
  | 'results'
  | 'leaderboard'
  | 'academy'
  | 'community'
  | 'discussions'
  | 'projects'
  | 'doubts'
  | 'feedback'
  | 'industry'
  | 'notifications'
  | 'faculty-portal'
  | 'admin-portal';
