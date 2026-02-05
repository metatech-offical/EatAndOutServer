import { Elysia, t } from 'elysia';
import { authMiddleware, authRateLimiter } from '../../middleware';
import {
  checkPhoneNumber,
  signupUser,
  signupBusiness,
  loginUser,
  updateUser,
} from './user.controller';

export const userRoutes = new Elysia({ prefix: '/user' })
  // Check phone number - public endpoint
  .get(
    '/check-phone-number',
    async ({ query, requestId }) => {
      const result = await checkPhoneNumber(
        query.phoneNumber as string,
        requestId
      );
      return result.body;
    },
    {
      query: t.Object({
        phoneNumber: t.String({ minLength: 10 }),
      }),
      detail: {
        tags: ['User'],
        summary: 'Check if phone number exists',
      },
    }
  )

  // User signup - public endpoint with rate limiting
  .use(authRateLimiter)
  .post(
    '/signup',
    async ({ body, requestId, set }) => {
      const result = await signupUser(
        body.idToken,
        body.fullName,
        body.postCode,
        body.mobileNumber,
        requestId
      );
      set.status = result.status;
      return result.body;
    },
    {
      body: t.Object({
        idToken: t.String(),
        fullName: t.String(),
        postCode: t.String(),
        mobileNumber: t.String(),
      }),
      detail: {
        tags: ['User'],
        summary: 'Register new user',
      },
    }
  )

  // Business owner signup - public endpoint with rate limiting
  .post(
    '/signup/business',
    async ({ body, requestId, set }) => {
      const result = await signupBusiness(
        body.idToken,
        body.fullName,
        body.postCode,
        body.mobileNumber,
        requestId
      );
      set.status = result.status;
      return result.body;
    },
    {
      body: t.Object({
        idToken: t.String(),
        fullName: t.String(),
        postCode: t.String(),
        mobileNumber: t.String(),
      }),
      detail: {
        tags: ['User'],
        summary: 'Register new business owner',
      },
    }
  )

  // Login - public endpoint with rate limiting
  .post(
    '/login',
    async ({ body, requestId, set }) => {
      const result = await loginUser(body.idToken, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      body: t.Object({
        idToken: t.String(),
      }),
      detail: {
        tags: ['User'],
        summary: 'Login user',
      },
    }
  )

  // Update user - protected endpoint
  .use(authMiddleware)
  .put(
    '/',
    async ({ body, user, requestId, set }) => {
      if (!user) {
        set.status = 401;
        return { success: false, error: { code: 'UNAUTHORIZED', message: 'User not authenticated' } };
      }
      const result = await updateUser(user, body, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      body: t.Object({
        fullName: t.Optional(t.String()),
        postCode: t.Optional(t.String()),
        profilePic: t.Optional(t.String()),
        building: t.Optional(t.String()),
        street: t.Optional(t.String()),
        address: t.Optional(t.String()),
      }),
      detail: {
        tags: ['User'],
        summary: 'Update user profile',
      },
    }
  );
