import { UserModel, BranchModel, BookingModel } from '../../shared/models';
import {
  createSuccessResponse,
  createErrorResponse,
  ErrorCodes,
} from '../../lib/response';
import type { IBooking, IBranch, AuthenticatedUser } from '../../shared/types';
import { logger } from '../../lib/logger';
import { getDayOfWeek, convertTo24Hour, getTimeslot } from '../../shared/utils';

// Create a new booking
export async function createBooking(
  user: AuthenticatedUser,
  bookingData: {
    branchId: string;
    date: string;
    guests: { adults: number; children: number };
    time: string;
  },
  requestId: string
) {
  try {
    const { branchId, date, guests, time } = bookingData;

    // Extract "from" time from the string (e.g., "10:00 AM to 11:00 AM")
    const fromTime = time.split(' to ')[0];

    // Convert 12-hour format time to 24-hour format
    const time24 = convertTo24Hour(fromTime);

    // Combine date and time to create a Date object
    const dateTime = new Date(`${date} ${time24}`);

    // Get the day of the week from the Date object
    const dayOfWeek = getDayOfWeek(dateTime);

    // Validate that the branch exists
    const branch = await BranchModel.findById(branchId);
    if (!branch) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'Branch not found',
          requestId
        ),
      };
    }

    // Calculate the timeslot based on the time
    const hour = dateTime.getHours();
    const timeslot = getTimeslot(hour);

    // Find the corresponding offer
    const offer = branch.offers.find(
      (o) => o.timeslot === timeslot && o.dayOfWeek === dayOfWeek
    );

    if (!offer) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.NO_OFFER_AVAILABLE,
          'No offer available for the specified branch, day, and timeslot',
          requestId
        ),
      };
    }

    // Create the booking
    const newBookingData: Partial<IBooking> = {
      user: user._id,
      branch: branchId as unknown as IBooking['branch'],
      offerType: offer.type,
      date: dateTime,
      timeslot: offer.timeslot,
      guests,
      qrCode: `${user._id}-${branchId}-${offer.type}-${date}-${timeslot}-${dayOfWeek}`,
      dayOfWeek,
      time,
    };

    const newBooking = new BookingModel(newBookingData);
    await newBooking.save();

    return {
      status: 201,
      body: createSuccessResponse(
        { message: 'Booking successful', booking: newBooking },
        requestId
      ),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to create booking');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Internal server error',
        requestId
      ),
    };
  }
}

// Verify QR code
export async function verifyQRCode(
  user: AuthenticatedUser,
  qrCode: string,
  requestId: string
) {
  try {
    const booking = await BookingModel.findOne({ qrCode })
      .populate('branch')
      .exec();

    if (!booking) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'Booking not found for the provided QR code',
          requestId
        ),
      };
    }

    // Verify ownership
    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    const bookingBranch = booking.branch as IBranch;

    if (
      !dbUser ||
      !dbUser.isBusinessOwner ||
      bookingBranch.user.toString() !== dbUser._id.toString()
    ) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.FORBIDDEN,
          'Not authorized to verify this booking',
          requestId
        ),
      };
    }

    if (booking.used) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.BOOKING_ALREADY_USED,
          'This booking has already been used',
          requestId
        ),
      };
    }

    // Check if booking date matches current date
    const currentDate = new Date();
    if (
      booking.date.toLocaleDateString() !== currentDate.toLocaleDateString()
    ) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Booking date does not match the current date',
          requestId
        ),
      };
    }

    // Mark as used
    booking.used = true;
    await booking.save();

    return {
      status: 200,
      body: createSuccessResponse(
        { message: 'Booking verified successfully', booking },
        requestId
      ),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to verify QR code');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Internal server error',
        requestId
      ),
    };
  }
}

// Get all bookings for current user
export async function getUserBookings(
  user: AuthenticatedUser,
  requestId: string
) {
  try {
    const bookings = await BookingModel.find({ user: user._id }).populate(
      'branch'
    );

    return {
      status: 200,
      body: createSuccessResponse({ bookings }, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get user bookings');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Internal server error',
        requestId
      ),
    };
  }
}

// Get single booking by ID
export async function getUserBooking(
  user: AuthenticatedUser,
  bookingId: string,
  requestId: string
) {
  try {
    const booking = await BookingModel.findOne({
      user: user._id,
      _id: bookingId,
    }).populate('branch');

    if (!booking) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'Booking not found',
          requestId
        ),
      };
    }

    return {
      status: 200,
      body: createSuccessResponse({ booking }, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get booking');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Internal server error',
        requestId
      ),
    };
  }
}
