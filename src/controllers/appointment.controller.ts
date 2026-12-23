import type { Request, Response } from 'express';
import {
  ACTIVE_SLOT_STATUSES,
  Appointment,
  type AppointmentStatus,
} from '../models/Appointment';
import {
  DEFAULT_DOCTOR_AVAILABILITY,
  Doctor,
} from '../models/Doctor';
import { Payment } from '../models/Payment';
import { User } from '../models/User';
import type {
  CreateAppointmentBody,
  ListAppointmentsQuery,
  UpdateAppointmentStatusBody,
} from '../schemas/appointment.schema';
import { AppError } from '../utils/AppError';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { buildDateRangeFilter, escapeRegex } from '../utils/queryHelpers';
import { buildSlotTimestamp, generateDoctorSlotsForDate } from '../utils/slots';

async function resolveDoctorIdForRequest(req: Request): Promise<string | null> {
  if (req.user?.doctorProfileId) return req.user.doctorProfileId;
  if (req.user?.role === 'doctor') {
    const doc = await Doctor.findOne({ email: req.user.email.toLowerCase() })
      .select('_id')
      .lean();
    if (doc) {
      await User.findByIdAndUpdate(req.user.id, { doctorProfileId: doc._id });
      return doc._id.toString();
    }
  }
  return null;
}

export const createAppointment = asyncHandler(
  async (req: Request, res: Response) => {
    const { doctorId, appointmentDate, timeSlot, reason, notes } =
      req.body as CreateAppointmentBody;

    const doctor = await Doctor.findById(doctorId).lean();
    if (!doctor) {
      throw new AppError('Selected doctor not found.', 404);
    }

    if (doctor.isAvailable === false) {
      throw new AppError(
        'This physician is currently not accepting new appointments.',
        400
      );
    }

    const slotStartAt = buildSlotTimestamp(appointmentDate, timeSlot);
    if (Number.isNaN(slotStartAt.getTime())) {
      throw new AppError('Invalid appointment date or time slot.', 400);
    }

    if (slotStartAt.getTime() <= Date.now()) {
      throw new AppError(
        'Cannot book an appointment for a past date or time slot.',
        400
      );
    }

    // Validate slot matches doctor's configured availability schedule
    const schedule =
      doctor.availability && doctor.availability.length > 0
        ? doctor.availability
        : DEFAULT_DOCTOR_AVAILABILITY;
    const validSlots = generateDoctorSlotsForDate(
      schedule,
      appointmentDate,
      new Set<string>()
    );
    const matchedSlot = validSlots.find((s) => s.time === timeSlot);
    if (!matchedSlot) {
      throw new AppError(
        'Selected time slot is outside the physician’s configured availability.',
        400
      );
    }

    // Pre-check double booking before create (and unique partial index enforces atomicity)
    const existing = await Appointment.exists({
      doctorId,
      appointmentDate,
      timeSlot,
      status: { $in: ACTIVE_SLOT_STATUSES },
    });

    if (existing) {
      throw new AppError(
        'This time slot has already been booked. Please select another time.',
        409
      );
    }

    const fee = doctor.consultationFee ?? 1200;
    const initialStatus: AppointmentStatus =
      fee > 0 ? 'Payment Pending' : 'Pending';
    const initialPaymentStatus = fee > 0 ? 'Unpaid' : 'Paid';

    let created;
    try {
      created = await Appointment.create({
        patientUserId: req.user!.id,
        doctorId,
        appointmentDate,
        timeSlot,
        slotStartAt,
        reason,
        notes,
        consultationFee: fee,
        currency: doctor.currency ?? 'BDT',
        status: initialStatus,
        paymentStatus: initialPaymentStatus,
      });
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 11000
      ) {
        throw new AppError(
          'This time slot was just booked by another patient. Please pick another slot.',
          409
        );
      }
      throw err;
    }

    const populated = await Appointment.findById(created._id)
      .populate('doctorId', 'name specialization hospital consultationFee currency')
      .populate('patientUserId', 'name email phone age gender')
      .lean();

    return sendSuccess(res, {
      statusCode: 201,
      message:
        fee > 0
          ? 'Appointment slot reserved. Complete payment to submit for doctor approval.'
          : 'Appointment request submitted successfully.',
      data: {
        appointment: populated,
      },
    });
  }
);

export const listAppointments = asyncHandler(
  async (req: Request, res: Response) => {
    const {
      page,
      limit,
      search,
      status,
      paymentStatus,
      doctorId,
      startDate,
      endDate,
      sortBy,
      sortOrder,
    } = req.query as unknown as ListAppointmentsQuery;

    const filter: Record<string, unknown> = {};

    // Role-based data scoping enforced strictly on server
    if (req.user!.role === 'patient') {
      filter.patientUserId = req.user!.id;
    } else if (req.user!.role === 'doctor') {
      const resolvedDoctorId = await resolveDoctorIdForRequest(req);
      if (!resolvedDoctorId) {
        return sendSuccess(res, {
          message: 'Appointments fetched successfully',
          data: {
            appointments: [],
            summary: { total: 0, pending: 0, approved: 0, completed: 0 },
          },
          meta: { page, limit, total: 0, totalPages: 1 },
        });
      }
      filter.doctorId = resolvedDoctorId;
    } else if (doctorId) {
      filter.doctorId = doctorId;
    }

    if (status) filter.status = status;
    if (paymentStatus) filter.paymentStatus = paymentStatus;

    const dateFilter = buildDateRangeFilter(startDate, endDate);
    if (dateFilter) {
      filter.slotStartAt = dateFilter;
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      const [matchingDoctors, matchingPatients] = await Promise.all([
        Doctor.find({
          $or: [{ name: regex }, { specialization: regex }, { hospital: regex }],
        })
          .select('_id')
          .lean(),
        req.user!.role !== 'patient'
          ? User.find({ $or: [{ name: regex }, { email: regex }] })
              .select('_id')
              .lean()
          : Promise.resolve([]),
      ]);

      filter.$or = [
        { reason: regex },
        { appointmentDate: regex },
        { doctorId: { $in: matchingDoctors.map((d) => d._id) } },
        ...(matchingPatients.length > 0
          ? [{ patientUserId: { $in: matchingPatients.map((u) => u._id) } }]
          : []),
      ];
    }

    const sortDirection = sortOrder === 'asc' ? 1 : -1;
    const skip = (page - 1) * limit;

    const scopeOnlyFilter: Record<string, unknown> =
      req.user!.role === 'patient'
        ? { patientUserId: req.user!.id }
        : req.user!.role === 'doctor'
          ? { doctorId: filter.doctorId }
          : {};

    const [appointments, total, summaryAgg] = await Promise.all([
      Appointment.find(filter)
        .populate(
          'doctorId',
          'name specialization hospital phone email consultationFee currency'
        )
        .populate('patientUserId', 'name email phone age gender')
        .sort({ [sortBy]: sortDirection, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Appointment.countDocuments(filter),
      Appointment.aggregate([
        { $match: scopeOnlyFilter },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            pending: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['Pending', 'Payment Pending', 'Paid']] },
                  1,
                  0,
                ],
              },
            },
            approved: {
              $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] },
            },
            completed: {
              $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const summary = summaryAgg[0] ?? {
      total: 0,
      pending: 0,
      approved: 0,
      completed: 0,
    };

    return sendSuccess(res, {
      message: 'Appointments fetched successfully',
      data: {
        appointments,
        summary,
      },
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  }
);

export const getAppointmentById = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const appointment = await Appointment.findById(id)
      .populate(
        'doctorId',
        'name specialization hospital phone email consultationFee currency'
      )
      .populate('patientUserId', 'name email phone age gender')
      .lean();

    if (!appointment) {
      throw new AppError('Appointment not found.', 404);
    }

    const docIdStr = String(
      (appointment.doctorId as { _id?: unknown })?._id ?? appointment.doctorId
    );
    const patIdStr = String(
      (appointment.patientUserId as { _id?: unknown })?._id ??
        appointment.patientUserId
    );

    if (req.user!.role === 'patient' && patIdStr !== req.user!.id) {
      throw new AppError('You are not authorized to view this appointment.', 403);
    }

    if (req.user!.role === 'doctor') {
      const doctorProfileId = await resolveDoctorIdForRequest(req);
      if (docIdStr !== doctorProfileId) {
        throw new AppError(
          'You are not authorized to view this appointment.',
          403
        );
      }
    }

    return sendSuccess(res, {
      message: 'Appointment details fetched successfully',
      data: { appointment },
    });
  }
);

export const updateAppointmentStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const { status: nextStatus, doctorNotes, cancellationReason } =
      req.body as UpdateAppointmentStatusBody;

    const appointment = await Appointment.findById(id);
    if (!appointment) {
      throw new AppError('Appointment not found.', 404);
    }

    const role = req.user!.role;

    if (role === 'patient') {
      if (appointment.patientUserId.toString() !== req.user!.id) {
        throw new AppError(
          'You can only manage your own appointments.',
          403
        );
      }
      if (nextStatus !== 'Cancelled') {
        throw new AppError(
          'Patients can only cancel eligible appointments.',
          403
        );
      }
      if (
        !['Pending', 'Payment Pending', 'Paid', 'Approved'].includes(
          appointment.status
        )
      ) {
        throw new AppError(
          `Cannot cancel an appointment in "${appointment.status}" status.`,
          400
        );
      }
      appointment.status =
        appointment.paymentStatus === 'Paid' ? 'Refunded' : 'Cancelled';
      if (appointment.paymentStatus === 'Paid') {
        appointment.paymentStatus = 'Refunded';
        await Payment.updateMany(
          { appointmentId: appointment._id, status: 'Paid' },
          { $set: { status: 'Refunded' } }
        );
      } else {
        appointment.paymentStatus = 'Cancelled';
      }
      appointment.cancelledBy = 'patient';
      if (cancellationReason) {
        appointment.cancellationReason = cancellationReason;
      }
    } else if (role === 'doctor') {
      const doctorProfileId = await resolveDoctorIdForRequest(req);
      if (
        !doctorProfileId ||
        appointment.doctorId.toString() !== doctorProfileId
      ) {
        throw new AppError(
          'Only the assigned doctor can update this appointment.',
          403
        );
      }

      if (nextStatus === 'Approved') {
        if (!['Pending', 'Paid'].includes(appointment.status)) {
          throw new AppError(
            `Cannot approve an appointment with status "${appointment.status}".`,
            400
          );
        }
        if (
          appointment.consultationFee > 0 &&
          appointment.paymentStatus !== 'Paid'
        ) {
          throw new AppError(
            'Patient payment must be verified before approving this appointment.',
            400
          );
        }
      } else if (nextStatus === 'Declined') {
        if (!['Pending', 'Payment Pending', 'Paid'].includes(appointment.status)) {
          throw new AppError(
            `Cannot decline an appointment with status "${appointment.status}".`,
            400
          );
        }
        if (appointment.paymentStatus === 'Paid') {
          appointment.paymentStatus = 'Refunded';
          await Payment.updateMany(
            { appointmentId: appointment._id, status: 'Paid' },
            { $set: { status: 'Refunded' } }
          );
        }
      } else if (nextStatus === 'Completed') {
        if (appointment.status !== 'Approved') {
          throw new AppError(
            'Only Approved appointments can be marked as Completed.',
            400
          );
        }
      } else if (nextStatus === 'Cancelled') {
        if (!['Pending', 'Paid', 'Approved'].includes(appointment.status)) {
          throw new AppError(
            `Cannot cancel an appointment in "${appointment.status}" status.`,
            400
          );
        }
        appointment.cancelledBy = 'doctor';
        if (appointment.paymentStatus === 'Paid') {
          appointment.paymentStatus = 'Refunded';
          await Payment.updateMany(
            { appointmentId: appointment._id, status: 'Paid' },
            { $set: { status: 'Refunded' } }
          );
        }
      } else {
        throw new AppError(
          `Doctors cannot transition appointment to "${nextStatus}".`,
          403
        );
      }

      appointment.status = nextStatus;
      if (doctorNotes !== undefined) {
        appointment.doctorNotes = doctorNotes;
      }
      if (cancellationReason) {
        appointment.cancellationReason = cancellationReason;
      }
    } else if (role === 'admin') {
      appointment.status = nextStatus;
      if (nextStatus === 'Refunded') {
        appointment.paymentStatus = 'Refunded';
        await Payment.updateMany(
          { appointmentId: appointment._id, status: 'Paid' },
          { $set: { status: 'Refunded' } }
        );
      } else if (nextStatus === 'Cancelled') {
        appointment.cancelledBy = 'admin';
      }
      if (doctorNotes !== undefined) {
        appointment.doctorNotes = doctorNotes;
      }
      if (cancellationReason) {
        appointment.cancellationReason = cancellationReason;
      }
    }

    await appointment.save();

    const populated = await Appointment.findById(appointment._id)
      .populate(
        'doctorId',
        'name specialization hospital phone email consultationFee currency'
      )
      .populate('patientUserId', 'name email phone age gender')
      .lean();

    return sendSuccess(res, {
      message: `Appointment updated to ${appointment.status}`,
      data: { appointment: populated },
    });
  }
);

export const deleteAppointment = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const appointment = await Appointment.findById(id);

    if (!appointment) {
      throw new AppError('Appointment not found.', 404);
    }

    if (req.user!.role === 'patient') {
      if (appointment.patientUserId.toString() !== req.user!.id) {
        throw new AppError('You can only delete your own appointments.', 403);
      }
      if (
        !['Payment Pending', 'Pending', 'Cancelled', 'Declined'].includes(
          appointment.status
        ) ||
        appointment.paymentStatus === 'Paid'
      ) {
        throw new AppError(
          'Paid or confirmed appointments cannot be deleted directly; cancel instead.',
          400
        );
      }
    } else if (req.user!.role !== 'admin') {
      throw new AppError('You do not have permission to delete appointments.', 403);
    }

    await Payment.deleteMany({
      appointmentId: appointment._id,
      status: { $ne: 'Paid' },
    });
    await Appointment.findByIdAndDelete(appointment._id);

    return sendSuccess(res, {
      message: 'Appointment deleted successfully',
      data: { deletedAppointmentId: id },
    });
  }
);
