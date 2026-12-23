import type { Request, Response } from 'express';
import { Doctor } from '../models/Doctor';
import { User } from '../models/User';
import type {
  ListAdminUsersQuery,
  UpdateUserBlockBody,
  UpdateUserRoleBody,
} from '../schemas/admin.schema';
import { AppError } from '../utils/AppError';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { escapeRegex } from '../utils/queryHelpers';

export const listAdminUsers = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, search, role, isBlocked, sortBy, sortOrder } =
      req.query as unknown as ListAdminUsersQuery;

    const filter: Record<string, unknown> = {};

    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
    }

    if (role) {
      filter.role = role;
    }

    if (isBlocked === 'true') {
      filter.isBlocked = true;
    } else if (isBlocked === 'false') {
      filter.isBlocked = false;
    }

    const sortDirection = sortOrder === 'asc' ? 1 : -1;
    const skip = (page - 1) * limit;

    const [users, total, summaryAgg] = await Promise.all([
      User.find(filter)
        .select('-password')
        .populate('doctorProfileId', 'name specialization hospital')
        .sort({ [sortBy]: sortDirection, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
      User.aggregate([
        {
          $group: {
            _id: null,
            totalUsers: { $sum: 1 },
            patientsCount: {
              $sum: { $cond: [{ $eq: ['$role', 'patient'] }, 1, 0] },
            },
            doctorsCount: {
              $sum: { $cond: [{ $eq: ['$role', 'doctor'] }, 1, 0] },
            },
            adminsCount: {
              $sum: { $cond: [{ $eq: ['$role', 'admin'] }, 1, 0] },
            },
            blockedCount: {
              $sum: { $cond: [{ $eq: ['$isBlocked', true] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const summary = summaryAgg[0] ?? {
      totalUsers: 0,
      patientsCount: 0,
      doctorsCount: 0,
      adminsCount: 0,
      blockedCount: 0,
    };

    return sendSuccess(res, {
      message: 'Users fetched successfully',
      data: {
        users,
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

export const updateUserRole = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const { role, specialization, hospital, phone } =
      req.body as UpdateUserRoleBody;

    if (id === req.user!.id && role !== 'admin') {
      throw new AppError(
        'You cannot change your own administrator role.',
        400
      );
    }

    const user = await User.findById(id);
    if (!user) {
      throw new AppError('User not found.', 404);
    }

    user.role = role;

    // Ensure a Doctor directory profile exists & is linked when assigning doctor role
    if (role === 'doctor' && !user.doctorProfileId) {
      let doctorProfile = await Doctor.findOne({
        email: user.email.toLowerCase(),
      });
      if (!doctorProfile) {
        doctorProfile = await Doctor.create({
          userId: user._id,
          name: user.name.startsWith('Dr.') ? user.name : `Dr. ${user.name}`,
          specialization: specialization || 'General Medicine',
          hospital: hospital || 'DoctTrackAppoint Main Clinic',
          phone: phone || user.phone || '+880 1700-000000',
          email: user.email,
        });
      } else if (!doctorProfile.userId) {
        doctorProfile.userId = user._id;
        await doctorProfile.save();
      }
      user.doctorProfileId = doctorProfile._id;
    }

    await user.save();

    const updated = await User.findById(user._id)
      .select('-password')
      .populate('doctorProfileId', 'name specialization hospital')
      .lean();

    return sendSuccess(res, {
      message: `User role updated to ${role}`,
      data: { user: updated },
    });
  }
);

export const updateUserBlockStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const { isBlocked } = req.body as UpdateUserBlockBody;

    if (id === req.user!.id && isBlocked) {
      throw new AppError('You cannot block your own account.', 400);
    }

    const user = await User.findByIdAndUpdate(
      id,
      { isBlocked },
      { new: true, runValidators: true }
    )
      .select('-password')
      .populate('doctorProfileId', 'name specialization hospital')
      .lean();

    if (!user) {
      throw new AppError('User not found.', 404);
    }

    return sendSuccess(res, {
      message: isBlocked
        ? `${user.name} has been blocked`
        : `${user.name} has been unblocked`,
      data: { user },
    });
  }
);
