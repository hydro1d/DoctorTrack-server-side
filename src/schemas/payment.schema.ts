import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), {
    message: 'Invalid ID format',
  });

export const initiatePaymentBodySchema = z.object({
  appointmentId: objectIdSchema,
});

export const verifyPaymentParamsSchema = z.object({
  tranId: z.string().trim().min(4),
});

export const verifyPaymentBodySchema = z.object({
  valId: z.string().trim().min(4, 'Gateway validation ID (valId) is required'),
});

export const listPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional().default(''),
  status: z
    .enum(['', 'Pending', 'Paid', 'Failed', 'Cancelled', 'Refunded'])
    .optional()
    .default(''),
  startDate: z.string().trim().optional().default(''),
  endDate: z.string().trim().optional().default(''),
  sortBy: z
    .enum(['createdAt', 'amount', 'status'])
    .optional()
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type InitiatePaymentBody = z.infer<typeof initiatePaymentBodySchema>;
export type VerifyPaymentBody = z.infer<typeof verifyPaymentBodySchema>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
