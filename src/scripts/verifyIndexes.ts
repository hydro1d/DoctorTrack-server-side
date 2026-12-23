import { connectDB, disconnectDB } from '../config/db';
import { Doctor } from '../models/Doctor';
import { Patient } from '../models/Patient';

interface ExplainStage {
  stage?: string;
  indexName?: string;
  inputStage?: ExplainStage;
  inputStages?: ExplainStage[];
}

interface ExplainExecutionStats {
  executionTimeMillis?: number;
  totalKeysExamined?: number;
  totalDocsExamined?: number;
  nReturned?: number;
}

interface ExplainResult {
  queryPlanner?: {
    winningPlan?: ExplainStage;
  };
  executionStats?: ExplainExecutionStats;
}

function extractPlanDetails(stage?: ExplainStage): {
  planStage: string;
  indexName: string;
} {
  if (!stage) return { planStage: 'UNKNOWN', indexName: '—' };

  if (stage.stage === 'IXSCAN' || stage.stage === 'TEXT_OR' || stage.stage === 'TEXT_MATCH') {
    return {
      planStage: stage.stage,
      indexName: stage.indexName || 'text_index',
    };
  }

  if (stage.inputStage) {
    const child = extractPlanDetails(stage.inputStage);
    if (child.planStage !== 'UNKNOWN') return child;
  }

  if (stage.inputStages?.length) {
    for (const sub of stage.inputStages) {
      const child = extractPlanDetails(sub);
      if (child.planStage !== 'UNKNOWN') return child;
    }
  }

  return {
    planStage: stage.stage ?? 'COLLSCAN',
    indexName: stage.indexName ?? '—',
  };
}

async function inspectQuery(
  label: string,
  promise: Promise<unknown>
): Promise<Record<string, string | number>> {
  const raw = (await promise) as ExplainResult;
  const { planStage, indexName } = extractPlanDetails(raw.queryPlanner?.winningPlan);
  const stats = raw.executionStats ?? {};

  return {
    Query: label,
    WinningStage: planStage,
    IndexUsed: indexName,
    KeysExamined: stats.totalKeysExamined ?? 0,
    DocsExamined: stats.totalDocsExamined ?? 0,
    Returned: stats.nReturned ?? 0,
    ExecTimeMs: stats.executionTimeMillis ?? 0,
  };
}

async function run() {
  await connectDB();
  await Promise.all([Doctor.syncIndexes(), Patient.syncIndexes()]);

  const sampleDoctor = await Doctor.findOne().select('_id specialization').lean();
  const doctorId = sampleDoctor?._id;
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);

  const checks: Array<Promise<Record<string, string | number>>> = [
    inspectQuery(
      'Doctors by specialization + createdAt desc',
      Doctor.find({ specialization: sampleDoctor?.specialization ?? 'Cardiology' })
        .sort({ createdAt: -1 })
        .limit(10)
        .explain('executionStats')
    ),
    inspectQuery(
      'Doctors text search ("Cardiology")',
      Doctor.find({ $text: { $search: 'Cardiology' } })
        .limit(5)
        .explain('executionStats')
    ),
    inspectQuery(
      'Patients by condition + createdAt desc',
      Patient.find({ condition: 'Hypertension' })
        .sort({ createdAt: -1 })
        .limit(10)
        .explain('executionStats')
    ),
    inspectQuery(
      'Patients admitted in last 30 days',
      Patient.find({ createdAt: { $gte: thirtyDaysAgo } })
        .sort({ createdAt: -1 })
        .limit(20)
        .explain('executionStats')
    ),
  ];

  if (doctorId) {
    checks.push(
      inspectQuery(
        'Patients by doctorId + createdAt desc',
        Patient.find({ doctorId })
          .sort({ createdAt: -1 })
          .explain('executionStats')
      )
    );
  }

  const rows = await Promise.all(checks);
  console.log('\nDoctTrackAppoint MongoDB Index Verification (.explain executionStats):\n');
  console.table(rows);
}

run()
  .catch((err) => {
    console.error('Index verification failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB();
  });
