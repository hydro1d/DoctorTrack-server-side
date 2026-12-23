import type { Request, Response } from 'express';
import mongoose, { type PipelineStage } from 'mongoose';
import { ACTIVE_SLOT_STATUSES, Appointment } from '../models/Appointment';
import {
  DEFAULT_DOCTOR_AVAILABILITY,
  Doctor,
} from '../models/Doctor';
import { Patient } from '../models/Patient';
import type {
  CreateDoctorBody,
  DeleteDoctorQuery,
  DoctorSlotsQuery,
  ListDoctorsQuery,
  UpdateDoctorBody,
} from '../schemas/doctor.schema';
import type { CreateDoctorPatientBody } from '../schemas/patient.schema';
import { AppError } from '../utils/AppError';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { buildDateRangeFilter, escapeRegex } from '../utils/queryHelpers';
import { generateDoctorSlotsForDate } from '../utils/slots';

export const listDoctors = asyncHandler(async (req: Request, res: Response) => {
  const {
    page,
    limit,
    search,
    specialization,
    hospital,
    availableOnly,
    startDate,
    endDate,
    sortBy,
    sortOrder,
  } = req.query as unknown as ListDoctorsQuery;

  const match: Record<string, unknown> = {};

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    match.$or = [
      { name: regex },
      { email: regex },
      { hospital: regex },
      { specialization: regex },
    ];
  }

  if (specialization) {
    match.specialization = specialization;
  }

  if (hospital) {
    match.hospital = hospital;
  }

  if (availableOnly === 'true') {
    match.isAvailable = true;
  }

  const dateFilter = buildDateRangeFilter(startDate, endDate);
  if (dateFilter) {
    match.createdAt = dateFilter;
  }

  const sortDirection = sortOrder === 'asc' ? 1 : -1;
  const sortStage: Record<string, 1 | -1> = { [sortBy]: sortDirection, _id: -1 };
  const skip = (page - 1) * limit;

  const pipeline: PipelineStage[] = [
    { $match: match },
    {
      $lookup: {
        from: Patient.collection.name,
        localField: '_id',
        foreignField: 'doctorId',
        pipeline: [{ $project: { _id: 1 } }],
        as: 'patients',
      },
    },
    {
      $addFields: {
        patientCount: { $size: '$patients' },
      },
    },
    {
      $project: {
        patients: 0,
      },
    },
    { $sort: sortStage },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: limit }],
        totalCount: [{ $count: 'count' }],
      },
    },
  ];

  const [aggResult, specializations, hospitals] = await Promise.all([
    Doctor.aggregate(pipeline),
    Doctor.distinct('specialization'),
    Doctor.distinct('hospital'),
  ]);

  const items = aggResult[0]?.items ?? [];
  const total = aggResult[0]?.totalCount?.[0]?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return sendSuccess(res, {
    message: 'Doctors fetched successfully',
    data: {
      doctors: items,
      filters: {
        specializations: specializations.sort(),
        hospitals: hospitals.sort(),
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

export const createDoctor = asyncHandler(async (req: Request, res: Response) => {
  const payload = req.body as CreateDoctorBody;
  const doctor = await Doctor.create(payload);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Doctor created successfully',
    data: {
      doctor: {
        ...doctor.toObject(),
        patientCount: 0,
      },
    },
  });
});

export const getDoctorById = asyncHandler(async (req: Request, res: Response) => {
  const id = String(req.params.id);

  const doctor = await Doctor.findById(id).lean();
  if (!doctor) {
    throw new AppError('Doctor not found', 404);
  }

  const canViewClinicalPatients =
    req.user?.role === 'admin' ||
    (req.user?.role === 'doctor' && req.user.doctorProfileId === id);

  const [patients, totalPatientCount] = await Promise.all([
    canViewClinicalPatients
      ? Patient.find({ doctorId: new mongoose.Types.ObjectId(id) })
          .sort({ createdAt: -1 })
          .lean()
      : Promise.resolve([]),
    Patient.countDocuments({ doctorId: new mongoose.Types.ObjectId(id) }),
  ]);

  const activeCount = patients.filter((p) => p.status === 'Active').length;
  const followUpCount = patients.filter((p) => p.status === 'Follow-up').length;
  const recoveredCount = patients.filter((p) => p.status === 'Recovered').length;

  return sendSuccess(res, {
    message: 'Doctor details fetched successfully',
    data: {
      doctor: {
        ...doctor,
        patientCount: totalPatientCount,
      },
      stats: {
        totalPatients: totalPatientCount,
        activeCount,
        followUpCount,
        recoveredCount,
      },
      patients,
    },
  });
});

export const getDoctorAvailableSlots = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const { date } = req.query as unknown as DoctorSlotsQuery;

    const doctor = await Doctor.findById(id)
      .select('_id name isAvailable availability consultationFee currency')
      .lean();

    if (!doctor) {
      throw new AppError('Doctor not found', 404);
    }

    if (doctor.isAvailable === false) {
      return sendSuccess(res, {
        message: 'Doctor is currently unavailable for new bookings',
        data: {
          doctorId: id,
          date,
          isAvailable: false,
          consultationFee: doctor.consultationFee ?? 1200,
          currency: doctor.currency ?? 'BDT',
          slots: [],
        },
      });
    }

    const existingAppointments = await Appointment.find({
      doctorId: id,
      appointmentDate: date,
      status: { $in: ACTIVE_SLOT_STATUSES },
    })
      .select('timeSlot')
      .lean();

    const bookedSet = new Set(existingAppointments.map((a) => a.timeSlot));
    const schedule =
      doctor.availability && doctor.availability.length > 0
        ? doctor.availability
        : DEFAULT_DOCTOR_AVAILABILITY;
    const slots = generateDoctorSlotsForDate(schedule, date, bookedSet);

    return sendSuccess(res, {
      message: 'Doctor slots retrieved successfully',
      data: {
        doctorId: id,
        date,
        isAvailable: true,
        consultationFee: doctor.consultationFee ?? 1200,
        currency: doctor.currency ?? 'BDT',
        slots,
      },
    });
  }
);

export const updateDoctor = asyncHandler(async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const payload = req.body as UpdateDoctorBody;

  const doctor = await Doctor.findByIdAndUpdate(id, payload, {
    new: true,
    runValidators: true,
  }).lean();

  if (!doctor) {
    throw new AppError('Doctor not found', 404);
  }

  const patientCount = await Patient.countDocuments({ doctorId: doctor._id });

  return sendSuccess(res, {
    message: 'Doctor updated successfully',
    data: {
      doctor: {
        ...doctor,
        patientCount,
      },
    },
  });
});

export const deleteDoctor = asyncHandler(async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const { cascade, targetDoctorId } = req.query as unknown as DeleteDoctorQuery;

  const doctor = await Doctor.findById(id).lean();
  if (!doctor) {
    throw new AppError('Doctor not found', 404);
  }

  const assignedCount = await Patient.countDocuments({ doctorId: doctor._id });
  let reassignedPatientsCount = 0;
  let deletedPatientsCount = 0;

  if (assignedCount > 0) {
    if (targetDoctorId) {
      if (targetDoctorId === id) {
        throw new AppError(
          'Cannot reassign patients to the doctor being deleted.',
          400
        );
      }
      const targetExists = await Doctor.exists({ _id: targetDoctorId });
      if (!targetExists) {
        throw new AppError('Target reassignment doctor not found.', 404);
      }
      const updateResult = await Patient.updateMany(
        { doctorId: doctor._id },
        { $set: { doctorId: new mongoose.Types.ObjectId(targetDoctorId) } }
      );
      reassignedPatientsCount = updateResult.modifiedCount ?? assignedCount;
    } else if (cascade === 'true') {
      const deletedPatients = await Patient.deleteMany({ doctorId: doctor._id });
      deletedPatientsCount = deletedPatients.deletedCount ?? 0;
    } else {
      throw new AppError(
        `This physician has ${assignedCount} assigned patient(s). Provide targetDoctorId to reassign them or set cascade=true to remove them.`,
        409,
        {
          assignedPatientsCount: [String(assignedCount)],
        }
      );
    }
  }

  await Doctor.findByIdAndDelete(doctor._id);

  return sendSuccess(res, {
    message: 'Doctor deleted successfully',
    data: {
      deletedDoctorId: id,
      deletedPatientsCount,
      reassignedPatientsCount,
    },
  });
});

export const addPatientToDoctor = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const payload = req.body as CreateDoctorPatientBody;

    const doctorExists = await Doctor.exists({ _id: id });
    if (!doctorExists) {
      throw new AppError('Doctor not found', 404);
    }

    const patient = await Patient.create({
      ...payload,
      doctorId: id,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Patient added to doctor successfully',
      data: {
        patient: patient.toObject(),
      },
    });
  }
);

export const removePatientFromDoctor = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const patientId = String(req.params.patientId);

    const patient = await Patient.findOneAndDelete({
      _id: patientId,
      doctorId: id,
    }).lean();

    if (!patient) {
      throw new AppError('Patient not found for this doctor', 404);
    }

    return sendSuccess(res, {
      message: 'Patient removed from doctor successfully',
      data: {
        deletedPatientId: patientId,
        doctorId: id,
      },
    });
  }
);
