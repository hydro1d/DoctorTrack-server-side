import { Router } from 'express';
import { getDashboardAnalytics } from '../controllers/dashboard.controller';
import { authenticate, authorize } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { analyticsQuerySchema } from '../schemas/dashboard.schema';

const router = Router();

router.use(authenticate, authorize('admin'));

router.get(
  '/analytics',
  validate({ query: analyticsQuerySchema }),
  getDashboardAnalytics
);

export default router;
