import { Schema, model } from 'mongoose';
import type { IBooking } from '../types';
import { TimeSlots, OfferTypes, DaysOfWeek } from '../types';

const BookingSchema = new Schema<IBooking>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    branch: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    date: { type: Date, required: true },
    dayOfWeek: {
      type: String,
      enum: DaysOfWeek,
      required: true,
    },
    time: { type: String, required: true },
    timeslot: {
      type: String,
      required: true,
      enum: TimeSlots,
    },
    offerType: {
      type: String,
      required: true,
      enum: OfferTypes,
    },
    guests: {
      adults: { type: Number, required: true, min: 1 },
      children: { type: Number, required: true, min: 0 },
    },
    qrCode: { type: String, required: true },
    used: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const BookingModel = model<IBooking>('Booking', BookingSchema);
