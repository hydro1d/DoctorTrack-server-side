import { Router } from 'express';
import {
  addPatientToDoctor,
  createDoctor,
  deleteDoctor,
  getDoctorById,
  listDoctors,
  removePatientFromDoctor,
  updateDoctor,
} from '../controllers/doctor.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  createDoctorBodySchema,
  deleteDoctorQuerySchema,
  doctorIdParamSchema,
  doctorPatientParamsSchema,
  listDoctorsQuerySchema,
  updateDoctorBodySchema,
} from '../schemas/doctor.schema';
import { createDoctorPatientBodySchema } from '../schemas/patient.schema';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listDoctorsQuerySchema }), listDoctors);
router.post('/', validate({ body: createDoctorBodySchema }), createDoctor);
router.get('/:id', validate({ params: doctorIdParamSchema }), getDoctorById);
router.patch(
  '/:id',
  validate({ params: doctorIdParamSchema, body: updateDoctorBodySchema }),
  updateDoctor
);
router.delete(
  '/:id',
  validate({ params: doctorIdParamSchema, query: deleteDoctorQuerySchema }),
  deleteDoctor
);

// Nested patient actions under a specific doctor
router.post(
  '/:id/patients',
  validate({ params: doctorIdParamSchema, body: createDoctorPatientBodySchema }),
  addPatientToDoctor
);
router.delete(
  '/:id/patients/:patientId',
  validate({ params: doctorPatientParamsSchema }),
  removePatientFromDoctor
);

export default router;
