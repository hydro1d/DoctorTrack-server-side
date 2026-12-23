import { Router } from 'express';
import { sendSuccess } from '../utils/apiResponse';
import adminRoutes from './admin.routes';
import appointmentRoutes from './appointment.routes';
import authRoutes from './auth.routes';
import dashboardRoutes from './dashboard.routes';
import doctorRoutes from './doctor.routes';
import doctorPortalRoutes from './doctorPortal.routes';
import patientRoutes from './patient.routes';
import paymentRoutes from './payment.routes';
import searchRoutes from './search.routes';

const router = Router();

router.get('/health', (_req, res) => {
  return sendSuccess(res, {
    message: 'DoctTrackAppoint API is healthy',
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/auth', authRoutes);
router.use('/doctors', doctorRoutes);
router.use('/doctor-portal', doctorPortalRoutes);
router.use('/patients', patientRoutes);
router.use('/appointments', appointmentRoutes);
router.use('/payments', paymentRoutes);
router.use('/admin', adminRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/search', searchRoutes);

export default router;
