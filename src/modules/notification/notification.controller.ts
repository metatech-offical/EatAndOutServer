import { NotificationModel, BookingModel, BranchModel } from '../../shared/models';
import { createSuccessResponse, createErrorResponse, ErrorCodes } from '../../lib/response';
import type { AuthenticatedUser, NotificationType } from '../../shared/types';
import { logger } from '../../lib/logger';

/**
 * Get all notifications for a user
 * Also generates booking reminders for upcoming bookings
 */
export async function getNotifications(
  user: AuthenticatedUser,
  requestId: string
) {
  try {
    // First, check for upcoming bookings (within 30 minutes) and create reminders
    await generateBookingReminders(user, requestId);

    // Fetch all notifications for the user, newest first
    const notifications = await NotificationModel.find({ user: user._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return {
      status: 200,
      body: createSuccessResponse(notifications, requestId),
    };
  } catch (error) {
    logger.error(`[${requestId}] Failed to get notifications: ${error}`);
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to get notifications',
        requestId
      ),
    };
  }
}

/**
 * Get unread notification count
 */
export async function getUnreadCount(
  user: AuthenticatedUser,
  requestId: string
) {
  try {
    // Generate reminders first
    await generateBookingReminders(user, requestId);

    const count = await NotificationModel.countDocuments({
      user: user._id,
      read: false,
    });

    return {
      status: 200,
      body: createSuccessResponse({ count }, requestId),
    };
  } catch (error) {
    logger.error(`[${requestId}] Failed to get unread count: ${error}`);
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to get unread count',
        requestId
      ),
    };
  }
}

/**
 * Mark a notification as read
 */
export async function markAsRead(
  user: AuthenticatedUser,
  notificationId: string,
  requestId: string
) {
  try {
    const notification = await NotificationModel.findOneAndUpdate(
      { _id: notificationId, user: user._id },
      { read: true },
      { new: true }
    );

    if (!notification) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'Notification not found',
          requestId
        ),
      };
    }

    return {
      status: 200,
      body: createSuccessResponse(notification, requestId),
    };
  } catch (error) {
    logger.error(`[${requestId}] Failed to mark notification as read: ${error}`);
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to mark notification as read',
        requestId
      ),
    };
  }
}

/**
 * Mark all notifications as read
 */
export async function markAllAsRead(
  user: AuthenticatedUser,
  requestId: string
) {
  try {
    await NotificationModel.updateMany(
      { user: user._id, read: false },
      { read: true }
    );

    return {
      status: 200,
      body: createSuccessResponse({ message: 'All notifications marked as read' }, requestId),
    };
  } catch (error) {
    logger.error(`[${requestId}] Failed to mark all as read: ${error}`);
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to mark all notifications as read',
        requestId
      ),
    };
  }
}

/**
 * Create a notification for a user
 */
export async function createNotification(
  userId: string,
  type: NotificationType,
  title: string,
  message: string,
  data?: Record<string, unknown>
) {
  try {
    const notification = new NotificationModel({
      user: userId,
      type,
      title,
      message,
      data,
    });

    await notification.save();
    logger.info(`Notification created for user ${userId}: ${type}`);
    return notification;
  } catch (error) {
    logger.error(`Failed to create notification: ${error}`);
    return null;
  }
}

/**
 * Generate booking reminders for upcoming bookings within 30 minutes
 */
async function generateBookingReminders(
  user: AuthenticatedUser,
  requestId: string
) {
  try {
    const now = new Date();
    const thirtyMinutesFromNow = new Date(now.getTime() + 30 * 60 * 1000);

    // Find upcoming bookings within 30 minutes that haven't been used
    const upcomingBookings = await BookingModel.find({
      user: user._id,
      used: false,
      date: {
        $gte: new Date(now.toDateString()), // Today or later
        $lte: new Date(thirtyMinutesFromNow.toDateString() + ' 23:59:59'), // Same day
      },
    }).populate('branch');

    for (const booking of upcomingBookings) {
      // Parse booking date and time
      const bookingDate = new Date(booking.date);
      const [timePart, period] = booking.time.split(' ');
      const [hours, minutes] = timePart.split(':').map(Number);

      let hour24 = hours;
      if (period?.toLowerCase() === 'pm' && hours !== 12) {
        hour24 = hours + 12;
      } else if (period?.toLowerCase() === 'am' && hours === 12) {
        hour24 = 0;
      }

      bookingDate.setHours(hour24, minutes, 0, 0);

      // Check if booking is within 30 minutes
      const timeDiff = bookingDate.getTime() - now.getTime();
      const isWithin30Min = timeDiff > 0 && timeDiff <= 30 * 60 * 1000;

      if (isWithin30Min) {
        // Check if we already created a reminder for this booking today
        const existingReminder = await NotificationModel.findOne({
          user: user._id,
          type: 'booking_reminder',
          'data.bookingId': booking._id.toString(),
          createdAt: { $gte: new Date(now.toDateString()) },
        });

        if (!existingReminder) {
          const branch = booking.branch as any;
          const restaurantName = branch?.businessName || 'Restaurant';

          await createNotification(
            user._id.toString(),
            'booking_reminder',
            'Upcoming Booking Reminder',
            `Your booking at ${restaurantName} is in less than 30 minutes! Don't forget to show your QR code.`,
            {
              bookingId: booking._id.toString(),
              branchId: branch?._id?.toString(),
              time: booking.time,
              restaurantName,
            }
          );
        }
      }
    }
  } catch (error) {
    logger.error(`[${requestId}] Failed to generate booking reminders: ${error}`);
  }
}

/**
 * Create profile update notification
 */
export async function createProfileUpdateNotification(
  userId: string,
  field: string
) {
  const fieldNames: Record<string, string> = {
    fullName: 'name',
    postCode: 'post code',
    building: 'address',
    street: 'address',
    profilePic: 'profile photo',
  };

  const fieldName = fieldNames[field] || field;

  return createNotification(
    userId,
    'profile_update',
    'Profile Updated',
    `Your ${fieldName} has been updated successfully.`,
    { field }
  );
}

/**
 * Create subscription notification
 */
export async function createSubscriptionNotification(
  userId: string,
  action: 'activated' | 'cancelled' | 'renewed'
) {
  const messages = {
    activated: 'Your subscription is now active! Enjoy exclusive offers at participating restaurants.',
    cancelled: 'Your subscription has been cancelled. You can resubscribe anytime.',
    renewed: 'Your subscription has been renewed. Thank you for staying with us!',
  };

  return createNotification(
    userId,
    'subscription',
    `Subscription ${action.charAt(0).toUpperCase() + action.slice(1)}`,
    messages[action],
    { action }
  );
}
