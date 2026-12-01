import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type PatientStatus = 'Active' | 'Follow-up' | 'Recovered';
export type PatientGender = 'Male' | 'Female' | 'Other';

export interface IPatient extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  age: number;
  gender: PatientGender;
  phone: string;
  email?: string;
  condition: string;
  status: PatientStatus;
  notes?: string;
  doctorId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const patientSchema = new Schema<IPatient>(
  {
    name: {
      type: String,
      required: [true, 'Patient name is required'],
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    age: {
      type: Number,
      required: [true, 'Age is required'],
      min: [0, 'Age cannot be negative'],
      max: [130, 'Age must be realistic'],
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Other'],
      required: [true, 'Gender is required'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      maxlength: 30,
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: '',
    },
    condition: {
      type: String,
      required: [true, 'Condition is required'],
      trim: true,
      maxlength: 120,
    },
    status: {
      type: String,
      enum: ['Active', 'Follow-up', 'Recovered'],
      default: 'Active',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: [true, 'Assigned doctor is required'],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Compound & single-field indexes for doctor detail, condition filtering, and analytics
patientSchema.index({ doctorId: 1, createdAt: -1 });
patientSchema.index({ condition: 1, createdAt: -1 });
patientSchema.index({ status: 1 });
patientSchema.index({ createdAt: -1 });
patientSchema.index(
  { name: 'text', condition: 'text', phone: 'text' },
  { name: 'patient_search_text_idx' }
);

export const Patient: Model<IPatient> =
  mongoose.models.Patient || mongoose.model<IPatient>('Patient', patientSchema);
