import { Router } from 'express';
import {
  initiatePayment,
  listPayments,
  sslcommerzCancelCallback,
  sslcommerzFailCallback,
  sslcommerzIpnHandler,
  sslcommerzSuccessCallback,
  verifyPaymentByTranId,
} from '../controllers/payment.controller';
import { authenticate, authorize } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  initiatePaymentBodySchema,
  listPaymentsQuerySchema,
  verifyPaymentBodySchema,
  verifyPaymentParamsSchema,
} from '../schemas/payment.schema';

const router = Router();

// Public SSLCommerz gateway callbacks (always verified server-to-server via SSLCommerz Validation API)
router.post('/sslcommerz/success', sslcommerzSuccessCallback);
router.get('/sslcommerz/success', sslcommerzSuccessCallback);
router.post('/sslcommerz/fail', sslcommerzFailCallback);
router.get('/sslcommerz/fail', sslcommerzFailCallback);
router.post('/sslcommerz/cancel', sslcommerzCancelCallback);
router.get('/sslcommerz/cancel', sslcommerzCancelCallback);
router.post('/sslcommerz/ipn', sslcommerzIpnHandler);

// Authenticated payment routes
router.get(
  '/',
  authenticate,
  authorize('patient', 'admin'),
  validate({ query: listPaymentsQuerySchema }),
  listPayments
);
router.post(
  '/initiate',
  authenticate,
  authorize('patient'),
  validate({ body: initiatePaymentBodySchema }),
  initiatePayment
);
router.post(
  '/verify/:tranId',
  authenticate,
  authorize('patient', 'admin'),
  validate({ params: verifyPaymentParamsSchema, body: verifyPaymentBodySchema }),
  verifyPaymentByTranId
);

export default router;
