import type { Request, Response } from 'express';
import { Appointment } from '../models/Appointment';
import { Doctor } from '../models/Doctor';
import { User } from '../models/User';
import type { UpdateDoctorPortalProfileBody } from '../schemas/doctorPortal.schema';
import { AppError } from '../utils/AppError';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';

async function resolveDoctorProfileForUser(user: NonNullable<Request['user']>) {
  if (user.doctorProfileId) {
    const doc = await Doctor.findById(user.doctorProfileId);
    if (doc) return doc;
  }

  // Fallback by matching email and linking doctorProfileId cleanly
  const byEmail = await Doctor.findOne({ email: user.email.toLowerCase() });
  if (byEmail) {
    await User.findByIdAndUpdate(user.id, { doctorProfileId: byEmail._id });
    if (!byEmail.userId) {
      byEmail.userId = user.id as unknown as typeof byEmail.userId;
      await byEmail.save();
    }
    return byEmail;
  }

  return null;
}

export const getDoctorPortalOverview = asyncHandler(
  async (req: Request, res: Response) => {
    const doctor = await resolveDoctorProfileForUser(req.user!);
    if (!doctor) {
      throw new AppError(
        'Doctor profile is not linked to this account. Contact an administrator.',
        404
      );
    }

    const [statsAgg, upcomingAppointments] = await Promise.all([
      Appointment.aggregate([
        { $match: { doctorId: doctor._id } },
        {
          $group: {
            _id: null,
            totalAppointments: { $sum: 1 },
            pendingRequests: {
              $sum: {
                $cond: [{ $in: ['$status', ['Pending', 'Paid']] }, 1, 0],
              },
            },
            approvedUpcoming: {
              $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] },
            },
            completedVisits: {
              $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
            },
            declinedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Declined'] }, 1, 0] },
            },
            paidRevenue: {
              $sum: {
                $cond: [
                  { $eq: ['$paymentStatus', 'Paid'] },
                  '$consultationFee',
                  0,
                ],
              },
            },
          },
        },
      ]),
      Appointment.find({
        doctorId: doctor._id,
        status: { $in: ['Pending', 'Paid', 'Approved'] },
      })
        .populate('patientUserId', 'name email phone age gender')
        .sort({ slotStartAt: 1 })
        .limit(8)
        .lean(),
    ]);

    const rawStats = statsAgg[0] ?? {
      totalAppointments: 0,
      pendingRequests: 0,
      approvedUpcoming: 0,
      completedVisits: 0,
      declinedCount: 0,
      paidRevenue: 0,
    };

    return sendSuccess(res, {
      message: 'Doctor portal overview fetched successfully',
      data: {
        doctor: doctor.toObject(),
        stats: rawStats,
        upcomingAppointments,
      },
    });
  }
);

export const updateDoctorPortalProfile = asyncHandler(
  async (req: Request, res: Response) => {
    const doctor = await resolveDoctorProfileForUser(req.user!);
    if (!doctor) {
      throw new AppError('Doctor profile not found for this account.', 404);
    }

    const payload = req.body as UpdateDoctorPortalProfileBody;

    const updated = await Doctor.findByIdAndUpdate(doctor._id, payload, {
      new: true,
      runValidators: true,
    }).lean();

    if (payload.name) {
      await User.findByIdAndUpdate(req.user!.id, { name: payload.name });
    }

    return sendSuccess(res, {
      message: 'Professional profile & availability updated',
      data: {
        doctor: updated,
      },
    });
  }
);
