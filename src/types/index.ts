import { Request } from 'express';

export interface TenantContext {
  tenantId: string;
  userId: string;
  userRole: 'OWNER' | 'MEMBER';
  apiKeyPrefix: string;
}

export interface AuthenticatedRequest extends Request {
  tenantContext?: TenantContext;
}

export interface PaginationCursor {
  cursor?: string;
  limit: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    nextCursor: string | null;
    hasMore: boolean;
    limit: number;
  };
}