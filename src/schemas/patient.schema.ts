import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), {
    message: 'Invalid ID format',
  });

export const patientIdParamSchema = z.object({
  id: objectIdSchema,
});

const patientBaseFields = {
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  age: z.coerce.number().int().min(0, 'Age must be 0 or older').max(130, 'Age must be 130 or younger'),
  gender: z.enum(['Male', 'Female', 'Other']),
  phone: z.string().trim().min(7, 'Phone number is required').max(30),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address')
    .optional()
    .or(z.literal('')),
  condition: z.string().trim().min(2, 'Condition is required').max(120),
  status: z.enum(['Active', 'Follow-up', 'Recovered']).default('Active'),
  notes: z.string().trim().max(1000).optional().default(''),
};

export const createPatientBodySchema = z.object({
  ...patientBaseFields,
  doctorId: objectIdSchema,
});

export const createDoctorPatientBodySchema = z.object({
  ...patientBaseFields,
});

export const updatePatientBodySchema = z
  .object({
    ...patientBaseFields,
    doctorId: objectIdSchema,
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const listPatientsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional().default(''),
  condition: z.string().trim().optional().default(''),
  status: z.enum(['Active', 'Follow-up', 'Recovered', '']).optional().default(''),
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
  sortBy: z.enum(['createdAt', 'name', 'age', 'condition', 'status']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type CreatePatientBody = z.infer<typeof createPatientBodySchema>;
export type CreateDoctorPatientBody = z.infer<typeof createDoctorPatientBodySchema>;
export type UpdatePatientBody = z.infer<typeof updatePatientBodySchema>;
export type ListPatientsQuery = z.infer<typeof listPatientsQuerySchema>;
