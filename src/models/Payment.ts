import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type PaymentRecordStatus =
  | 'Pending'
  | 'Paid'
  | 'Failed'
  | 'Cancelled'
  | 'Refunded';

export interface IPayment extends Document {
  _id: mongoose.Types.ObjectId;
  appointmentId: mongoose.Types.ObjectId;
  patientUserId: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  tranId: string;
  valId?: string;
  bankTranId?: string;
  cardType?: string;
  amount: number;
  currency: string;
  gateway: 'sslcommerz';
  status: PaymentRecordStatus;
  verifiedAt?: Date;
  gatewayMeta?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    appointmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
    },
    patientUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    tranId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    valId: {
      type: String,
      trim: true,
    },
    bankTranId: {
      type: String,
      trim: true,
    },
    cardType: {
      type: String,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: 'BDT',
      uppercase: true,
      trim: true,
    },
    gateway: {
      type: String,
      enum: ['sslcommerz'],
      default: 'sslcommerz',
    },
    status: {
      type: String,
      enum: ['Pending', 'Paid', 'Failed', 'Cancelled', 'Refunded'],
      default: 'Pending',
    },
    verifiedAt: {
      type: Date,
    },
    gatewayMeta: {
      type: Schema.Types.Mixed,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

paymentSchema.index({ patientUserId: 1, createdAt: -1 });
paymentSchema.index({ appointmentId: 1, status: 1 });
paymentSchema.index({ status: 1, createdAt: -1 });

export const Payment: Model<IPayment> =
  mongoose.models.Payment || mongoose.model<IPayment>('Payment', paymentSchema);
