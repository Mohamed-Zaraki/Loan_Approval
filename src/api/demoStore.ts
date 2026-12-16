import type {
  DecisionInput,
  LoanApplication,
  LoanApplicationInput,
} from '../types';

const STORAGE_KEY = 'loanflow.demo.applications.v1';

function nowIso(): string {
  return new Date().toISOString();
}

function seedApplications(): LoanApplication[] {
  const base = Date.now();
  const createdAt = (hoursAgo: number) => new Date(base - hoursAgo * 60 * 60 * 1000).toISOString();

  return [
    {
      applicationId: 'APP-DEMO-1004',
      applicant: {
        applicantId: 'CUST-DEMO-1004',
        fullName: 'Karim Haddad',
        idCardNumber: '109920104567890123',
        dateOfBirth: '1994-03-18',
        age: 32,
        job: 'Electrician',
        hasCDI: true,
        isMarried: false,
        numberOfChildren: 0,
      },
      monthlyIncome: 2750,
      totalDebt: 310,
      savings: 4200,
      incomeVerified: true,
      incomeDocument: null,
      loanAmount: 18000,
      loanDuration: 36,
      loanPurpose: 'Vehicle purchase',
      missedPayments: 0,
      status: 'pending',
      createdAt: createdAt(3),
      decision: null,
    },
    {
      applicationId: 'APP-DEMO-1003',
      applicant: {
        applicantId: 'CUST-DEMO-1003',
        fullName: 'Amina Kaddour',
        idCardNumber: '109920107890123456',
        dateOfBirth: '1991-11-02',
        age: 35,
        job: 'Shop owner',
        hasCDI: false,
        isMarried: true,
        numberOfChildren: 2,
      },
      monthlyIncome: 1650,
      totalDebt: 620,
      savings: 900,
      incomeVerified: true,
      incomeDocument: null,
      loanAmount: 32000,
      loanDuration: 60,
      loanPurpose: 'Business expansion',
      missedPayments: 3,
      status: 'denied',
      createdAt: createdAt(26),
      decision: {
        decisionId: 'DEC-DEMO-1003',
        status: 'denied',
        reason:
          'Total debt burden exceeds the policy ceiling and three missed payments were reported in the last 12 months.',
        decisionDate: createdAt(8),
        managerName: 'Demo Administrator',
      },
    },
    {
      applicationId: 'APP-DEMO-1002',
      applicant: {
        applicantId: 'CUST-DEMO-1002',
        fullName: 'Yassine Ben Ali',
        idCardNumber: '109920102345678901',
        dateOfBirth: '1988-07-21',
        age: 38,
        job: 'Civil servant',
        hasCDI: true,
        isMarried: true,
        numberOfChildren: 1,
      },
      monthlyIncome: 3900,
      totalDebt: 380,
      savings: 11000,
      incomeVerified: true,
      incomeDocument: null,
      loanAmount: 12000,
      loanDuration: 24,
      loanPurpose: 'Home renovation',
      missedPayments: 0,
      status: 'approved',
      createdAt: createdAt(48),
      decision: {
        decisionId: 'DEC-DEMO-1002',
        status: 'approved',
        reason:
          'Affordable installment, permanent contract and clean repayment history satisfy the active lending policy.',
        decisionDate: createdAt(20),
        managerName: 'Demo Administrator',
      },
    },
    {
      applicationId: 'APP-DEMO-1001',
      applicant: {
        applicantId: 'CUST-DEMO-1001',
        fullName: 'Sarah Mitchell',
        idCardNumber: '109920101234567890',
        dateOfBirth: '1990-05-14',
        age: 36,
        job: 'Nurse',
        hasCDI: true,
        isMarried: true,
        numberOfChildren: 1,
      },
      monthlyIncome: 3400,
      totalDebt: 420,
      savings: 6500,
      incomeVerified: true,
      incomeDocument: null,
      loanAmount: 25000,
      loanDuration: 36,
      loanPurpose: 'Home renovation',
      missedPayments: 0,
      status: 'pending',
      createdAt: createdAt(72),
      decision: null,
    },
  ];
}

function readStored(): LoanApplication[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoanApplication[];
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStored(applications: LoanApplication[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(applications));
  } catch {
    // Storage may be unavailable in private mode; the in-memory response still works.
  }
}

function ensureSeeded(): LoanApplication[] {
  const stored = readStored();
  if (stored && stored.length > 0) return stored;
  const seeded = seedApplications();
  writeStored(seeded);
  return seeded;
}

export const demoStore = {
  seedIds(): string[] {
    return ensureSeeded().map((application) => application.applicationId);
  },

  listApplications(): LoanApplication[] {
    return ensureSeeded().map((application) => ({
      ...application,
      applicant: { ...application.applicant },
      incomeDocument: application.incomeDocument ? { ...application.incomeDocument } : null,
      decision: application.decision ? { ...application.decision } : null,
    }));
  },

  getApplication(applicationId: string): LoanApplication | null {
    const found = ensureSeeded().find((item) => item.applicationId === applicationId);
    if (!found) return null;
    return {
      ...found,
      applicant: { ...found.applicant },
      incomeDocument: found.incomeDocument ? { ...found.incomeDocument } : null,
      decision: found.decision ? { ...found.decision } : null,
    };
  },

  createApplication(input: LoanApplicationInput): LoanApplication {
    const current = ensureSeeded();
    const nextNumber = 1005 + current.length;
    const applicationId = `APP-DEMO-${nextNumber}`;
    const created: LoanApplication = {
      ...input,
      applicationId,
      applicant: { ...input.applicant, applicantId: `CUST-DEMO-${nextNumber}` },
      incomeDocument: input.incomeDocument ? { ...input.incomeDocument } : null,
      status: 'pending',
      createdAt: nowIso(),
      decision: null,
    };
    writeStored([created, ...current]);
    return created;
  },

  decideApplication(applicationId: string, input: DecisionInput): LoanApplication {
    const current = ensureSeeded();
    const target = current.find((item) => item.applicationId === applicationId);
    if (!target) {
      throw new Error('Application not found in demo data.');
    }
    const updated: LoanApplication = {
      ...target,
      status: input.status,
      decision: {
        decisionId: `DEC-DEMO-${Date.now().toString(36)}`,
        status: input.status,
        reason: input.reason.trim(),
        decisionDate: nowIso(),
        managerName: 'Demo Administrator',
      },
    };
    writeStored(current.map((item) => (item.applicationId === applicationId ? updated : item)));
    return updated;
  },

  reset(): void {
    writeStored(seedApplications());
  },
};
