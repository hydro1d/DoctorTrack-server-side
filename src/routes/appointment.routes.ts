import { Router } from 'express';
import {
  createAppointment,
  deleteAppointment,
  getAppointmentById,
  listAppointments,
  updateAppointmentStatus,
} from '../controllers/appointment.controller';
import { authenticate, authorize } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  appointmentIdParamSchema,
  createAppointmentBodySchema,
  listAppointmentsQuerySchema,
  updateAppointmentStatusBodySchema,
} from '../schemas/appointment.schema';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listAppointmentsQuerySchema }), listAppointments);
router.post(
  '/',
  authorize('patient'),
  validate({ body: createAppointmentBodySchema }),
  createAppointment
);
router.get(
  '/:id',
  validate({ params: appointmentIdParamSchema }),
  getAppointmentById
);
router.patch(
  '/:id/status',
  validate({
    params: appointmentIdParamSchema,
    body: updateAppointmentStatusBodySchema,
  }),
  updateAppointmentStatus
);
router.delete(
  '/:id',
  authorize('patient', 'admin'),
  validate({ params: appointmentIdParamSchema }),
  deleteAppointment
);

export default router;
