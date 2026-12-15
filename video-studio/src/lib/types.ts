export type Role = "client" | "admin" | "partner";
export type BusinessType = "real_estate_agency" | "airbnb_host" | "retail_commerce" | "developer_vefa";
export type Sector = "real_estate" | "airbnb" | "commerce" | "vefa";
export type InputMode = "photos_only" | "floorplan_2d" | "hybrid";
export type ProjectStatus = "draft" | "queued" | "processing" | "in_review" | "completed" | "failed";
export type DestinationMode = "auto_landing" | "external_url";
export type EventType =
  | "page_view"
  | "qr_scan"
  | "video_play"
  | "whatsapp_click"
  | "external_redirect"
  | "lead_submitted";
export type Channel = "tiktok" | "instagram" | "whatsapp" | "qr_code" | "facebook" | "email" | "direct";
export type LeadStatus = "new" | "contacted" | "qualified" | "closed";
export type BuyerIntent = "visit_buy" | "rent_airbnb" | "commercial_lease" | "get_brochure" | "check_availability";

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  role: Role;
  credits_balance: number;
  stripe_customer_id: string | null;
  created_at: string;
}

export interface BrandKit {
  id: string;
  user_id: string;
  brand_name: string | null;
  business_type: BusinessType | null;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
  phone_whatsapp: string | null;
  contact_email: string | null;
  address_city: string | null;
  website_url: string | null;
  updated_at: string;
}

/** One uploaded source photo, stored in project-inputs/{user_id}/{project_id}/… */
export interface InputPhoto {
  path: string;
  room: string;
  name?: string;
}

/** A before/after pair. Values are storage paths in project-outputs or absolute URLs. */
export interface BeforeAfterPair {
  room: string;
  before_url: string;
  after_url: string;
}

export interface Project {
  id: string;
  user_id: string;
  slug: string;
  title: string;
  property_address: string | null;
  public_neighborhood: string | null;
  price_label: string | null;
  area_sqm: number | null;
  sector: Sector;
  input_mode: InputMode;
  enable_home_staging: boolean;
  staging_style: string | null;
  voiceover_lang: string;
  voiceover_script: string | null;
  key_highlights: string[];
  input_photos: InputPhoto[];
  floorplan_url: string | null;
  status: ProjectStatus;
  video_16_9_url: string | null;
  video_9_16_url: string | null;
  dollhouse_3d_url: string | null;
  before_after_pairs: BeforeAfterPair[];
  social_caption: string | null;
  destination_mode: DestinationMode;
  external_target_url: string | null;
  gate_floorplan_and_address: boolean;
  cta_button_text: string;
  views_count: number;
  clicks_count: number;
  leads_count: number;
  created_at: string;
  delivered_at: string | null;
}

export interface Lead {
  id: string;
  project_id: string;
  user_id: string;
  full_name: string;
  phone_whatsapp: string;
  email: string | null;
  buyer_intent: BuyerIntent | null;
  source_channel: Channel;
  status: LeadStatus;
  created_at: string;
}

/** Shape returned by the get_public_project RPC. */
export interface PublicProject {
  id: string;
  slug: string;
  title: string;
  status: ProjectStatus;
  public_neighborhood: string | null;
  price_label: string | null;
  area_sqm: number | null;
  sector: Sector;
  key_highlights: string[] | null;
  staging_style: string | null;
  video_16_9_url: string | null;
  video_9_16_url: string | null;
  dollhouse_3d_url: string | null;
  before_after_pairs: BeforeAfterPair[];
  destination_mode: DestinationMode;
  external_target_url: string | null;
  gate_floorplan_and_address: boolean;
  cta_button_text: string;
  has_floorplan: boolean;
  property_address: string | null;
  floorplan_path: string | null;
  is_preview: boolean;
  brand: Omit<BrandKit, "id" | "user_id" | "updated_at"> | null;
}

export interface DailyPoint {
  day: string;
  views: number;
  clicks: number;
  leads: number;
}

export interface ChannelPoint {
  source: string;
  visits: number;
  leads: number;
}
