import crypto from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env, isProd, primaryClientUrl, serverBaseUrl } from '../config/env';
import { AUTH_COOKIE_NAME } from '../middlewares/auth';
import { User, type IUser } from '../models/User';
import type {
  LoginBody,
  RegisterBody,
  UpdateProfileBody,
} from '../schemas/auth.schema';
import { AppError } from '../utils/AppError';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';

function getAuthCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

function signAuthToken(user: Pick<IUser, '_id' | 'role'>): string {
  const signOptions: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign(
    { userId: user._id.toString(), role: user.role },
    env.JWT_SECRET,
    signOptions
  );
}

function serializeUser(user: IUser) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    isBlocked: Boolean(user.isBlocked),
    authProvider: user.authProvider ?? 'local',
    phone: user.phone ?? '',
    age: user.age,
    gender: user.gender,
    doctorProfileId: user.doctorProfileId
      ? user.doctorProfileId.toString()
      : null,
  };
}

export const register = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, password, phone, age, gender } =
    req.body as RegisterBody;

  const existing = await User.exists({ email });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409, {
      email: ['This email is already registered.'],
    });
  }

  // Public registration always creates a patient account; elevated roles require Admin
  const user = await User.create({
    name,
    email,
    password,
    role: 'patient',
    authProvider: 'local',
    phone,
    age,
    gender,
  });

  const token = signAuthToken(user);
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Account registered successfully',
    data: {
      token,
      user: serializeUser(user),
    },
  });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body as LoginBody;

  const user = await User.findOne({ email }).select('+password');
  if (!user) {
    throw new AppError('Invalid email or password.', 401);
  }

  if (user.isBlocked) {
    throw new AppError(
      'Your account has been suspended. Please contact support.',
      403
    );
  }

  if (user.authProvider === 'google' && !user.password) {
    throw new AppError(
      'This account uses Google Sign-In. Please continue with Google.',
      400
    );
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new AppError('Invalid email or password.', 401);
  }

  const token = signAuthToken(user);
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Logged in successfully',
    data: {
      token,
      user: serializeUser(user),
    },
  });
});

export const logout = asyncHandler(async (_req: Request, res: Response) => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  });

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Logged out successfully',
    data: null,
  });
});

export const getMe = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Authenticated user retrieved',
    data: {
      user: req.user,
    },
  });
});

export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const payload = req.body as UpdateProfileBody;

  const user = await User.findByIdAndUpdate(req.user!.id, payload, {
    new: true,
    runValidators: true,
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  return sendSuccess(res, {
    message: 'Profile updated successfully',
    data: {
      user: serializeUser(user),
    },
  });
});

function getGoogleCallbackUrl(): string {
  return (
    env.GOOGLE_CALLBACK_URL.trim() ||
    `${serverBaseUrl}/api/auth/google/callback`
  );
}

export const googleAuthRedirect = asyncHandler(
  async (req: Request, res: Response) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      const target = `${primaryClientUrl}/login?error=google_not_configured`;
      res.redirect(target);
      return;
    }

    const requestedRedirect =
      typeof req.query.redirect === 'string' &&
      req.query.redirect.startsWith('/') &&
      !req.query.redirect.startsWith('//')
        ? req.query.redirect
        : '';

    const state = jwt.sign(
      {
        nonce: crypto.randomBytes(12).toString('hex'),
        redirect: requestedRedirect,
      },
      env.JWT_SECRET,
      { expiresIn: '10m' }
    );

    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: getGoogleCallbackUrl(),
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      state,
    });

    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }
);

export const googleAuthCallback = asyncHandler(
  async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const stateParam = typeof req.query.state === 'string' ? req.query.state : '';

    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      res.redirect(`${primaryClientUrl}/login?error=google_not_configured`);
      return;
    }

    if (!code || !stateParam) {
      res.redirect(`${primaryClientUrl}/login?error=google_cancelled`);
      return;
    }

    let decodedState: { redirect?: string };
    try {
      decodedState = jwt.verify(stateParam, env.JWT_SECRET) as {
        redirect?: string;
      };
    } catch {
      res.redirect(`${primaryClientUrl}/login?error=google_invalid_state`);
      return;
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: getGoogleCallbackUrl(),
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      res.redirect(`${primaryClientUrl}/login?error=google_token_failed`);
      return;
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      res.redirect(`${primaryClientUrl}/login?error=google_token_failed`);
      return;
    }

    const profileRes = await fetch(
      'https://www.googleapis.com/oauth2/v3/userinfo',
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );

    if (!profileRes.ok) {
      res.redirect(`${primaryClientUrl}/login?error=google_profile_failed`);
      return;
    }

    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (!profile.email || !profile.email_verified) {
      res.redirect(`${primaryClientUrl}/login?error=google_unverified_email`);
      return;
    }

    const normalizedEmail = profile.email.toLowerCase().trim();
    let user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      user = await User.create({
        name: profile.name?.trim() || normalizedEmail.split('@')[0] || 'Patient',
        email: normalizedEmail,
        role: 'patient',
        authProvider: 'google',
        googleId: profile.sub,
      });
    } else {
      if (user.isBlocked) {
        res.redirect(`${primaryClientUrl}/login?error=account_blocked`);
        return;
      }
      if (!user.googleId && profile.sub) {
        user.googleId = profile.sub;
        await user.save();
      }
    }

    const jwtToken = signAuthToken(user);
    res.cookie(AUTH_COOKIE_NAME, jwtToken, getAuthCookieOptions());

    const callbackParams = new URLSearchParams({ token: jwtToken });
    if (decodedState.redirect) {
      callbackParams.set('redirect', decodedState.redirect);
    }

    res.redirect(
      `${primaryClientUrl}/api/auth/oauth-callback?${callbackParams.toString()}`
    );
  }
);
