export enum ThemeMode {
  LIGHT = 'LIGHT',
  DARK = 'DARK',
  SYSTEM = 'SYSTEM',
}

export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  AGENT = 'AGENT',
  ADMIN = 'ADMIN'
}

export enum VerificationStatus {
  UNVERIFIED = 'UNVERIFIED',
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED'
}

export enum BookingStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED'
}

export type BookingPaymentStatus =
  | 'unpaid'
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refund_pending'
  | 'refunded';

export type BookingPayoutStatus = 'unpaid' | 'processing' | 'paid';

export type BookingAddressType =
  | 'private_home'
  | 'residential_estate'
  | 'hotel_shortlet'
  | 'public_space';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar?: string;
  verificationStatus?: VerificationStatus;
  phone?: string;
  address?: string;
  bio?: string;
  serviceType?: string;
  dateOfBirth?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
}

export interface ServiceGalleryItem {
  type: 'image' | 'video';
  url: string;
  thumbnail?: string;
}

export interface Service {
  id: string;
  slug?: string;
  name: string;
  category: string;
  price: number;
  rating: number;
  reviewCount: number;
  description: string;
  image: string;
  durationMins?: number;
  features?: string[];
  agentId: string;
  agentSlug?: string;
  agentName: string;
  agentImage: string;
  agentSpecialty: string;
  agentLocation?: string;
  gallery?: ServiceGalleryItem[];
  viewsCount?: number;
  likesCount?: number;
  favoritesCount?: number;
  isLiked?: boolean;
  isFavorite?: boolean;
  createdAt?: string;
}

export interface Agent {
  id: string;
  slug?: string;
  name: string;
  specialty: string;
  rating: number;
  reviews: number;
  experience: number;
  image: string;
  avatar?: string;
  banner: string;
  bio: string;
  location?: string;
  phone?: string;
  serviceType?: string;
  services: string[];
  gallery: Array<{
    type: 'image' | 'video';
    url: string;
    thumbnail?: string;
  }>;
  verificationStatus: VerificationStatus;
  completedBookings?: number;
}

export interface Booking {
  id: string;
  serviceId: string;
  serviceName: string;
  serviceImage: string;
  customerId: string;
  customerName: string;
  customerAvatar?: string;
  customerPhone?: string;
  agentId: string;
  agentSlug?: string;
  agentName: string;
  agentAvatar?: string;
  date: string;
  time: string;
  price: number;
  status: BookingStatus;
  paymentStatus?: BookingPaymentStatus;
  paymentReference?: string;
  amountPaidKobo?: number;
  paidAt?: string;
  completedAt?: string;
  payoutStatus?: BookingPayoutStatus;
  payoutReference?: string;
  refundReference?: string;
  address: string;
  addressType?: BookingAddressType;
  bookingCity?: string;
  bookingLat?: number;
  bookingLng?: number;
  gpsVerified?: boolean;
  servicePriceNgn?: number;
  platformFeeNgn?: number;
  acceptedAt?: string;
  arrivedAt?: string;
  serviceStartedAt?: string;
  expectedEndAt?: string;
  pinRequestedAt?: string;
  unsafeFlaggedAt?: string;
  notes?: string;
  createdAt?: string;
}

export interface Review {
  id: string;
  userName: string;
  userAvatar?: string;
  date: string;
  rating: number;
  text: string;
  serviceName: string;
  serviceId?: string;
  customerId?: string;
}

export interface Recommendation {
  id: number | string;
  text: string;
  author: string;
  role: string;
}

export interface AgentAvailability {
  days: string[];
  startTime: string;
  endTime: string;
  bufferMinutes: number;
  isEmergencyOff?: boolean;
}

export interface AgentBankDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
  isVerified?: boolean;
  updatedAt?: string;
}

export interface PayoutWithdrawalRecord {
  id: string;
  reference: string;
  amountKobo: number;
  bankName: string;
  accountNumberMasked: string;
  accountName: string;
  bookingCount: number;
  status: 'processing' | 'success' | 'failed' | 'reversed';
  failureReason?: string;
  createdAt: string;
}

export interface BookingMessage {
  id: string;
  threadId?: string;
  bookingId?: string;
  serviceId?: string;
  senderId: string;
  senderName?: string;
  senderRole: 'CUSTOMER' | 'AGENT' | 'ADMIN';
  messageType?: 'user' | 'system';
  message: string;
  clientMessageId?: string;
  readAt?: string | null;
  createdAt: string;
  deliveryState?: 'sending' | 'sent' | 'failed';
}

export interface ChatThreadSummary {
  id: string;
  customerId: string;
  customerName: string;
  customerAvatar?: string;
  agentId: string;
  agentSlug?: string;
  agentName: string;
  agentAvatar?: string;
  agentSpecialty?: string;
  lastServiceId?: string;
  lastServiceName?: string;
  lastBookingId?: string;
  lastBookingStatus?: BookingStatus;
  lastBookingPaymentStatus?: BookingPaymentStatus;
  lastMessagePreview: string;
  lastMessageSenderId?: string;
  lastMessageAt: string;
  unreadCount: number;
}

export interface ChatContextTarget {
  booking?: Booking | null;
  threadId?: string;
  customerId?: string;
  customerName?: string;
  customerAvatar?: string;
  agentId: string;
  agentSlug?: string;
  agentName: string;
  agentAvatar?: string;
  serviceId?: string;
  serviceName?: string;
  servicePrice?: number;
}

export interface PaymentTransactionRecord {
  id: string;
  bookingId: string;
  reference: string;
  amountKobo: number;
  currency: string;
  status: 'initialized' | 'success' | 'failed' | 'abandoned' | 'refund_pending' | 'refunded';
  channel?: string;
  gatewayResponse?: string;
  paidAt?: string;
  createdAt: string;
}

export interface BookingCompletionCodeRecord {
  bookingId: string;
  code: string;
  attempts: number;
  maxAttempts: number;
  requestedAt: string;
  expiresAt: string;
  usedAt?: string | null;
}

export type AdminAlertCategory =
  | 'refund_unlocked'
  | 'refund_claimed'
  | 'booking_declined'
  | 'payout_requested'
  | 'dispute'
  | 'system'
  | 'safety_sos'
  | 'late_checkin'
  | 'overdue_visit'
  | 'verification_submitted'
  | 'unsafe_decline';

export interface BookingLifecycleEvent {
  id: string;
  bookingId: string;
  eventType: string;
  actorId?: string | null;
  actorRole: 'CUSTOMER' | 'AGENT' | 'ADMIN' | 'SYSTEM';
  lat?: number | null;
  lng?: number | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export type SpecialistIdType =
  | 'nin_slip'
  | 'drivers_license'
  | 'voters_card'
  | 'intl_passport';

export interface SpecialistVerificationRecord {
  agentId: string;
  idType: SpecialistIdType;
  idDocumentPath: string;
  liveSelfiePath: string;
  guarantorName: string;
  guarantorPhone: string;
  guarantorRelationship: string;
  guarantorAddress: string;
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  adminNotes?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
}

export interface AdminAlertRecord {
  id: string;
  category: AdminAlertCategory;
  severity: 'info' | 'warning' | 'urgent';
  title: string;
  message: string;
  bookingId?: string | null;
  agentId?: string | null;
  customerId?: string | null;
  amountNgn?: number | null;
  metadata?: Record<string, unknown>;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}
