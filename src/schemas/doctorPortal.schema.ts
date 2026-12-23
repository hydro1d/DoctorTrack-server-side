import { z } from 'zod';
import { availabilityItemSchema } from './doctor.schema';

export const updateDoctorPortalProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    specialization: z.string().trim().min(2).max(100).optional(),
    hospital: z.string().trim().min(2).max(150).optional(),
    phone: z.string().trim().min(7).max(30).optional(),
    bio: z.string().trim().max(1000).optional(),
    experienceYears: z.coerce.number().int().min(0).max(70).optional(),
    consultationFee: z.coerce.number().min(0).max(100000).optional(),
    isAvailable: z.boolean().optional(),
    availability: z.array(availabilityItemSchema).min(1).max(7).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type UpdateDoctorPortalProfileBody = z.infer<
  typeof updateDoctorPortalProfileSchema
>;
