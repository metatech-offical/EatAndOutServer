import { Schema, model } from 'mongoose';
import type { IUser } from '../types';

const UserSchema = new Schema<IUser>(
  {
    firebaseUID: { type: String, required: true, unique: true },
    fullName: { type: String },
    profilePic: { type: String, default: '' },
    address: { type: String, default: '' },
    building: { type: String, default: '' },
    street: { type: String, default: '' },
    postCode: { type: String, maxlength: 10 },
    email: {
      type: String,
      required: true,
      unique: true,
      match: /^\S+@\S+\.\S+$/,
    },
    mobileNumber: {
      type: String,
      required: true,
      unique: true,
      match: /^\+?[0-9]{1,4}[-\s]?[0-9]{10,15}$/,
    },
    isBusinessOwner: { type: Boolean, required: true },
    cuisinePreferences: [{ type: String }],
    subscription: {
      active: { type: Boolean, default: false },
      currentSubscription: { type: Schema.Types.ObjectId, ref: 'Subscription' },
      endDate: { type: Date },
    },
    stripeCustomerId: { type: String, index: true },
    bookings: [{ type: Schema.Types.ObjectId, ref: 'Booking' }],
  },
  { timestamps: true }
);

// Index for subscription expiration queries
UserSchema.index({ 'subscription.active': 1, 'subscription.endDate': 1 });

export const UserModel = model<IUser>('User', UserSchema);
