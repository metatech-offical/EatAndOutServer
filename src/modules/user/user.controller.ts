import { firebaseAuth } from '../../config/firebase';
import { UserModel, BranchModel } from '../../shared/models';
import {
  createSuccessResponse,
  createErrorResponse,
  ErrorCodes,
} from '../../lib/response';
import type { IUser, AuthenticatedUser } from '../../shared/types';
import { logger } from '../../lib/logger';
import { createProfileUpdateNotification } from '../notification';

// Check if phone number exists in Firebase
export async function checkPhoneNumber(
  phoneNumber: string,
  requestId: string
) {
  try {
    const formatNumber = `+${phoneNumber}`;
    const data = await firebaseAuth.getUserByPhoneNumber(formatNumber);

    if (!data) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'Phone number not found',
          requestId
        ),
      };
    }

    return {
      status: 200,
      body: createSuccessResponse({ data, exists: true }, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Error checking phone number');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Server error occurred',
        requestId
      ),
    };
  }
}

// User signup
export async function signupUser(
  idToken: string,
  fullName: string,
  postCode: string,
  mobileNumber: string,
  requestId: string
) {
  try {
    const decodedToken = await firebaseAuth.verifyIdToken(idToken);
    const userRecord = await firebaseAuth.getUser(decodedToken.uid);

    // Get email from Firebase (linked account will have email)
    const email = userRecord.email || decodedToken.email;
    if (!email) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Email is required. Please complete the signup process.',
          requestId
        ),
      };
    }

    // Check if user already exists
    const existingUser = await UserModel.findOne({
      $or: [
        { email },
        { firebaseUID: userRecord.uid },
        { mobileNumber },
      ],
    });

    if (existingUser) {
      return {
        status: 409,
        body: createErrorResponse(
          ErrorCodes.CONFLICT,
          'User already exists. Please login instead.',
          requestId
        ),
      };
    }

    const userData: Partial<IUser> = {
      firebaseUID: userRecord.uid,
      fullName,
      profilePic: userRecord.photoURL || '',
      postCode,
      email,
      mobileNumber,
      isBusinessOwner: false,
    };

    const newUser = new UserModel(userData);
    await newUser.save();

    logger.info({ userId: newUser._id, email }, 'User signed up successfully');

    return {
      status: 201,
      body: createSuccessResponse(
        { message: 'User signed up successfully!' },
        requestId
      ),
    };
  } catch (error: unknown) {
    // Handle MongoDB duplicate key error (code 11000)
    // Check various error structures for compatibility
    const err = error as Record<string, unknown>;
    const isDuplicateKeyError =
      err.code === 11000 ||
      (err.name === 'MongoServerError' && err.code === 11000) ||
      (typeof err.message === 'string' && err.message.includes('duplicate key'));

    if (isDuplicateKeyError) {
      // Determine which field caused the duplicate
      const keyPattern = err.keyPattern as Record<string, unknown> | undefined;
      let fieldName = 'user';
      if (keyPattern?.mobileNumber) fieldName = 'phone number';
      else if (keyPattern?.email) fieldName = 'email';

      logger.warn({ keyPattern }, 'Duplicate user signup attempt');
      return {
        status: 409,
        body: createErrorResponse(
          ErrorCodes.CONFLICT,
          `This ${fieldName} is already registered. Please login instead.`,
          requestId
        ),
      };
    }

    logger.error({ error }, 'User signup failed');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Signup failed. Please try again.',
        requestId
      ),
    };
  }
}

// Business owner signup
export async function signupBusiness(
  idToken: string,
  fullName: string,
  postCode: string,
  mobileNumber: string,
  requestId: string
) {
  try {
    const decodedToken = await firebaseAuth.verifyIdToken(idToken);
    const userRecord = await firebaseAuth.getUser(decodedToken.uid);

    // Get email from Firebase (linked account will have email)
    const email = userRecord.email || decodedToken.email;
    if (!email) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Email is required. Please complete the signup process.',
          requestId
        ),
      };
    }

    // Check if user already exists
    const existingUser = await UserModel.findOne({
      $or: [
        { email },
        { firebaseUID: userRecord.uid },
        { mobileNumber },
      ],
    });

    if (existingUser) {
      return {
        status: 409,
        body: createErrorResponse(
          ErrorCodes.CONFLICT,
          'User already exists. Please login instead.',
          requestId
        ),
      };
    }

    const userData: Partial<IUser> = {
      firebaseUID: userRecord.uid,
      fullName,
      profilePic: userRecord.photoURL || '',
      postCode,
      email,
      mobileNumber,
      isBusinessOwner: true,
    };

    const newUser = new UserModel(userData);
    await newUser.save();

    logger.info({ userId: newUser._id, email }, 'Business signed up successfully');

    return {
      status: 201,
      body: createSuccessResponse(
        { message: 'Business signed up successfully!' },
        requestId
      ),
    };
  } catch (error: unknown) {
    // Handle MongoDB duplicate key error (code 11000)
    const err = error as Record<string, unknown>;
    const isDuplicateKeyError =
      err.code === 11000 ||
      (err.name === 'MongoServerError' && err.code === 11000) ||
      (typeof err.message === 'string' && err.message.includes('duplicate key'));

    if (isDuplicateKeyError) {
      const keyPattern = err.keyPattern as Record<string, unknown> | undefined;
      let fieldName = 'user';
      if (keyPattern?.mobileNumber) fieldName = 'phone number';
      else if (keyPattern?.email) fieldName = 'email';

      logger.warn({ keyPattern }, 'Duplicate business signup attempt');
      return {
        status: 409,
        body: createErrorResponse(
          ErrorCodes.CONFLICT,
          `This ${fieldName} is already registered. Please login instead.`,
          requestId
        ),
      };
    }

    logger.error({ error }, 'Business signup failed');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Signup failed. Please try again.',
        requestId
      ),
    };
  }
}

// User login
export async function loginUser(idToken: string, requestId: string) {
  try {
    const decodedToken = await firebaseAuth.verifyIdToken(idToken);
    const userRecord = await firebaseAuth.getUser(decodedToken.uid);

    // Find user by firebaseUID first, then by email
    // This handles linked accounts (phone + email) properly
    let user = await UserModel.findOne({ firebaseUID: userRecord.uid });

    // Fallback: find by email if firebaseUID not found
    if (!user && (userRecord.email || decodedToken.email)) {
      const email = userRecord.email || decodedToken.email;
      user = await UserModel.findOne({ email });

      // If found by email, update the firebaseUID to match current token
      if (user && user.firebaseUID !== userRecord.uid) {
        user.firebaseUID = userRecord.uid;
        await user.save();
        logger.info({ userId: user._id }, 'Updated firebaseUID for user');
      }
    }

    if (!user) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.USER_NOT_FOUND,
          'User not found. Please sign up first.',
          requestId
        ),
      };
    }

    let fetchedUser: Record<string, unknown> = user.toJSON();

    // If business owner, include branch IDs
    if (user.isBusinessOwner) {
      const branches = await BranchModel.find({ user: user._id }, { _id: 1 });
      if (branches.length) {
        fetchedUser = {
          ...fetchedUser,
          branches: branches.map((branch) => branch._id),
        };
      }
    }

    return {
      status: 200,
      body: createSuccessResponse(fetchedUser, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Login failed');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Login failed. Please try again.',
        requestId
      ),
    };
  }
}

// Update user profile
export async function updateUser(
  user: AuthenticatedUser,
  updates: {
    fullName?: string;
    postCode?: string;
    profilePic?: string;
    building?: string;
    street?: string;
    address?: string;
  },
  requestId: string
) {
  try {
    // Build update object with only defined values
    const updateFields: Record<string, unknown> = {};
    const updatedFieldNames: string[] = [];

    if (updates.fullName !== undefined) {
      updateFields.fullName = updates.fullName;
      updatedFieldNames.push('fullName');
    }
    if (updates.postCode !== undefined) {
      updateFields.postCode = updates.postCode;
      updatedFieldNames.push('postCode');
    }
    if (updates.profilePic !== undefined) {
      updateFields.profilePic = updates.profilePic;
      updatedFieldNames.push('profilePic');
    }
    if (updates.building !== undefined) {
      updateFields.building = updates.building;
      updatedFieldNames.push('building');
    }
    if (updates.street !== undefined) {
      updateFields.street = updates.street;
      updatedFieldNames.push('street');
    }
    if (updates.address !== undefined) {
      updateFields.address = updates.address;
      updatedFieldNames.push('address');
    }

    const updatedUser = await UserModel.findByIdAndUpdate(
      user._id.toString(),
      updateFields,
      { new: true }
    );

    if (!updatedUser) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.USER_NOT_FOUND,
          'User not found',
          requestId
        ),
      };
    }

    // Create notification for profile update (use the first updated field)
    if (updatedFieldNames.length > 0) {
      // Create a single notification for the primary field updated
      const primaryField = updatedFieldNames[0];
      await createProfileUpdateNotification(user._id.toString(), primaryField);
    }

    let fetchedUser: Record<string, unknown> = updatedUser.toJSON();

    // If business owner, include branches
    if (user.isBusinessOwner) {
      const branches = await BranchModel.find({ user: user._id });
      if (branches.length) {
        fetchedUser = { ...fetchedUser, branches };
      }
    }

    return {
      status: 200,
      body: createSuccessResponse(fetchedUser, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Update user failed');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Update failed. Please try again.',
        requestId
      ),
    };
  }
}
