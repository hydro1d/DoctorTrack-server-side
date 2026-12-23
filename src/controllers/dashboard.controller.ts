import type { Request, Response } from 'express';
import type { PipelineStage } from 'mongoose';
import { Appointment } from '../models/Appointment';
import { Doctor } from '../models/Doctor';
import { Patient } from '../models/Patient';
import { Payment } from '../models/Payment';
import { User } from '../models/User';
import type { AnalyticsQuery } from '../schemas/dashboard.schema';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';

interface TimelineAggregateRow {
  _id: string;
  doctors: number;
  patients: number;
}

interface DoctorWorkloadRow {
  doctorId: string;
  name: string;
  specialization: string;
  hospital: string;
  patientCount: number;
}

interface ConditionRow {
  condition: string;
  count: number;
}

interface StatusRow {
  status: string;
  count: number;
}

function getRangeDays(range: AnalyticsQuery['range']): number | null {
  switch (range) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    case 'all':
      return null;
  }
}

function formatDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function fillTimelineGaps(
  rows: TimelineAggregateRow[],
  days: number | null
): Array<{ date: string; label: string; doctors: number; patients: number }> {
  const rowMap = new Map<string, { doctors: number; patients: number }>();
  for (const row of rows) {
    rowMap.set(row._id, { doctors: row.doctors, patients: row.patients });
  }

  const now = new Date();
  now.setUTCHours(0, 0, 0, 0);

  let totalDays = days;
  if (totalDays === null) {
    const sortedKeys = rows.map((r) => r._id).sort();
    const earliest = sortedKeys[0] ? new Date(`${sortedKeys[0]}T00:00:00.000Z`) : now;
    const diff = Math.ceil((now.getTime() - earliest.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    totalDays = Math.min(Math.max(diff, 14), 180);
  }

  const result: Array<{ date: string; label: string; doctors: number; patients: number }> = [];
  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setUTCDate(now.getUTCDate() - i);
    const key = formatDateKey(d);
    const counts = rowMap.get(key) ?? { doctors: 0, patients: 0 };
    const label = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    result.push({
      date: key,
      label,
      doctors: counts.doctors,
      patients: counts.patients,
    });
  }

  return result;
}

export const getDashboardAnalytics = asyncHandler(
  async (req: Request, res: Response) => {
    const { range } = req.query as unknown as AnalyticsQuery;
    const rangeDays = getRangeDays(range);

    const now = new Date();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setUTCDate(now.getUTCDate() - 30);

    const sixtyDaysAgo = new Date(now);
    sixtyDaysAgo.setUTCDate(now.getUTCDate() - 60);

    const rangeStart = rangeDays
      ? (() => {
          const d = new Date(now);
          d.setUTCHours(0, 0, 0, 0);
          d.setUTCDate(d.getUTCDate() - (rangeDays - 1));
          return d;
        })()
      : null;

    const timelineMatch: Record<string, unknown> = rangeStart
      ? { createdAt: { $gte: rangeStart } }
      : {};

    const pipeline: PipelineStage[] = [
      {
        $project: {
          _id: 1,
          name: 1,
          specialization: 1,
          hospital: 1,
          createdAt: 1,
          kind: { $literal: 'doctor' },
        },
      },
      {
        $unionWith: {
          coll: Patient.collection.name,
          pipeline: [
            {
              $project: {
                _id: 1,
                name: 1,
                doctorId: 1,
                condition: 1,
                status: 1,
                createdAt: 1,
                kind: { $literal: 'patient' },
              },
            },
          ],
        },
      },
      {
        $facet: {
          kpis: [
            {
              $group: {
                _id: null,
                totalDoctors: {
                  $sum: { $cond: [{ $eq: ['$kind', 'doctor'] }, 1, 0] },
                },
                totalPatients: {
                  $sum: { $cond: [{ $eq: ['$kind', 'patient'] }, 1, 0] },
                },
                newAdmissions30d: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$kind', 'patient'] },
                          { $gte: ['$createdAt', thirtyDaysAgo] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                prevAdmissions30d: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$kind', 'patient'] },
                          { $gte: ['$createdAt', sixtyDaysAgo] },
                          { $lt: ['$createdAt', thirtyDaysAgo] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          timeline: [
            { $match: timelineMatch },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$createdAt',
                  },
                },
                doctors: {
                  $sum: { $cond: [{ $eq: ['$kind', 'doctor'] }, 1, 0] },
                },
                patients: {
                  $sum: { $cond: [{ $eq: ['$kind', 'patient'] }, 1, 0] },
                },
              },
            },
            { $sort: { _id: 1 } },
          ],
          doctorDocs: [
            { $match: { kind: 'doctor' } },
            {
              $project: {
                _id: 1,
                name: 1,
                specialization: 1,
                hospital: 1,
              },
            },
          ],
          patientCountsByDoctor: [
            { $match: { kind: 'patient' } },
            {
              $group: {
                _id: '$doctorId',
                patientCount: { $sum: 1 },
              },
            },
          ],
          conditionDistribution: [
            { $match: { kind: 'patient' } },
            {
              $group: {
                _id: '$condition',
                count: { $sum: 1 },
              },
            },
            { $sort: { count: -1, _id: 1 } },
            {
              $project: {
                _id: 0,
                condition: '$_id',
                count: 1,
              },
            },
          ],
          statusDistribution: [
            { $match: { kind: 'patient' } },
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
              },
            },
            {
              $project: {
                _id: 0,
                status: '$_id',
                count: 1,
              },
            },
          ],
          recentActivity: [
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: 6 },
            {
              $project: {
                _id: 0,
                id: { $toString: '$_id' },
                type: '$kind',
                name: 1,
                subtitle: {
                  $cond: [
                    { $eq: ['$kind', 'doctor'] },
                    '$specialization',
                    '$condition',
                  ],
                },
                status: {
                  $cond: [{ $eq: ['$kind', 'patient'] }, '$status', null],
                },
                doctorId: {
                  $cond: [
                    { $eq: ['$kind', 'patient'] },
                    { $toString: '$doctorId' },
                    { $toString: '$_id' },
                  ],
                },
                createdAt: 1,
              },
            },
          ],
        },
      },
    ];

    const [[agg], appointmentAgg, paymentAgg, usersAgg] = await Promise.all([
      Doctor.aggregate(pipeline),
      Appointment.aggregate([
        {
          $group: {
            _id: null,
            totalAppointments: { $sum: 1 },
            pendingRequests: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['Pending', 'Payment Pending', 'Paid']] },
                  1,
                  0,
                ],
              },
            },
            approvedAppointments: {
              $sum: { $cond: [{ $eq: ['$status', 'Approved'] }, 1, 0] },
            },
            completedAppointments: {
              $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
            },
          },
        },
      ]),
      Payment.aggregate([
        {
          $group: {
            _id: null,
            totalRevenue: {
              $sum: { $cond: [{ $eq: ['$status', 'Paid'] }, '$amount', 0] },
            },
            paidTransactions: {
              $sum: { $cond: [{ $eq: ['$status', 'Paid'] }, 1, 0] },
            },
            pendingTransactions: {
              $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] },
            },
          },
        },
      ]),
      User.aggregate([
        {
          $group: {
            _id: null,
            totalUsers: { $sum: 1 },
            registeredPatients: {
              $sum: { $cond: [{ $eq: ['$role', 'patient'] }, 1, 0] },
            },
            registeredDoctors: {
              $sum: { $cond: [{ $eq: ['$role', 'doctor'] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const kpiRaw = agg?.kpis?.[0] ?? {
      totalDoctors: 0,
      totalPatients: 0,
      newAdmissions30d: 0,
      prevAdmissions30d: 0,
    };

    const totalDoctors: number = kpiRaw.totalDoctors ?? 0;
    const totalPatients: number = kpiRaw.totalPatients ?? 0;
    const avgPatientsPerDoctor =
      totalDoctors > 0
        ? Number((totalPatients / totalDoctors).toFixed(1))
        : 0;

    const newAdmissions30d: number = kpiRaw.newAdmissions30d ?? 0;
    const prevAdmissions30d: number = kpiRaw.prevAdmissions30d ?? 0;
    const admissionsTrendPercent =
      prevAdmissions30d > 0
        ? Math.round(((newAdmissions30d - prevAdmissions30d) / prevAdmissions30d) * 100)
        : newAdmissions30d > 0
          ? 100
          : 0;

    const countMap = new Map<string, number>();
    for (const row of agg?.patientCountsByDoctor ?? []) {
      if (row._id) {
        countMap.set(String(row._id), row.patientCount);
      }
    }

    const patientsPerDoctor: DoctorWorkloadRow[] = (agg?.doctorDocs ?? [])
      .map(
        (doc: {
          _id: unknown;
          name: string;
          specialization: string;
          hospital: string;
        }) => ({
          doctorId: String(doc._id),
          name: doc.name,
          specialization: doc.specialization,
          hospital: doc.hospital,
          patientCount: countMap.get(String(doc._id)) ?? 0,
        })
      )
      .sort((a: DoctorWorkloadRow, b: DoctorWorkloadRow) => b.patientCount - a.patientCount);

    const timelineRows = (agg?.timeline ?? []) as TimelineAggregateRow[];
    const timeline = fillTimelineGaps(timelineRows, rangeDays);

    const conditionRows = (agg?.conditionDistribution ?? []) as ConditionRow[];
    const conditionDistribution = conditionRows.map((item) => ({
      condition: item.condition,
      count: item.count,
      percentage:
        totalPatients > 0
          ? Number(((item.count / totalPatients) * 100).toFixed(1))
          : 0,
    }));

    const statusDistribution = (agg?.statusDistribution ?? []) as StatusRow[];
    const recentActivity = agg?.recentActivity ?? [];
    const appointmentSummary = appointmentAgg[0] ?? {
      totalAppointments: 0,
      pendingRequests: 0,
      approvedAppointments: 0,
      completedAppointments: 0,
    };
    const paymentSummary = paymentAgg[0] ?? {
      totalRevenue: 0,
      paidTransactions: 0,
      pendingTransactions: 0,
    };
    const usersSummary = usersAgg[0] ?? {
      totalUsers: 0,
      registeredPatients: 0,
      registeredDoctors: 0,
    };

    return sendSuccess(res, {
      message: 'Dashboard analytics fetched successfully',
      data: {
        range,
        kpis: {
          totalDoctors,
          totalPatients,
          avgPatientsPerDoctor,
          newAdmissions30d,
          prevAdmissions30d,
          admissionsTrendPercent,
        },
        platformStats: {
          ...appointmentSummary,
          ...paymentSummary,
          ...usersSummary,
        },
        timeline,
        patientsPerDoctor,
        conditionDistribution,
        statusDistribution,
        recentActivity,
      },
    });
  }
);
