import { Router } from 'express';
import {
  createPatient,
  deletePatient,
  listPatients,
  updatePatient,
} from '../controllers/patient.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  createPatientBodySchema,
  listPatientsQuerySchema,
  patientIdParamSchema,
  updatePatientBodySchema,
} from '../schemas/patient.schema';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listPatientsQuerySchema }), listPatients);
router.post('/', validate({ body: createPatientBodySchema }), createPatient);
router.patch(
  '/:id',
  validate({ params: patientIdParamSchema, body: updatePatientBodySchema }),
  updatePatient
);
router.delete('/:id', validate({ params: patientIdParamSchema }), deletePatient);

export default router;
