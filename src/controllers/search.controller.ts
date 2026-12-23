import type { Request, Response } from 'express';
import { Doctor } from '../models/Doctor';
import { Patient } from '../models/Patient';
import type { GlobalSearchQuery } from '../schemas/search.schema';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { escapeRegex } from '../utils/queryHelpers';

export const globalSearch = asyncHandler(async (req: Request, res: Response) => {
  const { q } = req.query as unknown as GlobalSearchQuery;

  if (!q || q.length < 1) {
    return sendSuccess(res, {
      message: 'Search query empty',
      data: {
        doctors: [],
        patients: [],
      },
    });
  }

  const regex = new RegExp(escapeRegex(q), 'i');
  const canSearchPatients = req.user?.role === 'admin';

  const [doctors, patients] = await Promise.all([
    Doctor.find({
      $or: [
        { name: regex },
        { specialization: regex },
        { hospital: regex },
        { email: regex },
      ],
    })
      .select('_id name specialization hospital consultationFee')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    canSearchPatients
      ? Patient.find({
          $or: [{ name: regex }, { condition: regex }, { phone: regex }],
        })
          .select('_id name age gender phone email condition status notes doctorId')
          .sort({ createdAt: -1 })
          .limit(5)
          .lean()
      : Promise.resolve([]),
  ]);

  return sendSuccess(res, {
    message: 'Search results fetched successfully',
    data: {
      doctors,
      patients,
    },
  });
});
