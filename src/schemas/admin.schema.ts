import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), {
    message: 'Invalid ID format',
  });

export const adminUserIdParamSchema = z.object({
  id: objectIdSchema,
});

export const listAdminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional().default(''),
  role: z.enum(['', 'patient', 'doctor', 'admin']).optional().default(''),
  isBlocked: z.enum(['', 'true', 'false']).optional().default(''),
  sortBy: z
    .enum(['createdAt', 'name', 'email', 'role'])
    .optional()
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export const updateUserRoleBodySchema = z.object({
  role: z.enum(['patient', 'doctor', 'admin']),
  specialization: z.string().trim().min(2).max(100).optional(),
  hospital: z.string().trim().min(2).max(150).optional(),
  phone: z.string().trim().max(30).optional(),
});

export const updateUserBlockBodySchema = z.object({
  isBlocked: z.boolean(),
});

export type ListAdminUsersQuery = z.infer<typeof listAdminUsersQuerySchema>;
export type UpdateUserRoleBody = z.infer<typeof updateUserRoleBodySchema>;
export type UpdateUserBlockBody = z.infer<typeof updateUserBlockBodySchema>;
