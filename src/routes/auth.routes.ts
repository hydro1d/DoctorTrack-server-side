import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { getMe, login, logout } from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { loginBodySchema } from '../schemas/auth.schema';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many login attempts. Please wait 15 minutes and try again.',
    data: null,
    meta: null,
    errors: null,
  },
});

router.post('/login', loginLimiter, validate({ body: loginBodySchema }), login);
router.post('/logout', logout);
router.get('/me', authenticate, getMe);

export default router;
