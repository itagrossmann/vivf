export type RoleId =
  | 'admin'
  | 'chair'
  | 'secretary'
  | 'treasurer'
  | 'member'
  | 'deputy'
  | 'auditor';

export type PermissionId =
  | 'meetings:view'
  | 'meetings:manage'
  | 'agenda:edit'
  | 'minutes:view'
  | 'minutes:edit'
  | 'minutes:approve'
  | 'documents:view'
  | 'documents:upload'
  | 'documents:delete'
  | 'documents:restricted'
  | 'users:view'
  | 'users:manage'
  | 'org:manage'
  | 'website:manage';

export interface AuthUser {
  id: string;
  orgId: string;
  name: string;
  email: string;
  role: RoleId;
  isSystemAdmin?: boolean;
  title: string | null;
  phone: string | null;
  permissions: PermissionId[];
  orgName: string;
  orgSlug: string;
  orgType: string;
  orgNumber: string | null;
}

export interface RoleMeta {
  id: RoleId;
  label: string;
  description: string;
  badgeColor: string;
  defaultPermissions: PermissionId[];
}

export interface PermissionMeta {
  id: PermissionId;
  group: string;
  label: string;
  description: string;
}

export interface Meeting {
  id: string;
  org_id: string;
  title: string;
  meeting_type: 'ordinarie' | 'konstituerande' | 'extra' | 'arsmote';
  meeting_number: string | null;
  date: string;
  start_time: string;
  end_time: string | null;
  location: string | null;
  meeting_link: string | null;
  status: 'planerat' | 'pagande' | 'genomfort' | 'installt';
  notice_text: string | null;
  chair_user_id: string | null;
  secretary_user_id: string | null;
  adjuster_user_id: string | null;
  chair_name?: string | null;
  secretary_name?: string | null;
  adjuster_name?: string | null;
  org_name?: string;
  org_number?: string | null;
  minutes_status: 'utkast' | 'for_justering' | 'justerat';
  minutes_summary: string | null;
  agenda_count?: number;
  doc_count?: number;
  approval_count?: number;
}

export interface MeetingAttendee {
  id: string;
  meeting_id: string;
  user_id: string;
  status: 'kallad' | 'narvarande' | 'franvarande' | 'anmalt_forhinder';
  meeting_role: string;
  name: string;
  email: string;
  user_role: RoleId;
  user_title: string | null;
}

export interface AgendaItem {
  id: string;
  meeting_id: string;
  sort_order: number;
  title: string;
  item_type: 'beslut' | 'information' | 'diskussion' | 'formalitet';
  presenter: string | null;
  duration_minutes: number;
  description: string | null;
  minutes_notes: string;
  decision_text: string;
  reservation_text: string;
}

export interface MinutesApproval {
  id: string;
  meeting_id: string;
  user_id: string;
  user_name: string;
  user_title: string | null;
  role_label: string;
  approved_at: string;
  comment: string | null;
}

export interface DocumentItem {
  id: string;
  org_id: string;
  meeting_id: string | null;
  agenda_item_id: string | null;
  folder: string;
  title: string;
  description: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  access_level: 'all' | 'board' | 'restricted';
  uploaded_by: string | null;
  uploaded_by_name?: string | null;
  meeting_title?: string | null;
  meeting_date?: string | null;
  meeting_type?: 'ordinarie' | 'konstituerande' | 'extra' | 'arsmote' | null;
  created_at: string;
}

export interface OrgUser {
  id: string;
  name: string;
  email: string;
  role: RoleId;
  isSystemAdmin: boolean;
  title: string | null;
  phone: string | null;
  address?: string | null;
  isActive: boolean;
  canLogin: boolean;
  showEmailPublic: boolean;
  showTitlePublic: boolean;
  showPhonePublic: boolean;
  showAddressPublic: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  customPermissions: {
    grant: PermissionId[];
    revoke: PermissionId[];
  };
  effectivePermissions: PermissionId[];
}

export interface InvitationItem {
  id: string;
  email: string;
  name: string | null;
  role: RoleId;
  is_system_admin?: number;
  title: string | null;
  token: string;
  invited_by_name: string | null;
  expires_at: string;
  created_at: string;
}

export interface ActivityItem {
  id: string;
  user_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string | null;
  created_at: string;
}

export const ORG_TYPE_LABELS: Record<string, string> = {
  brf: 'Bostadsrättsförening (Brf)',
  ideell: 'Ideell förening',
  idrott: 'Idrottsförening',
  samfallighet: 'Samfällighetsförening',
  ekonomisk: 'Ekonomisk förening',
  ovrigt: 'Övrig förening',
};

export const MEETING_TYPE_LABELS: Record<string, string> = {
  ordinarie: 'Ordinarie styrelsemöte',
  konstituerande: 'Konstituerande möte',
  extra: 'Extra styrelsemöte',
  arsmote: 'Årsmöte / Föreningsstämma',
};

export const ROLE_LABELS: Record<RoleId, string> = {
  admin: 'Administratör',
  chair: 'Ordförande',
  secretary: 'Sekreterare',
  treasurer: 'Kassör',
  member: 'Styrelseledamot',
  deputy: 'Suppleant',
  auditor: 'Revisor',
};

export interface WebsiteSettings {
  org_id: string;
  is_published: number;
  site_title: string;
  tagline: string | null;
  hero_title: string | null;
  hero_subtitle: string | null;
  alert_enabled: number;
  alert_level: 'info' | 'warning' | 'urgent';
  alert_title: string | null;
  alert_text: string | null;
  welcome_title: string | null;
  welcome_intro: string | null;
  welcome_body: string | null;
  contact_email: string | null;
  contact_response_note: string | null;
  postal_address: string | null;
  board_term_label: string | null;
  address_form_enabled: number;
  address_form_intro: string | null;
  logo_image_url: string | null;
  hero_image_url: string | null;
  documents_image_url: string | null;
  welcome_image_url: string | null;
  address_image_url: string | null;
  faq_image_url: string | null;
  contact_image_url: string | null;
  updated_at: string;
}

export interface WebsiteNewsItem {
  id: string;
  title: string;
  category: string;
  summary: string | null;
  content: string;
  image_url: string | null;
  published_at: string;
  is_pinned: number;
  is_published?: number;
  author_name: string | null;
}

export interface WebsiteMediaItem {
  id: string;
  title: string;
  file_name: string;
  stored_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
  url: string;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface MeetingRecording {
  id: string;
  meeting_id: string;
  title: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  duration_seconds: number | null;
  language: string;
  engine: string;
  status: 'uppladdad' | 'transkriberar' | 'klar' | 'fel';
  transcript_text: string;
  segments: TranscriptSegment[];
  error_message: string | null;
  uploaded_by_name?: string | null;
  audioUrl: string;
  created_at: string;
  updated_at: string;
}

export interface WebsiteFaqItem {
  id: string;
  sort_order: number;
  category: string;
  question: string;
  answer: string;
}

export interface WebsiteBoardContact {
  id: string;
  sort_order: number;
  role_title: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
}

export interface WebsiteArchiveLink {
  id: string;
  section: 'stadgar' | 'arsarkiv';
  year: string | null;
  title: string;
  description: string | null;
  url: string | null;
  document_id: string | null;
  sort_order: number;
}

export interface WebsiteSubmission {
  id: string;
  effective_date: string;
  property_designation: string;
  property_address: string;
  case_type: string;
  current_owner_name: string;
  current_owner_phone: string | null;
  current_owner_email: string | null;
  new_owner_name: string | null;
  new_owner_phone: string | null;
  new_owner_email: string | null;
  street_address: string | null;
  postal_address: string | null;
  occupancy_level: string;
  message: string | null;
  status: 'nytt' | 'pagaende' | 'klart';
  internal_notes: string;
  updated_by_user_id?: string | null;
  updated_by_name?: string | null;
  updated_by_title?: string | null;
  updated_at?: string | null;
  created_at: string;
}

