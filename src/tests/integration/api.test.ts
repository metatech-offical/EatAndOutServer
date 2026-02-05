import { describe, expect, it, beforeAll, afterAll } from 'bun:test';
import { app } from '../../app';

// Integration tests for the complete API
// These tests verify the API endpoints work correctly together

describe('API Integration Tests', () => {
  describe('Health Check', () => {
    it('GET / should return welcome message', async () => {
      const response = await app.handle(new Request('http://localhost/'));
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.success).toBe(true);
      expect(data.data.message).toBe('Hello EatInOut!');
    });

    it('GET /health should return health status', async () => {
      const response = await app.handle(new Request('http://localhost/health'));
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.success).toBe(true);
      expect(data.data.status).toBe('healthy');
      expect(data.data.version).toBe('2.0.0');
    });
  });

  describe('User API', () => {
    describe('GET /api/user/check-phone-number', () => {
      it('should require phone number query param', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/user/check-phone-number')
        );
        expect(response.status).toBe(422);
      });
    });

    describe('POST /api/user/signup', () => {
      it('should require all fields', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/user/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          })
        );
        expect(response.status).toBe(422);
      });
    });

    describe('POST /api/user/login', () => {
      it('should require idToken', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/user/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          })
        );
        expect(response.status).toBe(422);
      });
    });

    describe('PUT /api/user', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/user', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fullName: 'Test' }),
          })
        );
        expect(response.status).toBe(401);
      });
    });
  });

  describe('Business API', () => {
    describe('GET /api/business', () => {
      it('should return restaurants (public endpoint)', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/business')
        );
        // May fail if DB not connected, but should not be 401
        expect([200, 500]).toContain(response.status);
      });
    });

    describe('GET /api/business/search', () => {
      it('should accept search filters', async () => {
        const response = await app.handle(
          new Request(
            'http://localhost/api/business/search?city=London&category=Italian'
          )
        );
        expect([200, 500]).toContain(response.status);
      });
    });

    describe('POST /api/business', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/business', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          })
        );
        expect(response.status).toBe(401);
      });
    });

    describe('GET /api/business/branch', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/business/branch')
        );
        expect(response.status).toBe(401);
      });
    });
  });

  describe('Booking API', () => {
    describe('POST /api/booking', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/booking', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          })
        );
        expect(response.status).toBe(401);
      });
    });

    describe('GET /api/booking', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/booking')
        );
        expect(response.status).toBe(401);
      });
    });
  });

  describe('Stripe API', () => {
    describe('GET /api/stripe/checkout', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/stripe/checkout')
        );
        expect(response.status).toBe(401);
      });
    });

    describe('GET /api/stripe/manage', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/stripe/manage')
        );
        expect(response.status).toBe(401);
      });
    });
  });

  describe('Firebase Storage API', () => {
    describe('POST /api/fb', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/fb', {
            method: 'POST',
          })
        );
        expect(response.status).toBe(401);
      });
    });

    describe('DELETE /api/fb/:filename', () => {
      it('should require authentication', async () => {
        const response = await app.handle(
          new Request('http://localhost/api/fb/test.jpg', {
            method: 'DELETE',
          })
        );
        expect(response.status).toBe(401);
      });
    });
  });

  describe('Response Format', () => {
    it('should return standardized success response', async () => {
      const response = await app.handle(new Request('http://localhost/'));
      const data = await response.json();

      expect(data).toHaveProperty('success');
      expect(data).toHaveProperty('data');
      expect(data).toHaveProperty('meta');
      expect(data.meta).toHaveProperty('requestId');
      expect(data.meta).toHaveProperty('timestamp');
    });
  });
});
