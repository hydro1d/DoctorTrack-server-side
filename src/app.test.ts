import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { Appointment } from './models/Appointment';
import { Doctor } from './models/Doctor';
import { Payment } from './models/Payment';
import { User } from './models/User';

let mongoServer: MongoMemoryServer;
const app = createApp();
let adminToken = '';
let patientToken = '';
let secondPatientToken = '';
let doctorToken = '';
let doctorId = '';
let patientId = '';
let patientUserId = '';

function getNextWeekdayDate(daysAhead = 3): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  if (d.getUTCDay() === 0) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.syncIndexes(),
    Doctor.syncIndexes(),
    Appointment.syncIndexes(),
    Payment.syncIndexes(),
  ]);
  await User.create({
    name: 'Test Admin',
    email: 'admin@doctortrack.com',
    password: 'Admin@123',
    role: 'admin',
  });
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('DoctTrackAppoint API Integration Tests', () => {
  it('rejects unauthenticated requests to protected routes with 401', async () => {
    const res = await request(app).get('/api/doctors');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('logs in admin and returns JWT token + cookie', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@doctortrack.com', password: 'Admin@123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.role).toBe('admin');
    adminToken = res.body.data.token;
  });

  it('registers patients and rejects self-assigned admin role', async () => {
    const badReg = await request(app).post('/api/auth/register').send({
      name: 'Hacker',
      email: 'hacker@test.com',
      password: 'Password123',
      role: 'admin',
    });
    expect(badReg.status).toBe(400);

    const reg1 = await request(app).post('/api/auth/register').send({
      name: 'Patient One',
      email: 'patient1@test.com',
      password: 'Password123',
      phone: '+8801711111111',
      age: 29,
      gender: 'Male',
    });
    expect(reg1.status).toBe(201);
    expect(reg1.body.data.user.role).toBe('patient');
    patientToken = reg1.body.data.token;
    patientUserId = reg1.body.data.user.id;

    const reg2 = await request(app).post('/api/auth/register').send({
      name: 'Patient Two',
      email: 'patient2@test.com',
      password: 'Password123',
    });
    expect(reg2.status).toBe(201);
    secondPatientToken = reg2.body.data.token;
  });

  it('creates, lists, updates, and retrieves a doctor', async () => {
    const createRes = await request(app)
      .post('/api/doctors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dr. Clara Bennett',
        specialization: 'Cardiology',
        hospital: 'St. Jude Medical Center',
        phone: '+880 1711-550142',
        email: 'clara.bennett@stjude.org',
        consultationFee: 1500,
      });

    expect(createRes.status).toBe(201);
    doctorId = createRes.body.data.doctor._id;

    const listRes = await request(app)
      .get('/api/doctors?search=Clara&specialization=Cardiology')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.doctors).toHaveLength(1);
    expect(listRes.body.data.doctors[0].patientCount).toBe(0);
    expect(listRes.body.meta.total).toBe(1);
  });

  it('enforces RBAC restrictions across roles', async () => {
    // Patient cannot access admin users, clinical patient roster, or admin analytics
    const pUsers = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(pUsers.status).toBe(403);

    const pRoster = await request(app)
      .get('/api/patients')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(pRoster.status).toBe(403);

    const pAnalytics = await request(app)
      .get('/api/dashboard/analytics')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(pAnalytics.status).toBe(403);

    // Patient cannot create doctors
    const pDocCreate = await request(app)
      .post('/api/doctors')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        name: 'Dr. Fake',
        specialization: 'Neurology',
        hospital: 'Fake',
        phone: '01700000000',
        email: 'fake@test.com',
      });
    expect(pDocCreate.status).toBe(403);
  });

  it('adds and deletes a patient directly under a doctor', async () => {
    const addRes = await request(app)
      .post(`/api/doctors/${doctorId}/patients`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Olivia Carter',
        age: 34,
        gender: 'Female',
        phone: '+1 (415) 610-1234',
        email: 'olivia.carter@patientmail.org',
        condition: 'Hypertension',
        status: 'Active',
        notes: 'Initial evaluation',
      });

    expect(addRes.status).toBe(201);
    patientId = addRes.body.data.patient._id;

    const detailRes = await request(app)
      .get(`/api/doctors/${doctorId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.doctor.patientCount).toBe(1);
    expect(detailRes.body.data.patients).toHaveLength(1);

    const delRes = await request(app)
      .delete(`/api/doctors/${doctorId}/patients/${patientId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(delRes.status).toBe(200);
  });

  it('creates, filters, updates, and returns dashboard analytics for patients', async () => {
    const createRes = await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Liam Mitchell',
        age: 45,
        gender: 'Male',
        phone: '+1 (415) 610-5678',
        condition: 'Type 2 Diabetes',
        status: 'Follow-up',
        doctorId,
      });

    expect(createRes.status).toBe(201);
    const createdId = createRes.body.data.patient._id;

    const listRes = await request(app)
      .get('/api/patients?condition=Type%202%20Diabetes&status=Follow-up')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.patients).toHaveLength(1);

    const patchRes = await request(app)
      .patch(`/api/patients/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Recovered' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.patient.status).toBe('Recovered');

    const analyticsRes = await request(app)
      .get('/api/dashboard/analytics?range=30d')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.kpis.totalDoctors).toBe(1);
    expect(analyticsRes.body.data.kpis.totalPatients).toBe(1);
    expect(analyticsRes.body.data.platformStats).toBeDefined();
    expect(analyticsRes.body.data.recentActivity.length).toBeGreaterThanOrEqual(2);
  });

  it('enforces slot availability, double-booking prevention, ownership, and doctor approval', async () => {
    // Admin creates/promotes a doctor user linked to clara.bennett@stjude.org
    await User.create({
      name: 'Dr. Clara Bennett',
      email: 'clara.bennett@stjude.org',
      password: 'Password123',
      role: 'doctor',
      doctorProfileId: doctorId,
    });
    const docLogin = await request(app).post('/api/auth/login').send({
      email: 'clara.bennett@stjude.org',
      password: 'Password123',
    });
    expect(docLogin.status).toBe(200);
    doctorToken = docLogin.body.data.token;

    const futureDate = getNextWeekdayDate(3);

    // Check available slots
    const slotsRes = await request(app)
      .get(`/api/doctors/${doctorId}/slots?date=${futureDate}`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(slotsRes.status).toBe(200);
    expect(slotsRes.body.data.slots.length).toBeGreaterThan(0);
    const chosenSlot = slotsRes.body.data.slots.find(
      (s: { available: boolean }) => s.available
    ).time;

    // Reject past date booking
    const pastRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId,
        appointmentDate: '2020-01-15',
        timeSlot: '10:00',
        reason: 'Past booking attempt',
      });
    expect(pastRes.status).toBe(400);

    // Patient 1 books slot
    const bookRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId,
        appointmentDate: futureDate,
        timeSlot: chosenSlot,
        reason: 'Chest tightness evaluation',
      });
    expect(bookRes.status).toBe(201);
    const apptId = bookRes.body.data.appointment._id;
    expect(bookRes.body.data.appointment.status).toBe('Payment Pending');

    // Patient 2 cannot double-book the exact same slot
    const doubleBookRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${secondPatientToken}`)
      .send({
        doctorId,
        appointmentDate: futureDate,
        timeSlot: chosenSlot,
        reason: 'Competing booking',
      });
    expect(doubleBookRes.status).toBe(409);

    // Patient 2 cannot cancel or view Patient 1's appointment
    const unauthCancel = await request(app)
      .patch(`/api/appointments/${apptId}/status`)
      .set('Authorization', `Bearer ${secondPatientToken}`)
      .send({ status: 'Cancelled' });
    expect(unauthCancel.status).toBe(403);

    // Doctor cannot approve unpaid appointment before payment is verified
    const unpaidApprove = await request(app)
      .patch(`/api/appointments/${apptId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'Approved' });
    expect(unpaidApprove.status).toBe(400);

    // Simulate verified payment in DB (as SSLCommerz validator would set)
    await Appointment.findByIdAndUpdate(apptId, {
      paymentStatus: 'Paid',
      status: 'Pending',
    });

    // Doctor approves paid appointment, then marks Completed
    const approveRes = await request(app)
      .patch(`/api/appointments/${apptId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'Approved', doctorNotes: 'Bring previous ECG' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.appointment.status).toBe('Approved');

    const completeRes = await request(app)
      .patch(`/api/appointments/${apptId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'Completed' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.appointment.status).toBe('Completed');
  });

  it('supports admin user role updates, user blocking, and safe doctor deletion', async () => {
    const usersRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.data.summary.totalUsers).toBeGreaterThanOrEqual(4);

    // Admin blocks Patient 1
    const blockRes = await request(app)
      .patch(`/api/admin/users/${patientUserId}/block`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isBlocked: true });
    expect(blockRes.status).toBe(200);
    expect(blockRes.body.data.user.isBlocked).toBe(true);

    // Blocked patient cannot call protected APIs or log in
    const blockedApi = await request(app)
      .get('/api/appointments')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(blockedApi.status).toBe(403);

    const blockedLogin = await request(app).post('/api/auth/login').send({
      email: 'patient1@test.com',
      password: 'Password123',
    });
    expect(blockedLogin.status).toBe(403);

    // Unblock and change role
    await request(app)
      .patch(`/api/admin/users/${patientUserId}/block`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isBlocked: false });

    const roleChange = await request(app)
      .patch(`/api/admin/users/${patientUserId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'doctor', specialization: 'Pediatrics' });
    expect(roleChange.status).toBe(200);
    expect(roleChange.body.data.user.role).toBe('doctor');
    expect(roleChange.body.data.user.doctorProfileId).toBeTruthy();

    // Global search + safe doctor deletion
    const searchRes = await request(app)
      .get('/api/search?q=Liam')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.patients).toHaveLength(1);

    const secondDoctorRes = await request(app)
      .post('/api/doctors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dr. Marcus Holloway',
        specialization: 'Neurology',
        hospital: 'Mercy General Hospital',
        phone: '+1 (415) 555-0188',
        email: 'm.holloway@mercygeneral.org',
      });
    expect(secondDoctorRes.status).toBe(201);
    const secondDoctorId = secondDoctorRes.body.data.doctor._id;

    const blockedDelete = await request(app)
      .delete(`/api/doctors/${doctorId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blockedDelete.status).toBe(409);

    const reassignDelete = await request(app)
      .delete(`/api/doctors/${doctorId}?targetDoctorId=${secondDoctorId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reassignDelete.status).toBe(200);
    expect(reassignDelete.body.data.reassignedPatientsCount).toBe(1);

    const cascadeDelete = await request(app)
      .delete(`/api/doctors/${secondDoctorId}?cascade=true`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(cascadeDelete.status).toBe(200);
    expect(cascadeDelete.body.data.deletedPatientsCount).toBe(1);
  });
});
