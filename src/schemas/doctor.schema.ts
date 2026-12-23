import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), {
    message: 'Invalid ID format',
  });

export const availabilityItemSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:mm format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:mm format'),
  slotDurationMinutes: z.coerce.number().int().min(15).max(120).default(30),
  isActive: z.boolean().default(true),
});

export const doctorIdParamSchema = z.object({
  id: objectIdSchema,
});

export const deleteDoctorQuerySchema = z.object({
  cascade: z.enum(['true', 'false']).optional().default('false'),
  targetDoctorId: objectIdSchema.optional(),
});

export const doctorPatientParamsSchema = z.object({
  id: objectIdSchema,
  patientId: objectIdSchema,
});

export const doctorSlotsQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format'),
});

export const createDoctorBodySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  specialization: z.string().trim().min(2, 'Specialization is required').max(100),
  hospital: z.string().trim().min(2, 'Hospital name is required').max(150),
  phone: z.string().trim().min(7, 'Phone number is required').max(30),
  email: z.string().trim().toLowerCase().email('Please provide a valid email'),
  bio: z.string().trim().max(1000).optional(),
  experienceYears: z.coerce.number().int().min(0).max(70).optional(),
  consultationFee: z.coerce.number().min(0).max(100000).optional(),
  isAvailable: z.boolean().optional(),
  availability: z.array(availabilityItemSchema).optional(),
});

export const updateDoctorBodySchema = createDoctorBodySchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided for update' }
);

export const listDoctorsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional().default(''),
  specialization: z.string().trim().optional().default(''),
  hospital: z.string().trim().optional().default(''),
  availableOnly: z.enum(['true', 'false', '']).optional().default(''),
  startDate: z.string().trim().optional().default(''),
  endDate: z.string().trim().optional().default(''),
  sortBy: z
    .enum([
      'createdAt',
      'name',
      'specialization',
      'hospital',
      'patientCount',
      'consultationFee',
      'experienceYears',
    ])
    .optional()
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type CreateDoctorBody = z.infer<typeof createDoctorBodySchema>;
export type UpdateDoctorBody = z.infer<typeof updateDoctorBodySchema>;
export type ListDoctorsQuery = z.infer<typeof listDoctorsQuerySchema>;
export type DeleteDoctorQuery = z.infer<typeof deleteDoctorQuerySchema>;
export type DoctorSlotsQuery = z.infer<typeof doctorSlotsQuerySchema>;
