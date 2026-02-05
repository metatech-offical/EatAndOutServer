import mongoose from 'mongoose';
import { UserModel, BranchModel, BookingModel } from '../../shared/models';
import {
  createSuccessResponse,
  createErrorResponse,
  ErrorCodes,
} from '../../lib/response';
import type { IBranch, IUser, AuthenticatedUser } from '../../shared/types';
import { logger } from '../../lib/logger';
import {
  getLast7Weeks,
  getLast12Months,
  monthToNumber,
  getISOWeek,
} from '../../shared/utils';

// Add a new branch
export async function addBranch(
  user: AuthenticatedUser,
  branchData: Partial<IBranch>,
  requestId: string
) {
  try {
    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    if (!dbUser || !dbUser.isBusinessOwner) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.NOT_BUSINESS_OWNER,
          'Only business owners can add branches',
          requestId
        ),
      };
    }

    const newBranch = new BranchModel({
      ...branchData,
      user: dbUser._id,
    });

    await newBranch.save();

    return {
      status: 201,
      body: createSuccessResponse(newBranch, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to add branch');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to add branch',
        requestId
      ),
    };
  }
}

// Get all branches for a business owner
export async function getBranches(user: AuthenticatedUser, requestId: string) {
  try {
    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    if (!dbUser || !dbUser.isBusinessOwner) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.NOT_BUSINESS_OWNER,
          'Only business owners can get branches',
          requestId
        ),
      };
    }

    const branches = await BranchModel.find({ user: dbUser._id.toString() });

    return {
      status: 200,
      body: createSuccessResponse(branches, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get branches');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to get branches',
        requestId
      ),
    };
  }
}

// Edit branch details
export async function editBranch(
  user: AuthenticatedUser,
  branchId: string,
  updates: Partial<IBranch>,
  requestId: string
) {
  try {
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

    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    if (
      !dbUser ||
      !dbUser.isBusinessOwner ||
      branch.user.toString() !== dbUser._id.toString()
    ) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.FORBIDDEN,
          'Not authorized to edit this branch',
          requestId
        ),
      };
    }

    // Validate required fields
    const { businessName, postCode, buildingNameOrNumber, description, websiteUrl, images, menuPdf, contactTelephone, contactEmail } = updates;

    if (contactTelephone && !/^\+?[0-9]{1,4}[-\s]?[0-9]{10,15}$/.test(contactTelephone)) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Invalid contact telephone number',
          requestId
        ),
      };
    }

    if (contactEmail && !/^\S+@\S+\.\S+$/.test(contactEmail)) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Invalid contact email address',
          requestId
        ),
      };
    }

    const updatedBranch = await BranchModel.findByIdAndUpdate(
      branchId,
      updates,
      { new: true }
    );

    return {
      status: 200,
      body: createSuccessResponse(updatedBranch, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to update branch');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to update branch details',
        requestId
      ),
    };
  }
}

// Get all restaurants (public)
export async function getAllRestaurants(requestId: string) {
  try {
    const branches = await BranchModel.find({}).populate('user').exec();
    return {
      status: 200,
      body: createSuccessResponse(branches, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get restaurants');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to get restaurants',
        requestId
      ),
    };
  }
}

// Get single restaurant
export async function getRestaurant(branchId: string, requestId: string) {
  try {
    if (!branchId) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Branch ID is missing!',
          requestId
        ),
      };
    }

    const branch = await BranchModel.findById(branchId);
    if (!branch) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'Restaurant not found!',
          requestId
        ),
      };
    }

    return {
      status: 200,
      body: createSuccessResponse(branch, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get restaurant');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to get restaurant',
        requestId
      ),
    };
  }
}

// Search restaurants
export async function searchRestaurants(
  filters: {
    city?: string;
    pincode?: string;
    category?: string;
    offer?: string;
  },
  requestId: string
) {
  try {
    const { city, pincode, category, offer } = filters;
    const query: Record<string, unknown> = {};

    if (city) {
      query['postCode'] = new RegExp(city, 'i');
    }

    if (pincode) {
      query['postCode'] = pincode;
    }

    if (category) {
      query['$or'] = [
        { 'categories.primary': new RegExp(category, 'i') },
        { 'categories.secondary': new RegExp(category, 'i') },
      ];
    }

    const branches = await BranchModel.find(query).populate('user').exec();

    let searchResult = branches;

    // Filter by offer if specified
    if (offer) {
      searchResult = searchResult.filter((branch) => {
        const hasOffer = branch.offers.some((o) => o.type === offer);
        return hasOffer;
      });
    }

    // Filter to only include branches with active subscription
    const filteredBranches = searchResult.filter((branch) => {
      const branchUser = branch.user as IUser;
      return branchUser && branchUser.subscription?.active === true;
    });

    return {
      status: 200,
      body: createSuccessResponse(filteredBranches, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to search restaurants');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to search restaurants',
        requestId
      ),
    };
  }
}

// Get bookings for business owner
export async function getBookings(user: AuthenticatedUser, requestId: string) {
  try {
    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    if (!dbUser || !dbUser.isBusinessOwner) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.NOT_BUSINESS_OWNER,
          'Only business owners can get bookings',
          requestId
        ),
      };
    }

    const bookings = await BookingModel.find({})
      .populate('branch user')
      .sort('-date');

    const filteredBookings = bookings.filter((booking) => {
      const bookingBranch = booking.branch as IBranch;
      return bookingBranch?.user?.toString() === dbUser._id.toString();
    });

    return {
      status: 200,
      body: createSuccessResponse(filteredBookings, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get bookings');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to get bookings',
        requestId
      ),
    };
  }
}

// Get bookings by branch
export async function getBookingsByBranch(
  user: AuthenticatedUser,
  branchId: string,
  requestId: string
) {
  try {
    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    if (!dbUser || !dbUser.isBusinessOwner) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.NOT_BUSINESS_OWNER,
          'Only business owners can get bookings',
          requestId
        ),
      };
    }

    const bookings = await BookingModel.find({})
      .populate('branch user')
      .sort('-date');

    let filteredBookings = bookings.filter((booking) => {
      const bookingBranch = booking.branch as IBranch;
      return bookingBranch?.user?.toString() === dbUser._id.toString();
    });

    if (branchId && branchId.toLowerCase() !== 'all') {
      filteredBookings = filteredBookings.filter((booking) => {
        const bookingBranch = booking.branch as IBranch;
        return bookingBranch?._id?.toString() === branchId;
      });
    }

    return {
      status: 200,
      body: createSuccessResponse(filteredBookings, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get bookings by branch');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to get bookings',
        requestId
      ),
    };
  }
}

// Pause bookings for a branch
export async function pauseBranchBookings(
  user: AuthenticatedUser,
  branchId: string,
  fromDate: Date,
  toDate: Date,
  requestId: string
) {
  try {
    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    if (!dbUser || !dbUser.isBusinessOwner) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.NOT_BUSINESS_OWNER,
          'Only business owners can pause bookings',
          requestId
        ),
      };
    }

    const updatedBranch = await BranchModel.findOneAndUpdate(
      { _id: branchId, user: dbUser._id },
      {
        $set: {
          pause: true,
          'pausedDuring.fromDate': fromDate,
          'pausedDuring.toDate': toDate,
        },
      },
      { new: true }
    );

    if (!updatedBranch) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'Branch not found',
          requestId
        ),
      };
    }

    return {
      status: 200,
      body: createSuccessResponse(
        { success: 'Bookings Paused Successfully' },
        requestId
      ),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to pause bookings');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to pause bookings',
        requestId
      ),
    };
  }
}

// Resume bookings for a branch
export async function resumeBranchBookings(
  user: AuthenticatedUser,
  branchId: string,
  requestId: string
) {
  try {
    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    if (!dbUser || !dbUser.isBusinessOwner) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.NOT_BUSINESS_OWNER,
          'Only business owners can resume bookings',
          requestId
        ),
      };
    }

    const updatedBranch = await BranchModel.findOneAndUpdate(
      { _id: branchId, user: dbUser._id },
      { $set: { pause: false } },
      { new: true }
    );

    if (!updatedBranch) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'Branch not found',
          requestId
        ),
      };
    }

    return {
      status: 200,
      body: createSuccessResponse(
        { success: 'Bookings Resumed Successfully' },
        requestId
      ),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to resume bookings');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to resume bookings',
        requestId
      ),
    };
  }
}

// Get analytics summary
async function getWeeklySummary(branchId?: string) {
  const sevenWeeksAgo = new Date();
  const last7Weeks = getLast7Weeks(sevenWeeksAgo);
  sevenWeeksAgo.setDate(sevenWeeksAgo.getDate() - 49);

  const matchStage: Record<string, unknown> = {
    date: { $gte: new Date(sevenWeeksAgo) },
  };

  if (branchId) {
    matchStage.branch = new mongoose.Types.ObjectId(branchId);
  }

  const weeklySummary = await BookingModel.aggregate([
    { $match: matchStage },
    { $group: { _id: { $week: '$date' }, count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  const formattedWeeklySummary: Record<string, { bookings: number }> = {};
  weeklySummary.forEach(({ _id, count }) => {
    formattedWeeklySummary[`Week ${_id + 1}`] = { bookings: count };
  });

  return last7Weeks.map((week) => ({
    week,
    bookings: formattedWeeklySummary[week]?.bookings || 0,
  }));
}

async function getMonthlySummary(branchId?: string) {
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

  const matchStage: Record<string, unknown> = {
    date: { $gte: twelveMonthsAgo },
  };

  if (branchId) {
    matchStage.branch = new mongoose.Types.ObjectId(branchId);
  }

  const monthlySummary = await BookingModel.aggregate([
    { $match: matchStage },
    { $group: { _id: { $month: '$date' }, count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  const formattedMonthlySummary: Record<string, { bookings: number }> = {};
  monthlySummary.forEach(({ _id, count }) => {
    formattedMonthlySummary[`${_id}`] = { bookings: count };
  });

  const last12Months = getLast12Months();
  return last12Months.map((mon) => ({
    month: mon,
    bookings:
      formattedMonthlySummary[monthToNumber[mon.substring(0, 3)]]?.bookings || 0,
  }));
}

export async function getSummaryByBranch(
  user: AuthenticatedUser,
  branchId: string,
  requestId: string
) {
  try {
    const dbUser = await UserModel.findOne({ firebaseUID: user.firebaseUID });
    if (!dbUser || !dbUser.isBusinessOwner) {
      return {
        status: 403,
        body: createErrorResponse(
          ErrorCodes.NOT_BUSINESS_OWNER,
          'Only business owners can view analytics',
          requestId
        ),
      };
    }

    let summaryByWeek;
    let summaryByMonth;

    if (branchId === 'all') {
      summaryByWeek = await getWeeklySummary();
      summaryByMonth = await getMonthlySummary();
    } else {
      summaryByWeek = await getWeeklySummary(branchId);
      summaryByMonth = await getMonthlySummary(branchId);
    }

    return {
      status: 200,
      body: createSuccessResponse(
        { summaryByMonth, summaryByWeek },
        requestId
      ),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get summary');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to get summary',
        requestId
      ),
    };
  }
}
