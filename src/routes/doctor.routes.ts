import { Router } from 'express';
import {
  addPatientToDoctor,
  createDoctor,
  deleteDoctor,
  getDoctorAvailableSlots,
  getDoctorById,
  listDoctors,
  removePatientFromDoctor,
  updateDoctor,
} from '../controllers/doctor.controller';
import { authenticate, authorize } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  createDoctorBodySchema,
  deleteDoctorQuerySchema,
  doctorIdParamSchema,
  doctorPatientParamsSchema,
  doctorSlotsQuerySchema,
  listDoctorsQuerySchema,
  updateDoctorBodySchema,
} from '../schemas/doctor.schema';
import { createDoctorPatientBodySchema } from '../schemas/patient.schema';

const router = Router();

router.use(authenticate);

// Browsing doctors and available booking slots is allowed for all authenticated roles
router.get('/', validate({ query: listDoctorsQuerySchema }), listDoctors);
router.get('/:id', validate({ params: doctorIdParamSchema }), getDoctorById);
router.get(
  '/:id/slots',
  validate({ params: doctorIdParamSchema, query: doctorSlotsQuerySchema }),
  getDoctorAvailableSlots
);

// Admin-only doctor directory & clinical patient mutations
router.post(
  '/',
  authorize('admin'),
  validate({ body: createDoctorBodySchema }),
  createDoctor
);
router.patch(
  '/:id',
  authorize('admin'),
  validate({ params: doctorIdParamSchema, body: updateDoctorBodySchema }),
  updateDoctor
);
router.delete(
  '/:id',
  authorize('admin'),
  validate({ params: doctorIdParamSchema, query: deleteDoctorQuerySchema }),
  deleteDoctor
);

router.post(
  '/:id/patients',
  authorize('admin'),
  validate({ params: doctorIdParamSchema, body: createDoctorPatientBodySchema }),
  addPatientToDoctor
);
router.delete(
  '/:id/patients/:patientId',
  authorize('admin'),
  validate({ params: doctorPatientParamsSchema }),
  removePatientFromDoctor
);

export default router;
