import type { Document, Schema } from 'mongoose';

// Day of week enum
export const DaysOfWeek = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;
export type DayOfWeek = (typeof DaysOfWeek)[number];

// Time slot enum
export const TimeSlots = ['morning', 'afternoon', 'evening'] as const;
export type TimeSlot = (typeof TimeSlots)[number];

// Offer types enum
export const OfferTypes = [
  'Free bottle of wine',
  '25% off',
  '35% off',
  'Free drinks',
  'Buy 1 get 1 free',
] as const;
export type OfferType = (typeof OfferTypes)[number];

// Offer interface
export interface IOffer {
  dayOfWeek: DayOfWeek;
  timeslot: TimeSlot;
  type: OfferType;
}

// Subscription status enum
export const SubscriptionStatuses = [
  'active',
  'canceled',
  'past_due',
  'unpaid',
  'trialing',
  'expired',
] as const;
export type SubscriptionStatus = (typeof SubscriptionStatuses)[number];

// Subscription plan enum
export const SubscriptionPlans = ['regular', 'business'] as const;
export type SubscriptionPlan = (typeof SubscriptionPlans)[number];

// Subscription interface
export interface ISubscription extends Document {
  user: Schema.Types.ObjectId | IUser;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  stripePriceId: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  startDate: Date;
  endDate: Date;
  canceledAt?: Date;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt: string;
}

// User interface
export interface IUser extends Document {
  address: string;
  bookings?: IBooking[];
  building: string;
  cuisinePreferences?: string[];
  email: string;
  firebaseUID: string;
  fullName: string;
  isBusinessOwner: boolean;
  mobileNumber: string;
  postCode: string;
  profilePic: string;
  street: string;
  subscription: {
    active: boolean;
    currentSubscription?: Schema.Types.ObjectId | ISubscription;
    endDate?: Date;
  };
  stripeCustomerId?: string;
  createdAt: string;
  updatedAt: string;
}

// Branch interface
export interface IBranch extends Document {
  ageAllowed: {
    adult: boolean;
    kids: boolean;
  };
  buildingNameOrNumber: string;
  businessName: string;
  categories: {
    primary: string;
    secondary?: string;
  };
  contactEmail: string;
  contactTelephone: string;
  coordinates: { lat: number; lon: number };
  description: string;
  facebookLink?: string;
  hygieneRatingLink?: string;
  images: { logo: string; storefront: string; others: string[] };
  instagramLink?: string;
  menuPdf: string;
  menuPdfName: string;
  offers: IOffer[];
  operationalHours: {
    from: string;
    to: string;
  };
  postCode: string;
  user: IUser | Schema.Types.ObjectId;
  websiteUrl: string;
  createdAt: string;
  updatedAt: string;
  pause?: boolean;
  pausedDuring?: {
    fromDate: Date;
    toDate: Date;
  };
}

// Booking interface
export interface IBooking extends Document {
  branch: Schema.Types.ObjectId | IBranch;
  date: Date;
  dayOfWeek: DayOfWeek;
  guests: { adults: number; children: number };
  offerType: OfferType;
  qrCode: string;
  time: string;
  timeslot: TimeSlot;
  user: Schema.Types.ObjectId | IUser;
  used: boolean;
  createdAt: string;
  updatedAt: string;
}

// Notification types enum
export const NotificationTypes = [
  'booking_reminder',
  'profile_update',
  'subscription',
  'system',
] as const;
export type NotificationType = (typeof NotificationTypes)[number];

// Notification interface
export interface INotification extends Document {
  user: Schema.Types.ObjectId | IUser;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  data?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

// Request context with authenticated user
export interface AuthenticatedUser extends IUser {
  _id: Schema.Types.ObjectId;
}

// Elysia context type extension
export interface RequestContext {
  requestId: string;
  user?: AuthenticatedUser;
}
