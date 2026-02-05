import { Elysia, t } from 'elysia';
import { verifyFirebaseToken } from '../../middleware';
import { createErrorResponse, ErrorCodes } from '../../lib/response';
import {
  addBranch,
  getBranches,
  editBranch,
  getAllRestaurants,
  getRestaurant,
  searchRestaurants,
  getBookings,
  getBookingsByBranch,
  pauseBranchBookings,
  resumeBranchBookings,
  getSummaryByBranch,
} from './business.controller';

// Schema definitions for validation
const coordinatesSchema = t.Object({
  lat: t.Number({ minimum: -90, maximum: 90 }),
  lon: t.Number({ minimum: -180, maximum: 180 }),
});

const imagesSchema = t.Object({
  logo: t.String(),
  storefront: t.String(),
  others: t.Optional(t.Array(t.String())),
});

const categoriesSchema = t.Object({
  primary: t.String(),
  secondary: t.Optional(t.String()),
});

const operationalHoursSchema = t.Object({
  from: t.String(),
  to: t.String(),
});

const ageAllowedSchema = t.Object({
  adult: t.Boolean(),
  kids: t.Boolean(),
});

const offerSchema = t.Object({
  type: t.String(),
  timeslot: t.Union([
    t.Literal('morning'),
    t.Literal('afternoon'),
    t.Literal('evening'),
  ]),
  // Accept both lowercase and capitalized day names
  dayOfWeek: t.Union([
    t.Literal('Monday'),
    t.Literal('Tuesday'),
    t.Literal('Wednesday'),
    t.Literal('Thursday'),
    t.Literal('Friday'),
    t.Literal('Saturday'),
    t.Literal('Sunday'),
    t.Literal('monday'),
    t.Literal('tuesday'),
    t.Literal('wednesday'),
    t.Literal('thursday'),
    t.Literal('friday'),
    t.Literal('saturday'),
    t.Literal('sunday'),
  ]),
});

const branchCreateSchema = t.Object({
  businessName: t.String(),
  postCode: t.String({ maxLength: 10 }),
  buildingNameOrNumber: t.String(),
  coordinates: coordinatesSchema,
  description: t.String({ maxLength: 250 }),
  contactTelephone: t.String(),
  contactEmail: t.String(),
  websiteUrl: t.String(),
  hygieneRatingLink: t.Optional(t.String()),
  instagramLink: t.Optional(t.String()),
  facebookLink: t.Optional(t.String()),
  categories: categoriesSchema,
  images: imagesSchema,
  offers: t.Array(offerSchema),
  operationalHours: operationalHoursSchema,
  menuPdf: t.String(),
  menuPdfName: t.String(),
  ageAllowed: ageAllowedSchema,
});

// Helper to verify auth and subscription inline
async function verifyAuthAndSubscription(
  authHeader: string | null,
  requestId: string,
  requireSubscription: boolean = true
) {
  const user = await verifyFirebaseToken(authHeader);

  if (!user) {
    return {
      error: {
        status: 401,
        body: createErrorResponse(ErrorCodes.UNAUTHORIZED, 'Authentication required', requestId),
      },
      user: null,
    };
  }

  if (requireSubscription && !user.subscription?.active) {
    return {
      error: {
        status: 403,
        body: createErrorResponse(ErrorCodes.SUBSCRIPTION_INACTIVE, 'Active subscription required', requestId),
      },
      user: null,
    };
  }

  return { error: null, user };
}

export const businessRoutes = new Elysia({ prefix: '/business' })
  // Public routes (IMPORTANT: search must come BEFORE :branchId to fix route ordering bug)
  .get(
    '/',
    async ({ requestId }) => {
      const result = await getAllRestaurants(requestId);
      return result.body;
    },
    {
      detail: {
        tags: ['Business'],
        summary: 'Get all restaurants',
      },
    }
  )

  // Search MUST be before :branchId (fixes route ordering issue)
  .get(
    '/search',
    async ({ query, requestId }) => {
      const result = await searchRestaurants(
        {
          city: query.city,
          pincode: query.pincode,
          category: query.category,
          offer: query.offer,
        },
        requestId
      );
      return result.body;
    },
    {
      query: t.Object({
        city: t.Optional(t.String()),
        pincode: t.Optional(t.String()),
        category: t.Optional(t.String()),
        offer: t.Optional(t.String()),
      }),
      detail: {
        tags: ['Business'],
        summary: 'Search restaurants with filters',
      },
    }
  )

  // Get branches for current user (requires auth + subscription)
  .get(
    '/branch',
    async ({ request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuthAndSubscription(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await getBranches(user!, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Business'],
        summary: 'Get branches for current business owner',
      },
    }
  )

  // Get all bookings (requires auth + subscription)
  .get(
    '/booking',
    async ({ request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuthAndSubscription(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await getBookings(user!, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Business'],
        summary: 'Get all bookings for business owner',
      },
    }
  )

  // Get bookings by branch (requires auth + subscription)
  .get(
    '/booking/:branchId',
    async ({ params, request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuthAndSubscription(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await getBookingsByBranch(user!, params.branchId, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        branchId: t.String(),
      }),
      detail: {
        tags: ['Business'],
        summary: 'Get bookings for specific branch',
      },
    }
  )

  // Pause bookings (requires auth + subscription)
  .patch(
    '/booking/pause/:branchId',
    async ({ params, body, request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuthAndSubscription(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await pauseBranchBookings(
        user!,
        params.branchId,
        new Date(body.fromDate),
        new Date(body.toDate),
        requestId
      );
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        branchId: t.String(),
      }),
      body: t.Object({
        fromDate: t.String(),
        toDate: t.String(),
      }),
      detail: {
        tags: ['Business'],
        summary: 'Pause bookings for a branch',
      },
    }
  )

  // Resume bookings (requires auth + subscription)
  .patch(
    '/booking/resume/:branchId',
    async ({ params, request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuthAndSubscription(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await resumeBranchBookings(user!, params.branchId, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        branchId: t.String(),
      }),
      detail: {
        tags: ['Business'],
        summary: 'Resume bookings for a branch',
      },
    }
  )

  // Get summary/analytics (requires auth + subscription)
  .get(
    '/summary/:branchId',
    async ({ params, request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuthAndSubscription(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await getSummaryByBranch(user!, params.branchId, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        branchId: t.String(),
      }),
      detail: {
        tags: ['Business'],
        summary: 'Get analytics summary',
      },
    }
  )

  // Get single restaurant (requires auth only, no subscription)
  .get(
    '/:branchId',
    async ({ params, request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error } = await verifyAuthAndSubscription(authHeader, requestId, false);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await getRestaurant(params.branchId, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        branchId: t.String(),
      }),
      detail: {
        tags: ['Business'],
        summary: 'Get restaurant by ID',
      },
    }
  )

  // Add branch (requires auth + subscription)
  .post(
    '/',
    async ({ body, request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuthAndSubscription(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await addBranch(user!, body, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      body: branchCreateSchema,
      detail: {
        tags: ['Business'],
        summary: 'Add new branch',
      },
    }
  )

  // Edit branch (requires auth + subscription)
  .put(
    '/:branchId',
    async ({ params, body, request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuthAndSubscription(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await editBranch(user!, params.branchId, body, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        branchId: t.String(),
      }),
      body: t.Partial(branchCreateSchema),
      detail: {
        tags: ['Business'],
        summary: 'Edit branch details',
      },
    }
  );
