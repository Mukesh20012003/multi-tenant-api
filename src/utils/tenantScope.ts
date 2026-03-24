import { prisma } from '../config/database';


export const tenantScope = {
  
  users: {
    findMany: (tenantId: string, args?: any) => {
      return prisma.user.findMany({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },

    findFirst: (tenantId: string, args?: any) => {
      return prisma.user.findFirst({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },

    findById: (tenantId: string, id: string) => {
      return prisma.user.findFirst({
        where: { id, tenantId },
      });
    },

    create: (tenantId: string, data: { email: string; name: string; role: 'OWNER' | 'MEMBER' }) => {
      return prisma.user.create({
        data: { ...data, tenantId },
      });
    },

    update: (tenantId: string, id: string, data: any) => {
      return prisma.user.updateMany({
        where: { id, tenantId },
        data,
      });
    },

    delete: (tenantId: string, id: string) => {
      return prisma.user.deleteMany({
        where: { id, tenantId },
      });
    },

    count: (tenantId: string, args?: any) => {
      return prisma.user.count({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },
  },

  
  apiKeys: {
    findMany: (tenantId: string, args?: any) => {
      return prisma.apiKey.findMany({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },

    findFirst: (tenantId: string, args?: any) => {
      return prisma.apiKey.findFirst({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },

    create: (tenantId: string, data: { keyHash: string; keyPrefix: string; label: string; createdByUserId: string; expiresAt?: Date }) => {
      return prisma.apiKey.create({
        data: { ...data, tenantId },
      });
    },

    update: (tenantId: string, id: string, data: any) => {
      return prisma.apiKey.updateMany({
        where: { id, tenantId },
        data,
      });
    },
  },

  
  auditLogs: {
    findMany: (tenantId: string, args?: any) => {
      return prisma.auditLog.findMany({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },

    create: (tenantId: string, data: {
      userId?: string;
      action: string;
      resourceType: string;
      resourceId?: string;
      previousValue?: any;
      newValue?: any;
      apiKeyPrefix?: string;
      ipAddress?: string;
      chainHash: string;
      previousHash?: string;
      sequence: number;
    }) => {
      return prisma.auditLog.create({
        data: { ...data, tenantId },
      });
    },

    count: (tenantId: string, args?: any) => {
      return prisma.auditLog.count({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },

    findFirst: (tenantId: string, args?: any) => {
      return prisma.auditLog.findFirst({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },
  },

  
  emailLogs: {
    findMany: (tenantId: string, args?: any) => {
      return prisma.emailLog.findMany({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },

    create: (tenantId: string, data: {
      recipient: string;
      template: string;
      subject: string;
      status?: 'QUEUED' | 'SENT' | 'FAILED' | 'DEAD';
    }) => {
      return prisma.emailLog.create({
        data: { ...data, tenantId },
      });
    },

    update: (tenantId: string, id: string, data: any) => {
      return prisma.emailLog.updateMany({
        where: { id, tenantId },
        data,
      });
    },

    count: (tenantId: string, args?: any) => {
      return prisma.emailLog.count({
        ...args,
        where: { ...args?.where, tenantId },
      });
    },
  },
};