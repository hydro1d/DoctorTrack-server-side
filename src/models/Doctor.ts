import mongoose, { type Document, type Model, Schema } from 'mongoose';

export interface IDoctorAvailability {
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  slotDurationMinutes: number;
  isActive: boolean;
}

export interface IDoctor extends Document {
  _id: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId | null;
  name: string;
  specialization: string;
  hospital: string;
  phone: string;
  email: string;
  bio?: string;
  experienceYears: number;
  consultationFee: number;
  currency: string;
  isAvailable: boolean;
  availability: IDoctorAvailability[];
  createdAt: Date;
  updatedAt: Date;
}

export const DEFAULT_DOCTOR_AVAILABILITY: IDoctorAvailability[] = [
  { dayOfWeek: 0, startTime: '09:00', endTime: '17:00', slotDurationMinutes: 30, isActive: false },
  { dayOfWeek: 1, startTime: '09:00', endTime: '17:00', slotDurationMinutes: 30, isActive: true },
  { dayOfWeek: 2, startTime: '09:00', endTime: '17:00', slotDurationMinutes: 30, isActive: true },
  { dayOfWeek: 3, startTime: '09:00', endTime: '17:00', slotDurationMinutes: 30, isActive: true },
  { dayOfWeek: 4, startTime: '09:00', endTime: '17:00', slotDurationMinutes: 30, isActive: true },
  { dayOfWeek: 5, startTime: '09:00', endTime: '14:00', slotDurationMinutes: 30, isActive: true },
  { dayOfWeek: 6, startTime: '10:00', endTime: '14:00', slotDurationMinutes: 30, isActive: true },
];

const availabilitySchema = new Schema<IDoctorAvailability>(
  {
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    startTime: { type: String, required: true, trim: true },
    endTime: { type: String, required: true, trim: true },
    slotDurationMinutes: { type: Number, default: 30, min: 15, max: 120 },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const doctorSchema = new Schema<IDoctor>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      sparse: true,
    },
    name: {
      type: String,
      required: [true, 'Doctor name is required'],
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    specialization: {
      type: String,
      required: [true, 'Specialization is required'],
      trim: true,
      maxlength: 100,
    },
    hospital: {
      type: String,
      required: [true, 'Hospital is required'],
      trim: true,
      maxlength: 150,
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      maxlength: 30,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 1000,
      default:
        'Board-certified specialist dedicated to patient-centered outpatient care and evidence-based treatment plans.',
    },
    experienceYears: {
      type: Number,
      min: 0,
      max: 70,
      default: 6,
    },
    consultationFee: {
      type: Number,
      min: 0,
      max: 100000,
      default: 1200,
    },
    currency: {
      type: String,
      default: 'BDT',
      uppercase: true,
      trim: true,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    availability: {
      type: [availabilitySchema],
      default: () => DEFAULT_DOCTOR_AVAILABILITY,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Compound & single-field indexes for fast filtering and sorting
doctorSchema.index({ createdAt: -1 });
doctorSchema.index({ specialization: 1, createdAt: -1 });
doctorSchema.index({ hospital: 1 });
doctorSchema.index({ isAvailable: 1, specialization: 1 });
doctorSchema.index(
  { name: 'text', specialization: 'text', hospital: 'text', email: 'text' },
  { name: 'doctor_search_text_idx' }
);

export const Doctor: Model<IDoctor> =
  mongoose.models.Doctor || mongoose.model<IDoctor>('Doctor', doctorSchema);
