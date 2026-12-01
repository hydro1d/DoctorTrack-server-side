import { z } from 'zod';

export const globalSearchQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
});

export type GlobalSearchQuery = z.infer<typeof globalSearchQuerySchema>;
