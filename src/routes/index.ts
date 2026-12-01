import { Router } from 'express';
import { sendSuccess } from '../utils/apiResponse';
import authRoutes from './auth.routes';
import dashboardRoutes from './dashboard.routes';
import doctorRoutes from './doctor.routes';
import patientRoutes from './patient.routes';
import searchRoutes from './search.routes';

const router = Router();

router.get('/health', (_req, res) => {
  return sendSuccess(res, {
    message: 'DoctorTrack API is healthy',
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/auth', authRoutes);
router.use('/doctors', doctorRoutes);
router.use('/patients', patientRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/search', searchRoutes);

export default router;
