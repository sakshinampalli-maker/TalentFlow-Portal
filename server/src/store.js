import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATA_DIR = path.resolve(__dirname, '../../data');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

export function stageToApplicationStatus(stage) {
  if (stage === 'Offer' || stage === 'Hired') return 'Selected';
  if (stage === 'Interview' || stage === 'Assessment') return 'Shortlisted';
  if (stage === 'Rejected' || stage === 'Withdrawn') return 'Rejected';
  return 'Pending';
}

function buildSeedApplicationFromCandidate(candidate, id) {
  const createdAt = candidate.createdAt || new Date().toISOString();
  const updatedAt = candidate.updatedAt || createdAt;
  const status = stageToApplicationStatus(candidate.stage);
  const safeFileName = (candidate.resumeFileName || 'resume.pdf').replace(/\s+/g, '_');

  return {
    id,
    candidateId: candidate.id,
    jobId: candidate.jobId,
    fullName: candidate.fullName,
    email: String(candidate.email || '').trim().toLowerCase(),
    phone: candidate.phone,
    resumeUrl:
      candidate.resumeUrl ||
      `https://talentflow.local/resumes/${encodeURIComponent(safeFileName)}`,
    coverLetter:
      candidate.coverLetter ||
      candidate.screeningAnswer ||
      candidate.resumeSummary ||
      'Application submitted via TalentFlow Recruitment Portal.',
    status,
    sourceDataset: candidate.sourceDataset || 'practice-data',
    createdAt,
    updatedAt,
    statusHistory: [
      {
        status: 'Pending',
        changedAt: createdAt,
        actor: `${candidate.fullName} (Candidate)`,
        note: `Application submitted for ${candidate.jobId}.`,
      },
      ...(status !== 'Pending'
        ? [
            {
              status,
              changedAt: updatedAt,
              actor: 'Priya Menon (Recruiter)',
              note: `Synchronized initial status from pipeline stage "${candidate.stage}".`,
            },
          ]
        : []),
    ],
  };
}

export function createStore({
  dataDir = DEFAULT_DATA_DIR,
  runtimeFile = null,
  applicationsFile = null,
} = {}) {
  const jobsPath = path.join(dataDir, 'jobs.json');
  const mockInputPath = path.join(dataDir, 'mock-input.json');
  const practiceDataPath = path.join(dataDir, 'practice-data.json');
  const runtimePath = runtimeFile || path.join(dataDir, 'runtime-candidates.json');
  const applicationsPath =
    applicationsFile ||
    (runtimeFile
      ? path.join(path.dirname(runtimeFile), 'runtime-applications.json')
      : path.join(dataDir, 'runtime-applications.json'));

  function loadJobs() {
    return readJson(jobsPath);
  }

  function loadMockInput() {
    return readJson(mockInputPath);
  }

  function loadPracticeData() {
    return readJson(practiceDataPath);
  }

  function generateSequentialId(existing, prefix) {
    let maxSeq = 1000;
    const regex = new RegExp(`^${prefix}-\\d{4}-(\\d+)$`);
    for (const item of existing) {
      const match = regex.exec(item.id || '');
      if (match) {
        const num = Number(match[1]);
        if (num > maxSeq) maxSeq = num;
      }
    }
    const year = new Date().getFullYear();
    return `${prefix}-${year}-${maxSeq + 1}`;
  }

  function seedApplicationsFromCandidates(candidatesList) {
    const seeded = [];
    for (const candidate of candidatesList) {
      const appId = candidate.applicationId || generateSequentialId(seeded, 'APP');
      seeded.push(buildSeedApplicationFromCandidate(candidate, appId));
    }
    return seeded;
  }

  function ensureRuntimeInitialized() {
    if (!fs.existsSync(runtimePath)) {
      const seed = loadPracticeData();
      writeJson(runtimePath, seed);
    }
  }

  function ensureApplicationsInitialized() {
    if (!fs.existsSync(applicationsPath)) {
      const candidatesList = getCandidates();
      const seededApps = seedApplicationsFromCandidates(candidatesList);
      writeJson(applicationsPath, seededApps);
    }
  }

  function getCandidates() {
    ensureRuntimeInitialized();
    return readJson(runtimePath);
  }

  function saveCandidates(candidates) {
    writeJson(runtimePath, candidates);
    return candidates;
  }

  function getApplications() {
    ensureApplicationsInitialized();
    return readJson(applicationsPath);
  }

  function saveApplications(applications) {
    writeJson(applicationsPath, applications);
    return applications;
  }

  function resetToPracticeData() {
    const seed = loadPracticeData();
    writeJson(runtimePath, seed);
    const seededApps = seedApplicationsFromCandidates(seed);
    writeJson(applicationsPath, seededApps);
    return seed;
  }

  function clearCandidates() {
    writeJson(runtimePath, []);
    writeJson(applicationsPath, []);
    return [];
  }

  function generateCandidateId(existing) {
    return generateSequentialId(existing, 'CAND');
  }

  function generateApplicationId(existing) {
    return generateSequentialId(existing, 'APP');
  }

  return {
    dataDir,
    runtimePath,
    applicationsPath,
    loadJobs,
    loadMockInput,
    loadPracticeData,
    getCandidates,
    saveCandidates,
    getApplications,
    saveApplications,
    resetToPracticeData,
    clearCandidates,
    generateCandidateId,
    generateApplicationId,
  };
}
