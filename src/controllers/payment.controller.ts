import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { env, primaryClientUrl, serverBaseUrl } from '../config/env';
import { Appointment } from '../models/Appointment';
import { Doctor } from '../models/Doctor';
import { Payment, type IPayment } from '../models/Payment';
import { User } from '../models/User';
import type {
  InitiatePaymentBody,
  ListPaymentsQuery,
  VerifyPaymentBody,
} from '../schemas/payment.schema';
import { AppError } from '../utils/AppError';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { buildDateRangeFilter, escapeRegex } from '../utils/queryHelpers';

function getSslCommerzBaseUrl(): string {
  return env.SSLCOMMERZ_IS_SANDBOX === 'true'
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';
}

interface SslCommerzValidationPayload {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string | number;
  currency?: string;
  bank_tran_id?: string;
  card_type?: string;
  card_issuer?: string;
  error?: string;
}

export async function verifyTransactionWithSslcommerz(
  valId: string,
  payment: IPayment
): Promise<{
  verified: boolean;
  reason?: string;
  payload?: SslCommerzValidationPayload;
}> {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWD) {
    return {
      verified: false,
      reason: 'SSLCommerz credentials are not configured.',
    };
  }

  const validatorUrl = new URL(
    `${getSslCommerzBaseUrl()}/validator/api/validationserverAPI.php`
  );
  validatorUrl.searchParams.set('val_id', valId);
  validatorUrl.searchParams.set('store_id', env.SSLCOMMERZ_STORE_ID);
  validatorUrl.searchParams.set('store_passwd', env.SSLCOMMERZ_STORE_PASSWD);
  validatorUrl.searchParams.set('v', '1');
  validatorUrl.searchParams.set('format', 'json');

  const res = await fetch(validatorUrl.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    return {
      verified: false,
      reason: `SSLCommerz validation API returned HTTP ${res.status}`,
    };
  }

  const data = (await res.json()) as SslCommerzValidationPayload;
  const gatewayStatus = String(data.status || '').toUpperCase();
  const isValidStatus =
    gatewayStatus === 'VALID' || gatewayStatus === 'VALIDATED';

  if (!isValidStatus) {
    return {
      verified: false,
      reason: `Gateway reported status "${data.status || 'UNKNOWN'}"`,
      payload: data,
    };
  }

  if (data.tran_id !== payment.tranId) {
    return {
      verified: false,
      reason: 'Transaction ID mismatch during gateway verification.',
      payload: data,
    };
  }

  const validatedAmount = Number(data.amount);
  if (
    Number.isNaN(validatedAmount) ||
    Math.abs(validatedAmount - payment.amount) > 0.01
  ) {
    return {
      verified: false,
      reason: 'Payment amount mismatch during gateway verification.',
      payload: data,
    };
  }

  const validatedCurrency = String(data.currency || '').toUpperCase();
  if (
    validatedCurrency &&
    validatedCurrency !== payment.currency.toUpperCase()
  ) {
    return {
      verified: false,
      reason: 'Currency mismatch during gateway verification.',
      payload: data,
    };
  }

  return { verified: true, payload: data };
}

async function markPaymentPaidIdempotently(
  payment: IPayment,
  valId: string,
  payload?: SslCommerzValidationPayload
) {
  if (payment.status !== 'Paid') {
    payment.status = 'Paid';
    payment.valId = valId;
    payment.bankTranId = payload?.bank_tran_id || payment.bankTranId;
    payment.cardType = payload?.card_type || payment.cardType;
    payment.verifiedAt = new Date();
    if (payload) {
      payment.gatewayMeta = {
        status: payload.status,
        card_issuer: payload.card_issuer,
        bank_tran_id: payload.bank_tran_id,
      };
    }
    await payment.save();
  }

  const appointment = await Appointment.findById(payment.appointmentId);
  if (appointment) {
    appointment.paymentStatus = 'Paid';
    if (appointment.status === 'Payment Pending') {
      appointment.status = 'Pending';
    }
    await appointment.save();
  }
}

export const initiatePayment = asyncHandler(
  async (req: Request, res: Response) => {
    if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWD) {
      throw new AppError(
        'SSLCommerz sandbox credentials are not configured on the server. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWD in environment variables.',
        503
      );
    }

    const { appointmentId } = req.body as InitiatePaymentBody;

    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      throw new AppError('Appointment not found.', 404);
    }

    if (appointment.patientUserId.toString() !== req.user!.id) {
      throw new AppError(
        'You can only pay for your own appointments.',
        403
      );
    }

    if (appointment.paymentStatus === 'Paid' || appointment.status === 'Paid') {
      throw new AppError(
        'This appointment has already been paid.',
        409
      );
    }

    if (['Cancelled', 'Declined', 'Completed', 'Refunded'].includes(appointment.status)) {
      throw new AppError(
        `Cannot initiate payment for an appointment in "${appointment.status}" status.`,
        400
      );
    }

    if (appointment.consultationFee <= 0) {
      throw new AppError(
        'This appointment does not require payment.',
        400
      );
    }

    // Prevent duplicate paid payment records
    const existingPaid = await Payment.exists({
      appointmentId: appointment._id,
      status: 'Paid',
    });
    if (existingPaid) {
      throw new AppError('Payment has already been completed for this appointment.', 409);
    }

    const doctor = await Doctor.findById(appointment.doctorId)
      .select('name specialization')
      .lean();

    const tranId = `DTA-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const payment = await Payment.create({
      appointmentId: appointment._id,
      patientUserId: req.user!.id,
      doctorId: appointment.doctorId,
      tranId,
      amount: appointment.consultationFee,
      currency: appointment.currency || 'BDT',
      gateway: 'sslcommerz',
      status: 'Pending',
    });

    const form = new URLSearchParams({
      store_id: env.SSLCOMMERZ_STORE_ID,
      store_passwd: env.SSLCOMMERZ_STORE_PASSWD,
      total_amount: String(payment.amount),
      currency: payment.currency,
      tran_id: tranId,
      success_url: `${serverBaseUrl}/api/payments/sslcommerz/success`,
      fail_url: `${serverBaseUrl}/api/payments/sslcommerz/fail`,
      cancel_url: `${serverBaseUrl}/api/payments/sslcommerz/cancel`,
      ipn_url: `${serverBaseUrl}/api/payments/sslcommerz/ipn`,
      shipping_method: 'NO',
      num_of_item: '1',
      product_name: `Consultation - ${doctor?.name || 'Specialist'}`,
      product_category: 'Healthcare Consultation',
      product_profile: 'general',
      cus_name: req.user!.name,
      cus_email: req.user!.email,
      cus_add1: 'Dhaka',
      cus_city: 'Dhaka',
      cus_postcode: '1207',
      cus_country: 'Bangladesh',
      cus_phone: req.user!.phone || '01700000000',
    });

    const sslRes = await fetch(
      `${getSslCommerzBaseUrl()}/gwprocess/v4/api.php`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }
    );

    const sslData = (await sslRes.json()) as {
      status?: string;
      GatewayPageURL?: string;
      failedreason?: string;
    };

    if (sslData.status !== 'SUCCESS' || !sslData.GatewayPageURL) {
      payment.status = 'Failed';
      payment.gatewayMeta = { failedreason: sslData.failedreason };
      await payment.save();

      throw new AppError(
        sslData.failedreason || 'Failed to initiate SSLCommerz payment session.',
        502
      );
    }

    appointment.paymentStatus = 'Pending';
    await appointment.save();

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Payment session initiated',
      data: {
        gatewayPageUrl: sslData.GatewayPageURL,
        tranId,
        payment: payment.toObject(),
      },
    });
  }
);

function extractCallbackParams(req: Request) {
  const tranId = String(req.body?.tran_id || req.query?.tran_id || '').trim();
  const valId = String(req.body?.val_id || req.query?.val_id || '').trim();
  return { tranId, valId };
}

export const sslcommerzSuccessCallback = asyncHandler(
  async (req: Request, res: Response) => {
    const { tranId, valId } = extractCallbackParams(req);
    const redirectBase = `${primaryClientUrl}/patient/appointments`;

    if (!tranId || !valId) {
      res.redirect(`${redirectBase}?payment=failed&reason=missing_params`);
      return;
    }

    const payment = await Payment.findOne({ tranId });
    if (!payment) {
      res.redirect(`${redirectBase}?payment=failed&reason=not_found`);
      return;
    }

    const check = await verifyTransactionWithSslcommerz(valId, payment);
    if (!check.verified) {
      payment.status = 'Failed';
      payment.gatewayMeta = { reason: check.reason };
      await payment.save();
      res.redirect(
        `${redirectBase}?payment=failed&tranId=${encodeURIComponent(tranId)}`
      );
      return;
    }

    await markPaymentPaidIdempotently(payment, valId, check.payload);

    res.redirect(
      `${redirectBase}?payment=success&tranId=${encodeURIComponent(tranId)}`
    );
  }
);

export const sslcommerzFailCallback = asyncHandler(
  async (req: Request, res: Response) => {
    const { tranId } = extractCallbackParams(req);
    const redirectBase = `${primaryClientUrl}/patient/appointments`;

    if (tranId) {
      const payment = await Payment.findOne({ tranId });
      if (payment && payment.status === 'Pending') {
        payment.status = 'Failed';
        await payment.save();
        await Appointment.findByIdAndUpdate(payment.appointmentId, {
          paymentStatus: 'Failed',
        });
      }
    }

    res.redirect(
      `${redirectBase}?payment=failed&tranId=${encodeURIComponent(tranId)}`
    );
  }
);

export const sslcommerzCancelCallback = asyncHandler(
  async (req: Request, res: Response) => {
    const { tranId } = extractCallbackParams(req);
    const redirectBase = `${primaryClientUrl}/patient/appointments`;

    if (tranId) {
      const payment = await Payment.findOne({ tranId });
      if (payment && payment.status === 'Pending') {
        payment.status = 'Cancelled';
        await payment.save();
        await Appointment.findByIdAndUpdate(payment.appointmentId, {
          paymentStatus: 'Unpaid',
        });
      }
    }

    res.redirect(
      `${redirectBase}?payment=cancelled&tranId=${encodeURIComponent(tranId)}`
    );
  }
);

export const sslcommerzIpnHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { tranId, valId } = extractCallbackParams(req);

    if (!tranId || !valId) {
      return sendSuccess(res, {
        message: 'Ignored incomplete IPN payload',
        data: { verified: false },
      });
    }

    const payment = await Payment.findOne({ tranId });
    if (!payment) {
      return sendSuccess(res, {
        message: 'Unknown transaction ID',
        data: { verified: false },
      });
    }

    if (payment.status === 'Paid') {
      return sendSuccess(res, {
        message: 'Already verified',
        data: { verified: true, tranId },
      });
    }

    const check = await verifyTransactionWithSslcommerz(valId, payment);
    if (!check.verified) {
      payment.status = 'Failed';
      payment.gatewayMeta = { reason: check.reason };
      await payment.save();
      return sendSuccess(res, {
        message: check.reason || 'Validation failed',
        data: { verified: false, tranId },
      });
    }

    await markPaymentPaidIdempotently(payment, valId, check.payload);

    return sendSuccess(res, {
      message: 'IPN verified successfully',
      data: { verified: true, tranId },
    });
  }
);

export const verifyPaymentByTranId = asyncHandler(
  async (req: Request, res: Response) => {
    const tranId = String(req.params.tranId);
    const { valId } = req.body as VerifyPaymentBody;

    const payment = await Payment.findOne({ tranId });
    if (!payment) {
      throw new AppError('Payment transaction not found.', 404);
    }

    if (
      req.user!.role !== 'admin' &&
      payment.patientUserId.toString() !== req.user!.id
    ) {
      throw new AppError('Unauthorized to verify this payment.', 403);
    }

    if (payment.status === 'Paid') {
      return sendSuccess(res, {
        message: 'Payment already verified',
        data: { payment: payment.toObject() },
      });
    }

    const check = await verifyTransactionWithSslcommerz(valId, payment);
    if (!check.verified) {
      throw new AppError(
        check.reason || 'Payment verification failed with gateway.',
        400
      );
    }

    await markPaymentPaidIdempotently(payment, valId, check.payload);

    return sendSuccess(res, {
      message: 'Payment verified successfully',
      data: { payment: payment.toObject() },
    });
  }
);

export const listPayments = asyncHandler(
  async (req: Request, res: Response) => {
    const { page, limit, search, status, startDate, endDate, sortBy, sortOrder } =
      req.query as unknown as ListPaymentsQuery;

    const filter: Record<string, unknown> = {};

    if (req.user!.role === 'patient') {
      filter.patientUserId = req.user!.id;
    }

    if (status) filter.status = status;

    const dateFilter = buildDateRangeFilter(startDate, endDate);
    if (dateFilter) {
      filter.createdAt = dateFilter;
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      const [matchingUsers, matchingDoctors] = await Promise.all([
        req.user!.role === 'admin'
          ? User.find({ $or: [{ name: regex }, { email: regex }] })
              .select('_id')
              .lean()
          : Promise.resolve([]),
        Doctor.find({ $or: [{ name: regex }, { specialization: regex }] })
          .select('_id')
          .lean(),
      ]);

      filter.$or = [
        { tranId: regex },
        { cardType: regex },
        ...(matchingUsers.length > 0
          ? [{ patientUserId: { $in: matchingUsers.map((u) => u._id) } }]
          : []),
        ...(matchingDoctors.length > 0
          ? [{ doctorId: { $in: matchingDoctors.map((d) => d._id) } }]
          : []),
      ];
    }

    const sortDirection = sortOrder === 'asc' ? 1 : -1;
    const skip = (page - 1) * limit;

    const scopeMatch: Record<string, unknown> =
      req.user!.role === 'patient' ? { patientUserId: req.user!.id } : {};

    const [payments, total, summaryAgg] = await Promise.all([
      Payment.find(filter)
        .populate('patientUserId', 'name email phone')
        .populate('doctorId', 'name specialization hospital')
        .populate(
          'appointmentId',
          'appointmentDate timeSlot status reason'
        )
        .sort({ [sortBy]: sortDirection, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Payment.countDocuments(filter),
      Payment.aggregate([
        { $match: scopeMatch },
        {
          $group: {
            _id: null,
            totalTransactions: { $sum: 1 },
            totalPaidAmount: {
              $sum: { $cond: [{ $eq: ['$status', 'Paid'] }, '$amount', 0] },
            },
            paidCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Paid'] }, 1, 0] },
            },
            pendingCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] },
            },
            failedCount: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['Failed', 'Cancelled']] },
                  1,
                  0,
                ],
              },
            },
            refundedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Refunded'] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const summary = summaryAgg[0] ?? {
      totalTransactions: 0,
      totalPaidAmount: 0,
      paidCount: 0,
      pendingCount: 0,
      failedCount: 0,
      refundedCount: 0,
    };

    return sendSuccess(res, {
      message: 'Payments fetched successfully',
      data: {
        payments,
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
