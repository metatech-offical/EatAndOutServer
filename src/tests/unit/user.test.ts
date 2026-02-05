import { describe, expect, it, mock, beforeAll, afterAll } from 'bun:test';
import { Elysia } from 'elysia';
import { userRoutes } from '../../modules/user';

// Mock Firebase Auth
mock.module('../../config/firebase', () => ({
  firebaseAuth: {
    verifyIdToken: mock(() =>
      Promise.resolve({ uid: 'test-uid', email: 'test@example.com' })
    ),
    getUser: mock(() =>
      Promise.resolve({
        uid: 'test-uid',
        email: 'test@example.com',
        photoURL: 'https://example.com/photo.jpg',
      })
    ),
    getUserByPhoneNumber: mock(() =>
      Promise.resolve({ uid: 'test-uid', phoneNumber: '+1234567890' })
    ),
  },
}));

// Mock UserModel
const mockUser = {
  _id: 'user-id-123',
  firebaseUID: 'test-uid',
  fullName: 'Test User',
  email: 'test@example.com',
  isBusinessOwner: false,
  subscription: { active: true },
  toJSON: () => ({
    _id: 'user-id-123',
    firebaseUID: 'test-uid',
    fullName: 'Test User',
    email: 'test@example.com',
    isBusinessOwner: false,
    subscription: { active: true },
  }),
};

mock.module('../../shared/models', () => ({
  UserModel: {
    findOne: mock(() => Promise.resolve(mockUser)),
    findByIdAndUpdate: mock(() => Promise.resolve(mockUser)),
    prototype: {
      save: mock(() => Promise.resolve(mockUser)),
    },
  },
  BranchModel: {
    find: mock(() => Promise.resolve([])),
  },
}));

describe('User Routes', () => {
  const app = new Elysia()
    .derive(() => ({ requestId: 'test-request-id' }))
    .use(userRoutes);

  describe('GET /user/check-phone-number', () => {
    it('should return 200 when phone number exists', async () => {
      const response = await app.handle(
        new Request('http://localhost/user/check-phone-number?phoneNumber=1234567890')
      );

      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.success).toBe(true);
      expect(data.data.exists).toBe(true);
    });

    it('should return error for invalid phone number format', async () => {
      const response = await app.handle(
        new Request('http://localhost/user/check-phone-number?phoneNumber=123')
      );

      // Validation error for minLength
      expect(response.status).toBe(422);
    });
  });

  describe('POST /user/signup', () => {
    it('should return 201 on successful signup', async () => {
      const response = await app.handle(
        new Request('http://localhost/user/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: 'valid-token',
            fullName: 'Test User',
            postCode: '12345',
            mobileNumber: '+1234567890',
          }),
        })
      );

      expect(response.status).toBe(201);
      const data = await response.json();
      expect(data.success).toBe(true);
      expect(data.data.message).toBe('User signed up successfully!');
    });

    it('should return validation error for missing fields', async () => {
      const response = await app.handle(
        new Request('http://localhost/user/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: 'valid-token',
          }),
        })
      );

      expect(response.status).toBe(422);
    });
  });

  describe('POST /user/signup/business', () => {
    it('should return 201 on successful business signup', async () => {
      const response = await app.handle(
        new Request('http://localhost/user/signup/business', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: 'valid-token',
            fullName: 'Business Owner',
            postCode: '12345',
            mobileNumber: '+1234567890',
          }),
        })
      );

      expect(response.status).toBe(201);
      const data = await response.json();
      expect(data.success).toBe(true);
      expect(data.data.message).toBe('Business signed up successfully!');
    });
  });

  describe('POST /user/login', () => {
    it('should return 200 with user data on successful login', async () => {
      const response = await app.handle(
        new Request('http://localhost/user/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: 'valid-token',
          }),
        })
      );

      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.success).toBe(true);
      expect(data.data.email).toBe('test@example.com');
    });
  });

  describe('PUT /user', () => {
    it('should return 401 without auth header', async () => {
      const response = await app.handle(
        new Request('http://localhost/user', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: 'Updated Name',
          }),
        })
      );

      expect(response.status).toBe(401);
    });
  });
});
