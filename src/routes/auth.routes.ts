import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import {
  getMe,
  googleAuthCallback,
  googleAuthRedirect,
  login,
  logout,
  register,
  updateProfile,
} from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  loginBodySchema,
  registerBodySchema,
  updateProfileBodySchema,
} from '../schemas/auth.schema';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 35,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
    data: null,
    meta: null,
    errors: null,
  },
});

router.post('/register', authLimiter, validate({ body: registerBodySchema }), register);
router.post('/login', authLimiter, validate({ body: loginBodySchema }), login);
router.post('/logout', logout);
router.get('/me', authenticate, getMe);
router.patch(
  '/profile',
  authenticate,
  validate({ body: updateProfileBodySchema }),
  updateProfile
);

// Google OAuth 2.0 routes
router.get('/google', googleAuthRedirect);
router.get('/google/callback', googleAuthCallback);

export default router;
