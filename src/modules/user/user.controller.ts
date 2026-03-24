import { Router, Response } from 'express';
import { authorize } from '../../middleware/authorize';
import { AuthenticatedRequest } from '../../types';
import { tenantScope } from '../../utils/tenantScope';
import { createErrorResponse } from '../../utils/errorResponse';
import { createAuditLog } from '../audit/audit.service';
import { queueEmail } from '../email/email.service';
import { prisma } from '../../config/database';

const router = Router();


router.get('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { tenantId } = req.tenantContext!;
    const users = await tenantScope.users.findMany(tenantId, {
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
    res.json({ data: users });
  } catch (error) {
    res.status(500).json(createErrorResponse('FETCH_ERROR', 'Failed to fetch users'));
  }
});


router.get('/:id', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { tenantId } = req.tenantContext!;
    const user = await tenantScope.users.findById(tenantId, req.params.id);
    if (!user) {
      res.status(404).json(createErrorResponse('USER_NOT_FOUND', 'User not found'));
      return;
    }
    res.json({ data: user });
  } catch (error) {
    res.status(500).json(createErrorResponse('FETCH_ERROR', 'Failed to fetch user'));
  }
});


router.post(
  '/',
  authorize('OWNER'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const { tenantId, userId, apiKeyPrefix } = req.tenantContext!;
      const { email, name, role } = req.body;

      if (!email || !name) {
        res.status(400).json(createErrorResponse('VALIDATION_ERROR', 'email and name are required'));
        return;
      }

      const userRole = role === 'OWNER' ? 'OWNER' : 'MEMBER';

      const existing = await tenantScope.users.findFirst(tenantId, { where: { email } });
      if (existing) {
        res.status(409).json(createErrorResponse('USER_EXISTS', 'User with this email already exists'));
        return;
      }

      const user = await tenantScope.users.create(tenantId, { email, name, role: userRole });

      
      
      await createAuditLog({
        tenantId,
        userId,
        action: 'USER_CREATED',
        resourceType: 'user',
        resourceId: user.id,
        newValue: { email, name, role: userRole },
        apiKeyPrefix,
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      });

      
      const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
      await queueEmail({
        tenantId,
        recipient: email,
        templateName: 'USER_INVITED',
        variables: {
          userName: name,
          tenantName: tenant?.name || 'Organization',
          role: userRole,
          email,
        },
      });

      res.status(201).json({ data: user });
    } catch (error) {
      console.error('User creation error:', error);
      res.status(500).json(createErrorResponse('CREATE_ERROR', 'Failed to create user'));
    }
  }
);


router.patch('/:id', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { tenantId, userId, userRole, apiKeyPrefix } = req.tenantContext!;
    const { id } = req.params;
    const { name } = req.body;

    if (userRole === 'MEMBER' && id !== userId) {
      res.status(403).json(createErrorResponse('INSUFFICIENT_PERMISSIONS', 'Members can only update their own profile'));
      return;
    }

    const existing = await tenantScope.users.findById(tenantId, id);
    if (!existing) {
      res.status(404).json(createErrorResponse('USER_NOT_FOUND', 'User not found'));
      return;
    }

    const previousValue = { name: existing.name };
    const updateData: any = {};
    if (name) updateData.name = name;

    await tenantScope.users.update(tenantId, id, updateData);
    const updated = await tenantScope.users.findById(tenantId, id);

    
    await createAuditLog({
      tenantId,
      userId,
      action: 'USER_UPDATED',
      resourceType: 'user',
      resourceId: id,
      previousValue,
      newValue: updateData,
      apiKeyPrefix,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
    });

    res.json({ data: updated });
  } catch (error) {
    res.status(500).json(createErrorResponse('UPDATE_ERROR', 'Failed to update user'));
  }
});


router.delete(
  '/:id',
  authorize('OWNER'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const { tenantId, userId, apiKeyPrefix } = req.tenantContext!;
      const { id } = req.params;

      if (id === userId) {
        res.status(400).json(createErrorResponse('CANNOT_DELETE_SELF', 'You cannot delete your own account'));
        return;
      }

      const existing = await tenantScope.users.findById(tenantId, id);
      if (!existing) {
        res.status(404).json(createErrorResponse('USER_NOT_FOUND', 'User not found'));
        return;
      }

      await tenantScope.users.delete(tenantId, id);

      
      await createAuditLog({
        tenantId,
        userId,
        action: 'USER_DELETED',
        resourceType: 'user',
        resourceId: id,
        previousValue: { email: existing.email, name: existing.name, role: existing.role },
        apiKeyPrefix,
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      });

      res.json({ data: { message: 'User deleted successfully' } });
    } catch (error) {
      res.status(500).json(createErrorResponse('DELETE_ERROR', 'Failed to delete user'));
    }
  }
);

export default router;