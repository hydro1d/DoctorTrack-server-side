import { connectDB, disconnectDB } from '../config/db';
import { Appointment } from '../models/Appointment';
import { DEFAULT_DOCTOR_AVAILABILITY, Doctor } from '../models/Doctor';
import { Patient, type PatientGender, type PatientStatus } from '../models/Patient';
import { Payment } from '../models/Payment';
import { User } from '../models/User';
import { buildSlotTimestamp } from '../utils/slots';

function daysAgo(days: number, hourOffset = 10): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hourOffset, (days * 17) % 60, 0, 0);
  return date;
}

function futureDateStr(daysAhead: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysAhead);
  // Skip Sunday (0) because default schedule is Mon-Sat
  if (date.getUTCDay() === 0) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}

const DOCTORS_SEED = [
  {
    name: 'Dr. Clara Bennett',
    specialization: 'Cardiology',
    hospital: 'St. Jude Medical Center',
    phone: '+880 1711-550142',
    email: 'doctor@doctortrack.com',
    fee: 1500,
    experienceYears: 12,
    daysAgo: 88,
  },
  {
    name: 'Dr. Marcus Holloway',
    specialization: 'Neurology',
    hospital: 'Mercy General Hospital',
    phone: '+880 1711-550188',
    email: 'm.holloway@mercygeneral.org',
    fee: 1600,
    experienceYears: 10,
    daysAgo: 82,
  },
  {
    name: 'Dr. Priya Nair',
    specialization: 'Pediatrics',
    hospital: 'Cedar Valley Clinic',
    phone: '+880 1711-550193',
    email: 'priya.nair@cedarvalley.org',
    fee: 1000,
    experienceYears: 8,
    daysAgo: 76,
  },
  {
    name: 'Dr. Julian Reyes',
    specialization: 'Orthopedics',
    hospital: 'Horizon Health Institute',
    phone: '+880 1711-550124',
    email: 'j.reyes@horizonhealth.org',
    fee: 1400,
    experienceYears: 11,
    daysAgo: 71,
  },
  {
    name: 'Dr. Hannah Lindqvist',
    specialization: 'Dermatology',
    hospital: 'Oakridge Specialty Hospital',
    phone: '+880 1711-550167',
    email: 'h.lindqvist@oakridgehealth.org',
    fee: 1100,
    experienceYears: 7,
    daysAgo: 64,
  },
  {
    name: 'Dr. Samuel Okafor',
    specialization: 'Internal Medicine',
    hospital: 'St. Jude Medical Center',
    phone: '+880 1711-550175',
    email: 's.okafor@stjude-clinic.org',
    fee: 1200,
    experienceYears: 9,
    daysAgo: 58,
  },
  {
    name: 'Dr. Mei-Ling Zhou',
    specialization: 'Endocrinology',
    hospital: 'Cedar Valley Clinic',
    phone: '+880 1711-550119',
    email: 'meiling.zhou@cedarvalley.org',
    fee: 1300,
    experienceYears: 9,
    daysAgo: 51,
  },
  {
    name: 'Dr. Daniel Kowalski',
    specialization: 'Pulmonology',
    hospital: 'Mercy General Hospital',
    phone: '+880 1711-550154',
    email: 'd.kowalski@mercygeneral.org',
    fee: 1350,
    experienceYears: 8,
    daysAgo: 44,
  },
  {
    name: 'Dr. Sofia Alvarez',
    specialization: 'Psychiatry',
    hospital: 'Horizon Health Institute',
    phone: '+880 1711-550136',
    email: 'sofia.alvarez@horizonhealth.org',
    fee: 1500,
    experienceYears: 10,
    daysAgo: 37,
  },
  {
    name: 'Dr. Ethan Mercer',
    specialization: 'Cardiology',
    hospital: 'Oakridge Specialty Hospital',
    phone: '+880 1711-550161',
    email: 'e.mercer@oakridgehealth.org',
    fee: 1450,
    experienceYears: 7,
    daysAgo: 29,
  },
  {
    name: 'Dr. Nadia Al-Mansoor',
    specialization: 'Internal Medicine',
    hospital: 'Mercy General Hospital',
    phone: '+880 1711-550199',
    email: 'nadia.almansoor@mercygeneral.org',
    fee: 1100,
    experienceYears: 6,
    daysAgo: 23,
  },
  {
    name: 'Dr. Lucas Moreau',
    specialization: 'Orthopedics',
    hospital: 'Cedar Valley Clinic',
    phone: '+880 1711-550108',
    email: 'l.moreau@cedarvalley.org',
    fee: 1250,
    experienceYears: 6,
    daysAgo: 17,
  },
  {
    name: 'Dr. Rachel Kim',
    specialization: 'Pediatrics',
    hospital: 'St. Jude Medical Center',
    phone: '+880 1711-550149',
    email: 'rachel.kim@stjude-clinic.org',
    fee: 1000,
    experienceYears: 5,
    daysAgo: 12,
  },
  {
    name: 'Dr. Victor Patel',
    specialization: 'Neurology',
    hospital: 'Horizon Health Institute',
    phone: '+880 1711-550172',
    email: 'v.patel@horizonhealth.org',
    fee: 1550,
    experienceYears: 11,
    daysAgo: 6,
  },
  {
    name: 'Dr. Grace Thornton',
    specialization: 'Dermatology',
    hospital: 'Oakridge Specialty Hospital',
    phone: '+880 1711-550181',
    email: 'g.thornton@oakridgehealth.org',
    fee: 1050,
    experienceYears: 5,
    daysAgo: 2,
  },
];

const FIRST_NAMES = [
  'Olivia', 'Liam', 'Emma', 'Noah', 'Ava', 'Oliver', 'Sophia', 'Elijah',
  'Isabella', 'James', 'Mia', 'William', 'Charlotte', 'Benjamin', 'Amelia',
  'Lucas', 'Harper', 'Henry', 'Evelyn', 'Alexander', 'Abigail', 'Mason',
  'Emily', 'Ethan', 'Elizabeth', 'Daniel', 'Sofia', 'Matthew', 'Avery',
  'Jackson', 'Scarlett', 'Sebastian', 'Chloe', 'Aiden', 'Victoria',
];

const LAST_NAMES = [
  'Carter', 'Mitchell', 'Perez', 'Roberts', 'Turner', 'Phillips', 'Campbell',
  'Parker', 'Evans', 'Edwards', 'Collins', 'Stewart', 'Sanchez', 'Morris',
  'Rogers', 'Reed', 'Cook', 'Morgan', 'Bell', 'Murphy', 'Bailey', 'Rivera',
  'Cooper', 'Richardson', 'Cox', 'Howard', 'Ward', 'Torres', 'Peterson',
];

const CONDITIONS = [
  'Hypertension',
  'Type 2 Diabetes',
  'Migraine',
  'Asthma',
  'Osteoarthritis',
  'Anxiety Disorder',
  'Cardiac Arrhythmia',
  'Contact Dermatitis',
  'Hypothyroidism',
  'Sleep Apnea',
];

const NOTES_TEMPLATES = [
  'Responding well to current medication plan; scheduled routine vitals check.',
  'Follow-up blood panel requested before adjusting dosage.',
  'Symptoms stabilized after initial outpatient consultation.',
  'Advised lifestyle modifications and bi-weekly telehealth check-in.',
  'Cleared for reduced monitoring cadence; continue preventive care.',
];

const DOCTOR_WEIGHTS = [8, 7, 6, 5, 4, 7, 5, 4, 5, 4, 3, 3, 3, 2, 2];

async function seed() {
  console.log('Connecting to MongoDB...');
  await connectDB();

  console.log('Clearing existing collections...');
  await Promise.all([
    Payment.deleteMany({}),
    Appointment.deleteMany({}),
    User.deleteMany({}),
    Doctor.deleteMany({}),
    Patient.deleteMany({}),
  ]);

  console.log('Seeding 15 doctors...');
  const createdDoctors = await Doctor.insertMany(
    DOCTORS_SEED.map((doc) => {
      const createdAt = daysAgo(doc.daysAgo, 9);
      return {
        name: doc.name,
        specialization: doc.specialization,
        hospital: doc.hospital,
        phone: doc.phone,
        email: doc.email,
        consultationFee: doc.fee,
        experienceYears: doc.experienceYears,
        currency: 'BDT',
        isAvailable: true,
        availability: DEFAULT_DOCTOR_AVAILABILITY,
        createdAt,
        updatedAt: createdAt,
      };
    })
  );

  console.log('Creating demo Admin, Doctor, and Patient user accounts...');
  await User.create({
    name: 'Dr. Elena Vance',
    email: 'admin@doctortrack.com',
    password: 'Admin@123',
    role: 'admin',
    phone: '+880 1711-000001',
  });

  const primaryDoctor = createdDoctors[0]!;
  const doctorUser = await User.create({
    name: primaryDoctor.name,
    email: 'doctor@doctortrack.com',
    password: 'Doctor@123',
    role: 'doctor',
    phone: primaryDoctor.phone,
    doctorProfileId: primaryDoctor._id,
  });
  await Doctor.findByIdAndUpdate(primaryDoctor._id, { userId: doctorUser._id });

  const secondDoctor = createdDoctors[1]!;
  const secondDoctorUser = await User.create({
    name: secondDoctor.name,
    email: secondDoctor.email,
    password: 'Doctor@123',
    role: 'doctor',
    phone: secondDoctor.phone,
    doctorProfileId: secondDoctor._id,
  });
  await Doctor.findByIdAndUpdate(secondDoctor._id, { userId: secondDoctorUser._id });

  const demoPatient = await User.create({
    name: 'Aarav Rahman',
    email: 'patient@doctortrack.com',
    password: 'Patient@123',
    role: 'patient',
    phone: '+880 1712-345678',
    age: 32,
    gender: 'Male',
  });

  const secondaryPatient = await User.create({
    name: 'Nusrat Jahan',
    email: 'nusrat.jahan@patientmail.org',
    password: 'Patient@123',
    role: 'patient',
    phone: '+880 1712-987654',
    age: 28,
    gender: 'Female',
  });

  console.log('Seeding 68 clinical patient directory records...');
  const patientDocs: Array<{
    name: string;
    age: number;
    gender: PatientGender;
    phone: string;
    email: string;
    condition: string;
    status: PatientStatus;
    notes: string;
    doctorId: (typeof createdDoctors)[number]['_id'];
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const genders: PatientGender[] = ['Female', 'Male', 'Other'];
  let patientIndex = 0;

  for (let dIdx = 0; dIdx < createdDoctors.length; dIdx += 1) {
    const doctor = createdDoctors[dIdx]!;
    const doctorSeed = DOCTORS_SEED[dIdx]!;
    const count = DOCTOR_WEIGHTS[dIdx] ?? 4;

    for (let k = 0; k < count; k += 1) {
      const first = FIRST_NAMES[(patientIndex * 3 + k) % FIRST_NAMES.length]!;
      const last = LAST_NAMES[(patientIndex * 5 + dIdx) % LAST_NAMES.length]!;
      const fullName = `${first} ${last}`;
      const maxDays = Math.max(1, doctorSeed.daysAgo);
      const patientAgeDays = (patientIndex * 7 + k * 3) % (maxDays + 1);
      const createdAt = daysAgo(patientAgeDays, 8 + (patientIndex % 9));

      const status: PatientStatus =
        patientIndex % 5 === 0
          ? 'Recovered'
          : patientIndex % 3 === 0
            ? 'Follow-up'
            : 'Active';

      const gender = genders[patientIndex % 11 === 0 ? 2 : patientIndex % 2]!;
      const condition = CONDITIONS[(patientIndex + dIdx) % CONDITIONS.length]!;

      patientDocs.push({
        name: fullName,
        age: 18 + ((patientIndex * 7) % 64),
        gender,
        phone: `+1 (415) 6${String(10 + (patientIndex % 89)).padStart(2, '0')}-${String(1000 + ((patientIndex * 137) % 8999)).padStart(4, '0')}`,
        email: `${first.toLowerCase()}.${last.toLowerCase()}${patientIndex}@patientmail.org`,
        condition,
        status,
        notes: NOTES_TEMPLATES[patientIndex % NOTES_TEMPLATES.length]!,
        doctorId: doctor._id,
        createdAt,
        updatedAt: createdAt,
      });

      patientIndex += 1;
    }
  }

  await Patient.insertMany(patientDocs);

  console.log('Seeding appointments & SSLCommerz sandbox payment history...');
  const day1 = futureDateStr(2);
  const day2 = futureDateStr(4);
  const pastDay = daysAgo(5).toISOString().slice(0, 10);

  const appt1 = await Appointment.create({
    patientUserId: demoPatient._id,
    doctorId: primaryDoctor._id,
    appointmentDate: day1,
    timeSlot: '10:00',
    slotStartAt: buildSlotTimestamp(day1, '10:00'),
    reason: 'Annual cardiac wellness check & ECG review',
    consultationFee: primaryDoctor.consultationFee,
    currency: 'BDT',
    status: 'Approved',
    paymentStatus: 'Paid',
  });

  const appt2 = await Appointment.create({
    patientUserId: demoPatient._id,
    doctorId: secondDoctor._id,
    appointmentDate: day2,
    timeSlot: '11:30',
    slotStartAt: buildSlotTimestamp(day2, '11:30'),
    reason: 'Recurring migraine consultation',
    consultationFee: secondDoctor.consultationFee,
    currency: 'BDT',
    status: 'Payment Pending',
    paymentStatus: 'Unpaid',
  });

  const appt3 = await Appointment.create({
    patientUserId: secondaryPatient._id,
    doctorId: primaryDoctor._id,
    appointmentDate: day1,
    timeSlot: '11:00',
    slotStartAt: buildSlotTimestamp(day1, '11:00'),
    reason: 'Blood pressure follow-up & medication titration',
    consultationFee: primaryDoctor.consultationFee,
    currency: 'BDT',
    status: 'Pending',
    paymentStatus: 'Paid',
  });

  const appt4 = await Appointment.create({
    patientUserId: demoPatient._id,
    doctorId: primaryDoctor._id,
    appointmentDate: pastDay,
    timeSlot: '09:30',
    slotStartAt: buildSlotTimestamp(pastDay, '09:30'),
    reason: 'Initial cardiology screening',
    doctorNotes: 'Vitals normal; continue low-sodium diet.',
    consultationFee: primaryDoctor.consultationFee,
    currency: 'BDT',
    status: 'Completed',
    paymentStatus: 'Paid',
  });

  await Payment.insertMany([
    {
      appointmentId: appt1._id,
      patientUserId: demoPatient._id,
      doctorId: primaryDoctor._id,
      tranId: 'DTA-SEED-1001',
      valId: 'VAL-SEED-1001',
      cardType: 'VISA-SSL',
      amount: primaryDoctor.consultationFee,
      currency: 'BDT',
      gateway: 'sslcommerz',
      status: 'Paid',
      verifiedAt: daysAgo(1),
    },
    {
      appointmentId: appt3._id,
      patientUserId: secondaryPatient._id,
      doctorId: primaryDoctor._id,
      tranId: 'DTA-SEED-1002',
      valId: 'VAL-SEED-1002',
      cardType: 'BKASH-BKash',
      amount: primaryDoctor.consultationFee,
      currency: 'BDT',
      gateway: 'sslcommerz',
      status: 'Paid',
      verifiedAt: daysAgo(1),
    },
    {
      appointmentId: appt4._id,
      patientUserId: demoPatient._id,
      doctorId: primaryDoctor._id,
      tranId: 'DTA-SEED-1003',
      valId: 'VAL-SEED-1003',
      cardType: 'MASTER-SSL',
      amount: primaryDoctor.consultationFee,
      currency: 'BDT',
      gateway: 'sslcommerz',
      status: 'Paid',
      verifiedAt: daysAgo(5),
    },
    {
      appointmentId: appt2._id,
      patientUserId: demoPatient._id,
      doctorId: secondDoctor._id,
      tranId: 'DTA-SEED-1004',
      amount: secondDoctor.consultationFee,
      currency: 'BDT',
      gateway: 'sslcommerz',
      status: 'Pending',
    },
  ]);

  console.log(
    `Seed complete: 5 users, ${createdDoctors.length} doctors, ${patientDocs.length} clinical patients, 4 appointments, 4 payments.`
  );
  console.log('Demo Accounts:');
  console.log('  Admin:   admin@doctortrack.com   / Admin@123');
  console.log('  Doctor:  doctor@doctortrack.com  / Doctor@123');
  console.log('  Patient: patient@doctortrack.com / Patient@123');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB();
  });
