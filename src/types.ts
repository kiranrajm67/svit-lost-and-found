export type ItemStatus =
  | 'Reported'
  | 'Under Review'
  | 'Claimed'
  | 'Returned'
  | 'Closed';

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: 'user' | 'admin';
  user_type: 'student' | 'staff' | 'visitor';
  campus_id: string | null;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
}

export interface ItemPhoto {
  id: number;
  photo_url: string;
  caption: string | null;
  sort_order: number;
  created_at: string;
}

export interface Item {
  id: number;
  report_type: 'lost' | 'found';
  name: string;
  category_id: number;
  category_name: string;
  description: string;
  private_notes?: string | null;
  colour: string;
  brand: string | null;
  location: string;
  item_date: string;
  photo_url: string | null;
  photo_count?: number;
  status: ItemStatus;
  user_id: number;
  reporter_label: string;
  created_at: string;
  updated_at: string;
}

export interface PossibleMatch {
  item: Item;
  score: number;
  reasons: string[];
}

export interface StatusHistoryEntry {
  id: number;
  old_status: string | null;
  new_status: ItemStatus;
  note: string | null;
  created_at: string;
}

export interface ClaimSummary {
  id: number;
  status: 'Pending' | 'Approved' | 'Rejected';
  contact_shared: boolean;
  admin_remarks?: string | null;
  created_at: string;
  claimant_label?: string;
}

export interface ClaimMessage {
  id: number;
  sender_id: number;
  body: string;
  created_at: string;
  is_me: boolean;
  sender_label: string;
}

export interface NotificationItem {
  id: number;
  item_id: number | null;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface CampusStats {
  total: number;
  found_count: number;
  lost_count: number;
  returned_count: number;
}
