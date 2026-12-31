export type UserRole = 'admin' | 'manager' | 'staff';
export type MembershipPlan = 'Monthly' | 'Quarterly' | 'Half-yearly' | 'Yearly';
export type MembershipStatus = 'Active' | 'Expiring Soon' | 'Expired' | 'Frozen' | 'Cancelled' | 'Inactive';
export type PaymentStatus = 'Paid' | 'Pending' | 'Overdue';
export type RiskCategory = 'Low Risk' | 'Medium Risk' | 'High Risk';
export type FollowUpStatus =
  | 'Not Contacted'
  | 'Contacted'
  | 'Follow-up Required'
  | 'Renewal in Progress'
  | 'Renewed'
  | 'Not Interested';
export type ReminderChannel = 'Email' | 'SMS' | 'Phone Call' | 'WhatsApp';
export type ReminderStatus = 'Scheduled' | 'Sent' | 'Retrying' | 'Skipped (No Consent)' | 'Completed' | 'Failed';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  authProvider: 'local';
  createdAt: string;
  lastLoginAt?: string;
  notificationPrefs: {
    highRiskAlerts: boolean;
    expiryAlerts: boolean;
    dailySummary: boolean;
  };
}

export interface ChurnFeatures {
  daysSinceLastVisit: number;
  effectiveDaysSinceLastVisit: number;
  visitsLast14d: number;
  visitsLast30d: number;
  visitsPrev30d: number;
  visitsLast60d: number;
  attendanceFrequencyWeekly: number;
  attendanceDeclinePct: number;
  daysUntilExpiry: number;
  membershipDurationDays: number;
  tenureDays: number;
  priorRenewalsCount: number;
  freezeCount: number;
  isCurrentlyFrozen: boolean;
  avgDaysBetweenVisits: number;
  overduePayment: number;
}

export interface ContributingFactor {
  feature: string;
  label: string;
  impact: 'high' | 'medium' | 'low' | 'protective';
  valueDisplay: string;
  explanation: string;
}

export interface ChurnPrediction {
  memberId: string;
  memberCode: string;
  memberName: string;
  asOfDate: string;
  plan: MembershipPlan;
  membershipStatus: MembershipStatus;
  membershipExpiryDate: string;
  lastVisitDate: string | null;
  attendancePattern: 'Steady' | 'Growing' | 'Declining' | 'Inactive' | 'Frozen' | 'New';
  probability: number;
  riskCategory: RiskCategory;
  modelMode: 'logistic_regression' | 'rule_fallback';
  features: ChurnFeatures;
  contributingFactors: ContributingFactor[];
  suggestedAction: string;
  consentNote: string;
  updatedAt: string;
}

export interface Member {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  phone: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other' | 'Prefer not to say';
  address: string;
  joiningDate: string;
  plan: MembershipPlan;
  membershipStartDate: string;
  membershipExpiryDate: string;
  paymentStatus: PaymentStatus;
  membershipStatus: MembershipStatus;
  emergencyContact: string;
  notes: string;
  contactConsent: boolean;
  preferredChannel: ReminderChannel;
  createdAt: string;
  updatedAt: string;
  prediction?: ChurnPrediction | null;
}

export interface FreezePeriod {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
  createdAt: string;
}

export interface MembershipPeriod {
  id: string;
  memberId: string;
  memberName?: string;
  memberCode?: string;
  memberStatus?: MembershipStatus;
  daysUntilExpiry?: number;
  plan: MembershipPlan;
  price: number;
  startDate: string;
  endDate: string;
  paymentStatus: PaymentStatus;
  status: 'Active' | 'Completed' | 'Expired' | 'Frozen' | 'Cancelled';
  renewalOutcome: 'Pending' | 'Renewed' | 'Churned' | 'Cancelled';
  renewedDate?: string;
  cancelledDate?: string;
  cancellationReason?: string;
  freezes: FreezePeriod[];
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  memberId: string;
  memberName?: string;
  memberCode?: string;
  date: string;
  checkInTime: string;
  checkOutTime?: string;
  durationMinutes?: number;
  source: 'Desk' | 'Import' | 'Keycard';
}

export interface ClassificationMetrics {
  precision: number;
  recall: number;
  f1: number;
  prAuc: number;
  rocAuc: number;
  accuracy: number;
  threshold: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
}

export interface MLModelEvaluation {
  modelMode: 'logistic_regression' | 'rule_fallback';
  modelName: string;
  gracePeriodDays: number;
  cutoffDate: string;
  totalLabelledPeriods: number;
  trainSize: number;
  testSize: number;
  positiveRateTrain: number;
  positiveRateTest: number;
  classWeights: { negative: number; positive: number };
  minimumLabelsRequired: number;
  fallbackReason?: string;
  featureWeights: Array<{ feature: string; label: string; weight: number }>;
  mlMetrics: ClassificationMetrics | null;
  baselineMetrics: ClassificationMetrics | null;
  evaluatedAt: string;
}

export interface AlertRecord {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  alertType: string;
  description: string;
  riskLevel: RiskCategory;
  eventKey: string;
  createdAt: string;
  read: boolean;
  resolved: boolean;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface FollowUpRecord {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  assignedTo: string;
  channel: ReminderChannel;
  contactDate: string;
  notes: string;
  status: FollowUpStatus;
  outcome?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderRecord {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  eventKey: string;
  triggerType: string;
  channel: ReminderChannel;
  scheduledFor: string;
  messagePreview: string;
  status: ReminderStatus;
  retryCount: number;
  maxRetries: number;
  consentVerified: boolean;
  outcomeNote?: string;
  updatedAt: string;
}

export interface GymSettings {
  gymName: string;
  branchLocation: string;
  contactEmail: string;
  contactPhone: string;
  openingHours: string;
  gracePeriodDays: number;
  expiryWarningDays: number;
  inactivityThresholdDays: number;
  minimumLabelsForML: number;
  planPrices: Record<MembershipPlan, number>;
  reminderAutoSchedule: boolean;
  lastPredictionRunAt: string | null;
}

export interface DashboardPayload {
  summary: {
    totalMembers: number;
    activeMembers: number;
    inactiveMembers: number;
    expiredMembers: number;
    frozenMembers: number;
    expiringSoonMembers: number;
    todayAttendance: number;
    highChurnRisk: number;
    renewalRate: number | null;
    labelledOutcomesCount: number;
    modelMode: 'logistic_regression' | 'rule_fallback';
    lastPredictionRunAt: string | null;
  };
  charts: {
    monthlyRegistrations: Array<{ month: string; registrations: number }>;
    monthlyAttendance: Array<{ month: string; checkIns: number }>;
    dailyAttendance: Array<{ date: string; checkIns: number }>;
    planDistribution: Array<{ name: string; value: number }>;
    statusDistribution: Array<{ name: string; value: number }>;
    riskDistribution: Array<{ name: string; value: number }>;
    renewalTrends: Array<{ month: string; renewed: number; churned: number }>;
  };
  lists: {
    recentRegistrations: Member[];
    recentAttendance: AttendanceRecord[];
    upcomingExpiry: Member[];
    highRiskMembers: ChurnPrediction[];
    recentAlerts: AlertRecord[];
    recentFollowUps: FollowUpRecord[];
  };
}
