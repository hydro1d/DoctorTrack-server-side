import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type AppointmentStatus =
  | 'Pending'
  | 'Payment Pending'
  | 'Paid'
  | 'Approved'
  | 'Declined'
  | 'Completed'
  | 'Cancelled'
  | 'Refunded';

export type AppointmentPaymentStatus =
  | 'Unpaid'
  | 'Pending'
  | 'Paid'
  | 'Failed'
  | 'Cancelled'
  | 'Refunded';

export const ACTIVE_SLOT_STATUSES: AppointmentStatus[] = [
  'Pending',
  'Payment Pending',
  'Paid',
  'Approved',
  'Completed',
];

export interface IAppointment extends Document {
  _id: mongoose.Types.ObjectId;
  patientUserId: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  appointmentDate: string; // YYYY-MM-DD
  timeSlot: string;        // HH:mm
  slotStartAt: Date;
  reason: string;
  notes?: string;
  doctorNotes?: string;
  consultationFee: number;
  currency: string;
  status: AppointmentStatus;
  paymentStatus: AppointmentPaymentStatus;
  cancelledBy?: 'patient' | 'doctor' | 'admin';
  cancellationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<IAppointment>(
  {
    patientUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Patient user ID is required'],
    },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: [true, 'Doctor ID is required'],
    },
    appointmentDate: {
      type: String,
      required: [true, 'Appointment date is required'],
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format'],
    },
    timeSlot: {
      type: String,
      required: [true, 'Time slot is required'],
      match: [/^\d{2}:\d{2}$/, 'Time slot must use HH:mm format'],
    },
    slotStartAt: {
      type: Date,
      required: true,
    },
    reason: {
      type: String,
      required: [true, 'Reason for visit is required'],
      trim: true,
      minlength: 3,
      maxlength: 500,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    doctorNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    consultationFee: {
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
    status: {
      type: String,
      enum: [
        'Pending',
        'Payment Pending',
        'Paid',
        'Approved',
        'Declined',
        'Completed',
        'Cancelled',
        'Refunded',
      ],
      default: 'Payment Pending',
    },
    paymentStatus: {
      type: String,
      enum: ['Unpaid', 'Pending', 'Paid', 'Failed', 'Cancelled', 'Refunded'],
      default: 'Unpaid',
    },
    cancelledBy: {
      type: String,
      enum: ['patient', 'doctor', 'admin'],
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Database-level double-booking prevention: only one active appointment per doctor/date/slot
appointmentSchema.index(
  { doctorId: 1, appointmentDate: 1, timeSlot: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ACTIVE_SLOT_STATUSES },
    },
    name: 'unique_active_doctor_slot_idx',
  }
);

appointmentSchema.index({ patientUserId: 1, slotStartAt: -1 });
appointmentSchema.index({ doctorId: 1, slotStartAt: -1 });
appointmentSchema.index({ status: 1, createdAt: -1 });
appointmentSchema.index({ createdAt: -1 });

export const Appointment: Model<IAppointment> =
  mongoose.models.Appointment ||
  mongoose.model<IAppointment>('Appointment', appointmentSchema);
