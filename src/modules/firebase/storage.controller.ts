import { firebaseStorage } from '../../config/firebase';
import {
  createSuccessResponse,
  createErrorResponse,
  ErrorCodes,
} from '../../lib/response';
import type { AuthenticatedUser } from '../../shared/types';
import { logger } from '../../lib/logger';

const STORAGE_BUCKET_URL = 'eatinout-57b2d.firebasestorage.app';
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

function getFileExtension(fileName: string): string {
  const parts = fileName.split('.');
  return parts.length > 1 ? parts.pop()?.toLowerCase() || '' : '';
}

// Upload file to Firebase Storage
export async function uploadFile(
  user: AuthenticatedUser | null | undefined,
  file: File,
  requestId: string
) {
  try {
    // Validate user is authenticated
    if (!user) {
      return {
        status: 401,
        body: createErrorResponse(
          ErrorCodes.UNAUTHORIZED,
          'Authentication required',
          requestId
        ),
      };
    }

    // Validate file exists
    if (!file) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'No file provided',
          requestId
        ),
      };
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'File size exceeds 5MB limit',
          requestId
        ),
      };
    }

    // Generate unique filename with sanitization
    const firstName = (user.fullName?.split(' ')[0] || 'user').replace(/[^a-zA-Z0-9]/g, '') || 'user';
    const extension = getFileExtension(file.name) || 'jpg';
    const fileName = `uploads/${firstName}_${Date.now()}.${extension}`;

    logger.info({ fileName, size: file.size, type: file.type }, 'Starting file upload');

    // Get file buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Upload to Firebase Storage with public access
    const fileRef = firebaseStorage.file(fileName);
    await fileRef.save(buffer, {
      metadata: {
        contentType: file.type || 'image/jpeg',
      },
      public: true,
    });

    // Make the file publicly accessible
    await fileRef.makePublic();

    // Generate public URL
    const publicUrl = `https://storage.googleapis.com/${STORAGE_BUCKET_URL}/${fileName}`;

    logger.info({ fileName, publicUrl, size: file.size }, 'File uploaded successfully');

    return {
      status: 200,
      body: createSuccessResponse({ url: publicUrl, filename: fileName }, requestId),
    };
  } catch (error) {
    const err = error as Error;
    logger.error({ error: err.message, stack: err.stack }, 'File upload failed');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        err.message || 'Failed to upload file',
        requestId
      ),
    };
  }
}

// Delete file from Firebase Storage
export async function deleteFile(filename: string, requestId: string) {
  try {
    const file = firebaseStorage.file(filename);
    await file.delete();

    logger.info({ filename }, 'File deleted successfully');

    return {
      status: 200,
      body: createSuccessResponse(
        { message: `Successfully deleted file: ${filename}` },
        requestId
      ),
    };
  } catch (error) {
    logger.error({ error, filename }, 'Failed to delete file');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        `Failed to delete file: ${filename}`,
        requestId
      ),
    };
  }
}
