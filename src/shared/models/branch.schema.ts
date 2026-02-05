import { Schema, model } from 'mongoose';
import type { IBranch } from '../types';
import { OfferTypes, TimeSlots, DaysOfWeek } from '../types';

const BranchSchema = new Schema<IBranch>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ageAllowed: {
      adult: { type: Boolean, required: true },
      kids: { type: Boolean, required: true },
    },
    businessName: { type: String, required: true, trim: true },
    postCode: { type: String, required: true, maxlength: 10 },
    buildingNameOrNumber: { type: String, required: true },
    coordinates: {
      lat: { type: Number, required: true, min: -90, max: 90 },
      lon: { type: Number, required: true, min: -180, max: 180 },
    },
    description: { type: String, required: true, maxlength: 250 },
    contactTelephone: {
      type: String,
      required: true,
      match: /^\+?[0-9]{1,4}[-\s]?[0-9]{10,15}$/,
    },
    contactEmail: {
      type: String,
      required: true,
      match: /^\S+@\S+\.\S+$/,
    },
    websiteUrl: { type: String, required: true },
    hygieneRatingLink: { type: String },
    instagramLink: { type: String },
    facebookLink: { type: String },
    categories: {
      primary: { type: String, required: true },
      secondary: { type: String },
    },
    images: {
      logo: { type: String, required: true },
      storefront: { type: String, required: true },
      others: [{ type: String }],
    },
    offers: [
      {
        type: {
          type: String,
          enum: ['', ...OfferTypes],
        },
        timeslot: {
          type: String,
          required: true,
          enum: TimeSlots,
        },
        dayOfWeek: {
          type: String,
          enum: DaysOfWeek,
          required: true,
        },
      },
    ],
    operationalHours: {
      from: {
        type: String,
        required: true,
        match: /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/,
      },
      to: {
        type: String,
        required: true,
        match: /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/,
      },
    },
    menuPdf: {
      type: String,
      required: true,
    },
    menuPdfName: {
      type: String,
      required: true,
    },
    pause: {
      type: Boolean,
      default: false,
    },
    pausedDuring: {
      fromDate: Date,
      toDate: Date,
    },
  },
  { timestamps: true }
);

export const BranchModel = model<IBranch>('Branch', BranchSchema);
