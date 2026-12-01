import { Router } from 'express';
import { getDashboardAnalytics } from '../controllers/dashboard.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { analyticsQuerySchema } from '../schemas/dashboard.schema';

const router = Router();

router.use(authenticate);

router.get(
  '/analytics',
  validate({ query: analyticsQuerySchema }),
  getDashboardAnalytics
);

export default router;
