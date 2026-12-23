import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), {
    message: 'Invalid ID format',
  });

export const appointmentIdParamSchema = z.object({
  id: objectIdSchema,
});

export const createAppointmentBodySchema = z.object({
  doctorId: objectIdSchema,
  appointmentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format'),
  timeSlot: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Time slot must use HH:mm format'),
  reason: z
    .string()
    .trim()
    .min(3, 'Please describe the reason for your visit (min 3 characters)')
    .max(500),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const updateAppointmentStatusBodySchema = z.object({
  status: z.enum([
    'Pending',
    'Payment Pending',
    'Paid',
    'Approved',
    'Declined',
    'Completed',
    'Cancelled',
    'Refunded',
  ]),
  doctorNotes: z.string().trim().max(1000).optional(),
  cancellationReason: z.string().trim().max(500).optional(),
});

export const listAppointmentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional().default(''),
  status: z
    .enum([
      '',
      'Pending',
      'Payment Pending',
      'Paid',
      'Approved',
      'Declined',
      'Completed',
      'Cancelled',
      'Refunded',
    ])
    .optional()
    .default(''),
  paymentStatus: z
    .enum(['', 'Unpaid', 'Pending', 'Paid', 'Failed', 'Cancelled', 'Refunded'])
    .optional()
    .default(''),
  doctorId: z
    .string()
    .trim()
    .refine((val) => val === '' || mongoose.Types.ObjectId.isValid(val), {
      message: 'Invalid doctorId format',
    })
    .optional()
    .default(''),
  startDate: z.string().trim().optional().default(''),
  endDate: z.string().trim().optional().default(''),
  sortBy: z
    .enum(['slotStartAt', 'createdAt', 'consultationFee', 'status'])
    .optional()
    .default('slotStartAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type CreateAppointmentBody = z.infer<typeof createAppointmentBodySchema>;
export type UpdateAppointmentStatusBody = z.infer<
  typeof updateAppointmentStatusBodySchema
>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;
