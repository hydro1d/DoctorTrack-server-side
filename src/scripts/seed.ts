import { connectDB, disconnectDB } from '../config/db';
import { Doctor } from '../models/Doctor';
import { Patient, type PatientGender, type PatientStatus } from '../models/Patient';
import { User } from '../models/User';

function daysAgo(days: number, hourOffset = 10): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hourOffset, (days * 17) % 60, 0, 0);
  return date;
}

const DOCTORS_SEED = [
  {
    name: 'Dr. Clara Bennett',
    specialization: 'Cardiology',
    hospital: 'St. Jude Medical Center',
    phone: '+1 (415) 555-0142',
    email: 'clara.bennett@stjude-clinic.org',
    daysAgo: 88,
  },
  {
    name: 'Dr. Marcus Holloway',
    specialization: 'Neurology',
    hospital: 'Mercy General Hospital',
    phone: '+1 (415) 555-0188',
    email: 'm.holloway@mercygeneral.org',
    daysAgo: 82,
  },
  {
    name: 'Dr. Priya Nair',
    specialization: 'Pediatrics',
    hospital: 'Cedar Valley Clinic',
    phone: '+1 (415) 555-0193',
    email: 'priya.nair@cedarvalley.org',
    daysAgo: 76,
  },
  {
    name: 'Dr. Julian Reyes',
    specialization: 'Orthopedics',
    hospital: 'Horizon Health Institute',
    phone: '+1 (415) 555-0124',
    email: 'j.reyes@horizonhealth.org',
    daysAgo: 71,
  },
  {
    name: 'Dr. Hannah Lindqvist',
    specialization: 'Dermatology',
    hospital: 'Oakridge Specialty Hospital',
    phone: '+1 (415) 555-0167',
    email: 'h.lindqvist@oakridgehealth.org',
    daysAgo: 64,
  },
  {
    name: 'Dr. Samuel Okafor',
    specialization: 'Internal Medicine',
    hospital: 'St. Jude Medical Center',
    phone: '+1 (415) 555-0175',
    email: 's.okafor@stjude-clinic.org',
    daysAgo: 58,
  },
  {
    name: 'Dr. Mei-Ling Zhou',
    specialization: 'Endocrinology',
    hospital: 'Cedar Valley Clinic',
    phone: '+1 (415) 555-0119',
    email: 'meiling.zhou@cedarvalley.org',
    daysAgo: 51,
  },
  {
    name: 'Dr. Daniel Kowalski',
    specialization: 'Pulmonology',
    hospital: 'Mercy General Hospital',
    phone: '+1 (415) 555-0154',
    email: 'd.kowalski@mercygeneral.org',
    daysAgo: 44,
  },
  {
    name: 'Dr. Sofia Alvarez',
    specialization: 'Psychiatry',
    hospital: 'Horizon Health Institute',
    phone: '+1 (415) 555-0136',
    email: 'sofia.alvarez@horizonhealth.org',
    daysAgo: 37,
  },
  {
    name: 'Dr. Ethan Mercer',
    specialization: 'Cardiology',
    hospital: 'Oakridge Specialty Hospital',
    phone: '+1 (415) 555-0161',
    email: 'e.mercer@oakridgehealth.org',
    daysAgo: 29,
  },
  {
    name: 'Dr. Nadia Al-Mansoor',
    specialization: 'Internal Medicine',
    hospital: 'Mercy General Hospital',
    phone: '+1 (415) 555-0199',
    email: 'nadia.almansoor@mercygeneral.org',
    daysAgo: 23,
  },
  {
    name: 'Dr. Lucas Moreau',
    specialization: 'Orthopedics',
    hospital: 'Cedar Valley Clinic',
    phone: '+1 (415) 555-0108',
    email: 'l.moreau@cedarvalley.org',
    daysAgo: 17,
  },
  {
    name: 'Dr. Rachel Kim',
    specialization: 'Pediatrics',
    hospital: 'St. Jude Medical Center',
    phone: '+1 (415) 555-0149',
    email: 'rachel.kim@stjude-clinic.org',
    daysAgo: 12,
  },
  {
    name: 'Dr. Victor Patel',
    specialization: 'Neurology',
    hospital: 'Horizon Health Institute',
    phone: '+1 (415) 555-0172',
    email: 'v.patel@horizonhealth.org',
    daysAgo: 6,
  },
  {
    name: 'Dr. Grace Thornton',
    specialization: 'Dermatology',
    hospital: 'Oakridge Specialty Hospital',
    phone: '+1 (415) 555-0181',
    email: 'g.thornton@oakridgehealth.org',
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

const STATUSES: PatientStatus[] = ['Active', 'Follow-up', 'Recovered'];
const GENDERS: PatientGender[] = ['Female', 'Male', 'Other'];

const NOTES_TEMPLATES = [
  'Responding well to current medication plan; scheduled routine vitals check.',
  'Follow-up blood panel requested before adjusting dosage.',
  'Symptoms stabilized after initial outpatient consultation.',
  'Advised lifestyle modifications and bi-weekly telehealth check-in.',
  'Cleared for reduced monitoring cadence; continue preventive care.',
];

// Weighted distribution of doctor assignments so workload chart shows realistic variance
const DOCTOR_WEIGHTS = [8, 7, 6, 5, 4, 7, 5, 4, 5, 4, 3, 3, 3, 2, 2];

async function seed() {
  console.log('Connecting to MongoDB...');
  await connectDB();

  console.log('Clearing existing collections...');
  await Promise.all([
    User.deleteMany({}),
    Doctor.deleteMany({}),
    Patient.deleteMany({}),
  ]);

  console.log('Creating demo admin account...');
  await User.create({
    name: 'Dr. Elena Vance',
    email: 'admin@doctortrack.com',
    password: 'Admin@123',
    role: 'admin',
  });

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
        createdAt,
        updatedAt: createdAt,
      };
    })
  );

  console.log('Seeding 68 patients across the past 90 days...');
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

      const gender = GENDERS[patientIndex % 11 === 0 ? 2 : patientIndex % 2]!;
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

  console.log(
    `Seed complete: 1 admin, ${createdDoctors.length} doctors, ${patientDocs.length} patients.`
  );
  console.log('Demo Login: admin@doctortrack.com / Admin@123');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB();
  });
