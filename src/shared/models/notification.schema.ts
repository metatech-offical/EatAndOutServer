import { Schema, model } from 'mongoose';
import type { INotification } from '../types';

const NotificationSchema = new Schema<INotification>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['booking_reminder', 'profile_update', 'subscription', 'system'],
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    read: {
      type: Boolean,
      default: false,
    },
    data: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

// Index for efficient querying of user's unread notifications
NotificationSchema.index({ user: 1, read: 1, createdAt: -1 });

export const NotificationModel = model<INotification>('Notification', NotificationSchema);
