import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types';
import { createErrorResponse } from '../utils/errorResponse';


 
export function authorize(...allowedRoles: Array<'OWNER' | 'MEMBER'>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.tenantContext) {
      res.status(401).json(
        createErrorResponse('NOT_AUTHENTICATED', 'Authentication required')
      );
      return;
    }

    if (!allowedRoles.includes(req.tenantContext.userRole)) {
      res.status(403).json(
        createErrorResponse(
          'INSUFFICIENT_PERMISSIONS',
          `This action requires one of the following roles: ${allowedRoles.join(', ')}`
        )
      );
      return;
    }

    next();
  };
}