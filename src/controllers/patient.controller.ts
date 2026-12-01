import type { Request, Response } from 'express';
import { Doctor } from '../models/Doctor';
import { Patient } from '../models/Patient';
import type {
  CreatePatientBody,
  ListPatientsQuery,
  UpdatePatientBody,
} from '../schemas/patient.schema';
import { AppError } from '../utils/AppError';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { buildDateRangeFilter, escapeRegex } from '../utils/queryHelpers';

export const listPatients = asyncHandler(async (req: Request, res: Response) => {
  const {
    page,
    limit,
    search,
    condition,
    status,
    doctorId,
    startDate,
    endDate,
    sortBy,
    sortOrder,
  } = req.query as unknown as ListPatientsQuery;

  const filter: Record<string, unknown> = {};

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { name: regex },
      { condition: regex },
      { phone: regex },
      { email: regex },
    ];
  }

  if (condition) {
    filter.condition = condition;
  }

  if (status) {
    filter.status = status;
  }

  if (doctorId) {
    filter.doctorId = doctorId;
  }

  const dateFilter = buildDateRangeFilter(startDate, endDate);
  if (dateFilter) {
    filter.createdAt = dateFilter;
  }

  const sortDirection = sortOrder === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [patients, total, conditions, doctors] = await Promise.all([
    Patient.find(filter)
      .populate('doctorId', 'name specialization hospital')
      .sort({ [sortBy]: sortDirection, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Patient.countDocuments(filter),
    Patient.distinct('condition'),
    Doctor.find().select('_id name specialization hospital').sort({ name: 1 }).lean(),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return sendSuccess(res, {
    message: 'Patients fetched successfully',
    data: {
      patients,
      filters: {
        conditions: conditions.sort(),
        doctors,
      },
    },
    meta: {
      page,
      limit,
      total,
      totalPages,
    },
  });
});

export const createPatient = asyncHandler(async (req: Request, res: Response) => {
  const payload = req.body as CreatePatientBody;

  const doctorExists = await Doctor.exists({ _id: payload.doctorId });
  if (!doctorExists) {
    throw new AppError('Assigned doctor not found', 404);
  }

  const created = await Patient.create(payload);
  const patient = await Patient.findById(created._id)
    .populate('doctorId', 'name specialization hospital')
    .lean();

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Patient created successfully',
    data: {
      patient,
    },
  });
});

export const updatePatient = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const payload = req.body as UpdatePatientBody;

  if (payload.doctorId) {
    const doctorExists = await Doctor.exists({ _id: payload.doctorId });
    if (!doctorExists) {
      throw new AppError('Selected doctor not found', 404);
    }
  }

  const patient = await Patient.findByIdAndUpdate(id, payload, {
    new: true,
    runValidators: true,
  })
    .populate('doctorId', 'name specialization hospital')
    .lean();

  if (!patient) {
    throw new AppError('Patient not found', 404);
  }

  return sendSuccess(res, {
    message: 'Patient updated successfully',
    data: {
      patient,
    },
  });
});

export const deletePatient = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const patient = await Patient.findByIdAndDelete(id).lean();
  if (!patient) {
    throw new AppError('Patient not found', 404);
  }

  return sendSuccess(res, {
    message: 'Patient deleted successfully',
    data: {
      deletedPatientId: id,
    },
  });
});
