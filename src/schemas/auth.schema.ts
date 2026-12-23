import { z } from 'zod';

export const loginBodySchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters'),
});

export const registerBodySchema = z
  .object({
    name: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(100),
    email: z
      .string({ required_error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address'),
    password: z
      .string({ required_error: 'Password is required' })
      .min(6, 'Password must be at least 6 characters')
      .max(128),
    phone: z.string().trim().max(30).optional().default(''),
    age: z.coerce.number().int().min(0).max(130).optional(),
    gender: z.enum(['Male', 'Female', 'Other']).optional(),
  })
  .strict(); // Rejects unauthorized fields like role or isBlocked

export const updateProfileBodySchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().max(30).optional(),
    age: z.coerce.number().int().min(0).max(130).optional(),
    gender: z.enum(['Male', 'Female', 'Other']).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one profile field must be provided',
  });

export type LoginBody = z.infer<typeof loginBodySchema>;
export type RegisterBody = z.infer<typeof registerBodySchema>;
export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>;
