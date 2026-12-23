import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User, type UserGender, type UserRole } from '../models/User';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

export interface AuthJwtPayload {
  userId: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        name: string;
        email: string;
        role: UserRole;
        isBlocked: boolean;
        authProvider: 'local' | 'google';
        phone?: string;
        age?: number;
        gender?: UserGender;
        doctorProfileId?: string | null;
      };
    }
  }
}

export const AUTH_COOKIE_NAME = 'doctortrack_token';

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }

  return null;
}

export const authenticate = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractToken(req);

    if (!token) {
      throw new AppError('Authentication required. Please log in.', 401);
    }

    let decoded: AuthJwtPayload;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET) as AuthJwtPayload;
    } catch {
      throw new AppError('Invalid or expired authentication token.', 401);
    }

    const user = await User.findById(decoded.userId)
      .select(
        '_id name email role isBlocked authProvider phone age gender doctorProfileId'
      )
      .lean();

    if (!user) {
      throw new AppError('Authenticated user no longer exists.', 401);
    }

    if (user.isBlocked) {
      throw new AppError(
        'Your account has been suspended. Contact a clinic administrator.',
        403
      );
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      isBlocked: Boolean(user.isBlocked),
      authProvider: user.authProvider ?? 'local',
      phone: user.phone,
      age: user.age,
      gender: user.gender,
      doctorProfileId: user.doctorProfileId
        ? user.doctorProfileId.toString()
        : null,
    };

    next();
  }
);

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required.', 401));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          'You do not have permission to perform this action.',
          403
        )
      );
      return;
    }
    next();
  };
}
