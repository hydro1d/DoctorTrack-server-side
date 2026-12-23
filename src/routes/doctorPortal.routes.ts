import { Router } from 'express';
import {
  getDoctorPortalOverview,
  updateDoctorPortalProfile,
} from '../controllers/doctorPortal.controller';
import { authenticate, authorize } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { updateDoctorPortalProfileSchema } from '../schemas/doctorPortal.schema';

const router = Router();

router.use(authenticate, authorize('doctor'));

router.get('/overview', getDoctorPortalOverview);
router.patch(
  '/profile',
  validate({ body: updateDoctorPortalProfileSchema }),
  updateDoctorPortalProfile
);

export default router;
