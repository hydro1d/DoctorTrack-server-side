import { DEFAULT_DOCTOR_AVAILABILITY, Doctor } from '../models/Doctor';
import { User } from '../models/User';

/**
 * Idempotently ensures default demo accounts (Admin, Doctor, Patient) and
 * missing availability/fee defaults on legacy Doctor records exist without
 * overwriting any existing user passwords or clinic data.
 */
export async function ensureDemoData(): Promise<void> {
  // Backfill legacy Doctor documents created before DoctTrackAppoint v2 fields
  await Doctor.updateMany(
    {
      $or: [{ availability: { $exists: false } }, { availability: { $size: 0 } }],
    },
    { $set: { availability: DEFAULT_DOCTOR_AVAILABILITY } }
  );

  await Doctor.updateMany(
    { consultationFee: { $exists: false } },
    { $set: { consultationFee: 1200 } }
  );

  await Doctor.updateMany(
    { currency: { $exists: false } },
    { $set: { currency: 'BDT' } }
  );

  await Doctor.updateMany(
    { isAvailable: { $exists: false } },
    { $set: { isAvailable: true } }
  );

  const adminUser = await User.findOne({ email: 'admin@doctortrack.com' });
  if (!adminUser) {
    await User.create({
      name: 'Admin',
      email: 'admin@doctortrack.com',
      password: 'Admin@123',
      role: 'admin',
      authProvider: 'local',
      phone: '+880 1711-000001',
    });
  } else if (adminUser.name === 'Dr. Elena Vance') {
    adminUser.name = 'Admin';
    await adminUser.save();
  }

  let demoDoctorUser = await User.findOne({ email: 'doctor@doctortrack.com' });
  if (!demoDoctorUser) {
    // Link an unowned existing doctor profile (preferring Dr. Clara Bennett) or create one
    let doctorProfile = await Doctor.findOne({ email: 'doctor@doctortrack.com' });
    if (!doctorProfile) {
      doctorProfile = await Doctor.findOne({
        name: 'Dr. Clara Bennett',
        $or: [{ userId: null }, { userId: { $exists: false } }],
      });
    }
    if (!doctorProfile) {
      doctorProfile = await Doctor.create({
        name: 'Dr. Clara Bennett',
        specialization: 'Cardiology',
        hospital: 'St. Jude Medical Center',
        phone: '+880 1711-550142',
        email: 'doctor@doctortrack.com',
        consultationFee: 1500,
        experienceYears: 12,
        currency: 'BDT',
        isAvailable: true,
        availability: DEFAULT_DOCTOR_AVAILABILITY,
      });
    }

    demoDoctorUser = await User.create({
      name: doctorProfile.name,
      email: 'doctor@doctortrack.com',
      password: 'Doctor@123',
      role: 'doctor',
      authProvider: 'local',
      phone: doctorProfile.phone || '+880 1711-550142',
      doctorProfileId: doctorProfile._id,
    });

    if (!doctorProfile.userId) {
      doctorProfile.userId = demoDoctorUser._id;
      await doctorProfile.save();
    }
  } else if (demoDoctorUser.role === 'doctor' && !demoDoctorUser.doctorProfileId) {
    let doctorProfile = await Doctor.findOne({ email: 'doctor@doctortrack.com' });
    if (!doctorProfile) {
      doctorProfile = await Doctor.findOne({
        $or: [{ userId: null }, { userId: { $exists: false } }],
      });
    }
    if (doctorProfile) {
      demoDoctorUser.doctorProfileId = doctorProfile._id;
      await demoDoctorUser.save();
      if (!doctorProfile.userId) {
        doctorProfile.userId = demoDoctorUser._id;
        await doctorProfile.save();
      }
    }
  }

  const patientExists = await User.exists({ email: 'patient@doctortrack.com' });
  if (!patientExists) {
    await User.create({
      name: 'Aarav Rahman',
      email: 'patient@doctortrack.com',
      password: 'Patient@123',
      role: 'patient',
      authProvider: 'local',
      phone: '+880 1712-345678',
      age: 32,
      gender: 'Male',
    });
  }
}
