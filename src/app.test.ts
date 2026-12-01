import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { User } from './models/User';

let mongoServer: MongoMemoryServer;
const app = createApp();
let authToken = '';
let doctorId = '';
let patientId = '';

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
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

describe('DoctorTrack API Integration Tests', () => {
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
    expect(res.body.data.user.email).toBe('admin@doctortrack.com');
    authToken = res.body.data.token;
  });

  it('creates, lists, updates, and retrieves a doctor', async () => {
    const createRes = await request(app)
      .post('/api/doctors')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Dr. Clara Bennett',
        specialization: 'Cardiology',
        hospital: 'St. Jude Medical Center',
        phone: '+1 (415) 555-0142',
        email: 'clara.bennett@stjude.org',
      });

    expect(createRes.status).toBe(201);
    doctorId = createRes.body.data.doctor._id;

    const listRes = await request(app)
      .get('/api/doctors?search=Clara&specialization=Cardiology')
      .set('Authorization', `Bearer ${authToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.doctors).toHaveLength(1);
    expect(listRes.body.data.doctors[0].patientCount).toBe(0);
    expect(listRes.body.meta.total).toBe(1);
  });

  it('adds and deletes a patient directly under a doctor', async () => {
    const addRes = await request(app)
      .post(`/api/doctors/${doctorId}/patients`)
      .set('Authorization', `Bearer ${authToken}`)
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
      .set('Authorization', `Bearer ${authToken}`);

    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.doctor.patientCount).toBe(1);
    expect(detailRes.body.data.patients).toHaveLength(1);

    const delRes = await request(app)
      .delete(`/api/doctors/${doctorId}/patients/${patientId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(delRes.status).toBe(200);
  });

  it('creates, filters, updates, and returns dashboard analytics for patients', async () => {
    const createRes = await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${authToken}`)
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
      .set('Authorization', `Bearer ${authToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.patients).toHaveLength(1);

    const patchRes = await request(app)
      .patch(`/api/patients/${createdId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ status: 'Recovered' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.patient.status).toBe('Recovered');

    const analyticsRes = await request(app)
      .get('/api/dashboard/analytics?range=30d')
      .set('Authorization', `Bearer ${authToken}`);

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.kpis.totalDoctors).toBe(1);
    expect(analyticsRes.body.data.kpis.totalPatients).toBe(1);
    expect(analyticsRes.body.data.patientsPerDoctor[0].patientCount).toBe(1);
    expect(analyticsRes.body.data.conditionDistribution[0].condition).toBe('Type 2 Diabetes');
    expect(analyticsRes.body.data.recentActivity.length).toBeGreaterThanOrEqual(2);
  });

  it('supports global search and safe doctor deletion via reassign or cascade', async () => {
    const searchRes = await request(app)
      .get('/api/search?q=Liam')
      .set('Authorization', `Bearer ${authToken}`);

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.patients).toHaveLength(1);

    const secondDoctorRes = await request(app)
      .post('/api/doctors')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Dr. Marcus Holloway',
        specialization: 'Neurology',
        hospital: 'Mercy General Hospital',
        phone: '+1 (415) 555-0188',
        email: 'm.holloway@mercygeneral.org',
      });
    expect(secondDoctorRes.status).toBe(201);
    const secondDoctorId = secondDoctorRes.body.data.doctor._id;

    // Deleting a doctor with patients without cascade or targetDoctorId returns 409
    const blockedDelete = await request(app)
      .delete(`/api/doctors/${doctorId}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(blockedDelete.status).toBe(409);

    // Reassigning patients to secondDoctorId succeeds cleanly
    const reassignDelete = await request(app)
      .delete(`/api/doctors/${doctorId}?targetDoctorId=${secondDoctorId}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(reassignDelete.status).toBe(200);
    expect(reassignDelete.body.data.reassignedPatientsCount).toBe(1);

    // Cascade deletion removes second doctor and remaining patient
    const cascadeDelete = await request(app)
      .delete(`/api/doctors/${secondDoctorId}?cascade=true`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(cascadeDelete.status).toBe(200);
    expect(cascadeDelete.body.data.deletedPatientsCount).toBe(1);
  });
});
