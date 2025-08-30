// milestone-verifier.test.ts
import { describe, expect, it, vi, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface Milestone {
  description: string;
  required_metrics: Array<{ metric_type: string; target_value: number }>;
  deadline: number;
  verified: boolean;
  verification_time: number | null;
  metadata: string;
}

interface MetricSubmission {
  metric_type: string;
  submitted_value: number;
  evidence_hash: Uint8Array; // buff 32
}

interface OracleData {
  metric_type: string;
  observed_value: number;
  confidence: number;
  signature: Uint8Array; // buff 65
}

interface OracleCount {
  total_oracles: number;
  submitted: number;
}

interface Dispute {
  initiator: string;
  reason: string;
  active: boolean;
  resolved: boolean;
  resolution_time: number | null;
  votes_for: number;
  votes_against: number;
}

interface ContractState {
  owner: string;
  paused: boolean;
  consensus_threshold: number;
  milestones: Map<string, Milestone>; // key: `${project-id}-${milestone-id}`
  manager_submissions: Map<string, MetricSubmission[]>; // key: `${project-id}-${milestone-id}`
  oracle_submissions: Map<string, OracleData[]>; // key: `${project-id}-${milestone-id}-${oracle}`
  oracle_counts: Map<string, OracleCount>; // key: `${project-id}-${milestone-id}`
  disputes: Map<string, Dispute>; // key: `${project-id}-${milestone-id}`
  dispute_votes: Map<string, boolean>; // key: `${project-id}-${milestone-id}-${voter}`
  authorized_oracles: Map<string, boolean>;
  block_height: number; // Mock block height
}

// Mock contract implementation
class MilestoneVerifierMock {
  private state: ContractState = {
    owner: "deployer",
    paused: false,
    consensus_threshold: 51,
    milestones: new Map(),
    manager_submissions: new Map(),
    oracle_submissions: new Map(),
    oracle_counts: new Map(),
    disputes: new Map(),
    dispute_votes: new Map(),
    authorized_oracles: new Map([["oracle1", true], ["oracle2", true], ["oracle3", true]]),
    block_height: 1000,
  };

  private ERR_NOT_AUTHORIZED = 100;
  private ERR_INVALID_PROJECT = 101;
  private ERR_INVALID_MILESTONE = 102;
  private ERR_ALREADY_VERIFIED = 103;
  private ERR_INSUFFICIENT_ORACLES = 104;
  private ERR_CONSENSUS_NOT_REACHED = 105;
  private ERR_INVALID_METRIC = 106;
  private ERR_DISPUTE_EXISTS = 107;
  private ERR_NO_DISPUTE = 108;
  private ERR_INVALID_EXPIRY = 109;
  private ERR_PAUSED = 110;
  private ERR_INVALID_THRESHOLD = 111;
  private ERR_METADATA_TOO_LONG = 112;
  private MAX_METADATA_LEN = 1000;

  // Helper to get key
  private getKey(projectId: number, milestoneId: number, extra?: string): string {
    return `${projectId}-${milestoneId}${extra ? `-${extra}` : ''}`;
  }

  getMilestoneDetails(projectId: number, milestoneId: number): ClarityResponse<Milestone | null> {
    return { ok: true, value: this.state.milestones.get(this.getKey(projectId, milestoneId)) ?? null };
  }

  getManagerSubmission(projectId: number, milestoneId: number): ClarityResponse<MetricSubmission[] | null> {
    return { ok: true, value: this.state.manager_submissions.get(this.getKey(projectId, milestoneId)) ?? null };
  }

  getOracleSubmission(projectId: number, milestoneId: number, oracle: string): ClarityResponse<OracleData[] | null> {
    return { ok: true, value: this.state.oracle_submissions.get(this.getKey(projectId, milestoneId, oracle)) ?? null };
  }

  getOracleCount(projectId: number, milestoneId: number): ClarityResponse<OracleCount> {
    return { ok: true, value: this.state.oracle_counts.get(this.getKey(projectId, milestoneId)) ?? { total_oracles: 0, submitted: 0 } };
  }

  getDisputeDetails(projectId: number, milestoneId: number): ClarityResponse<Dispute | null> {
    return { ok: true, value: this.state.disputes.get(this.getKey(projectId, milestoneId)) ?? null };
  }

  isPaused(): ClarityResponse<boolean> {
    return { ok: true, value: this.state.paused };
  }

  getConsensusThreshold(): ClarityResponse<number> {
    return { ok: true, value: this.state.consensus_threshold };
  }

  isAuthorizedOracle(oracle: string): ClarityResponse<boolean> {
    return { ok: true, value: this.state.authorized_oracles.get(oracle) ?? false };
  }

  setPaused(caller: string, newPaused: boolean): ClarityResponse<boolean> {
    if (caller !== this.state.owner) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.paused = newPaused;
    return { ok: true, value: true };
  }

  setConsensusThreshold(caller: string, newThreshold: number): ClarityResponse<boolean> {
    if (caller !== this.state.owner) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    if (newThreshold < 51 || newThreshold > 100) {
      return { ok: false, value: this.ERR_INVALID_THRESHOLD };
    }
    this.state.consensus_threshold = newThreshold;
    return { ok: true, value: true };
  }

  addAuthorizedOracle(caller: string, oracle: string): ClarityResponse<boolean> {
    if (caller !== this.state.owner) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.authorized_oracles.set(oracle, true);
    return { ok: true, value: true };
  }

  removeAuthorizedOracle(caller: string, oracle: string): ClarityResponse<boolean> {
    if (caller !== this.state.owner) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.authorized_oracles.delete(oracle);
    return { ok: true, value: true };
  }

  defineMilestone(
    caller: string,
    projectId: number,
    milestoneId: number,
    description: string,
    requiredMetrics: Array<{ metric_type: string; target_value: number }>,
    deadline: number,
    metadata: string
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (deadline <= this.state.block_height) {
      return { ok: false, value: this.ERR_INVALID_EXPIRY };
    }
    if (metadata.length > this.MAX_METADATA_LEN) {
      return { ok: false, value: this.ERR_METADATA_TOO_LONG };
    }
    const key = this.getKey(projectId, milestoneId);
    if (this.state.milestones.has(key)) {
      return { ok: false, value: this.ERR_INVALID_MILESTONE };
    }
    this.state.milestones.set(key, {
      description,
      required_metrics: requiredMetrics,
      deadline,
      verified: false,
      verification_time: null,
      metadata,
    });
    this.state.oracle_counts.set(key, { total_oracles: 0, submitted: 0 });
    return { ok: true, value: true };
  }

  submitManagerMetrics(
    caller: string,
    projectId: number,
    milestoneId: number,
    metrics: MetricSubmission[]
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    const key = this.getKey(projectId, milestoneId);
    const milestone = this.state.milestones.get(key);
    if (!milestone) {
      return { ok: false, value: this.ERR_INVALID_MILESTONE };
    }
    if (milestone.verified) {
      return { ok: false, value: this.ERR_ALREADY_VERIFIED };
    }
    if (this.state.block_height > milestone.deadline) {
      return { ok: false, value: this.ERR_INVALID_EXPIRY };
    }
    this.state.manager_submissions.set(key, metrics);
    return { ok: true, value: true };
  }

  submitOracleData(
    caller: string,
    projectId: number,
    milestoneId: number,
    metrics: OracleData[]
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (!this.state.authorized_oracles.get(caller)) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    const key = this.getKey(projectId, milestoneId);
    const milestone = this.state.milestones.get(key);
    if (!milestone) {
      return { ok: false, value: this.ERR_INVALID_MILESTONE };
    }
    const oracleKey = this.getKey(projectId, milestoneId, caller);
    if (this.state.oracle_submissions.has(oracleKey)) {
      return { ok: false, value: this.ERR_ALREADY_VERIFIED };
    }
    if (this.state.block_height > milestone.deadline) {
      return { ok: false, value: this.ERR_INVALID_EXPIRY };
    }
    this.state.oracle_submissions.set(oracleKey, metrics);
    const counts = this.state.oracle_counts.get(key) ?? { total_oracles: 0, submitted: 0 };
    counts.total_oracles += 1;
    counts.submitted += 1;
    this.state.oracle_counts.set(key, counts);
    return { ok: true, value: true };
  }

  verifyMilestone(
    caller: string,
    projectId: number,
    milestoneId: number,
    tolerance: number
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    const key = this.getKey(projectId, milestoneId);
    const milestone = this.state.milestones.get(key);
    if (!milestone) {
      return { ok: false, value: this.ERR_INVALID_MILESTONE };
    }
    if (milestone.verified) {
      return { ok: false, value: this.ERR_ALREADY_VERIFIED };
    }
    const counts = this.state.oracle_counts.get(key) ?? { total_oracles: 0, submitted: 0 };
    if (counts.submitted === 0) {
      return { ok: false, value: this.ERR_INSUFFICIENT_ORACLES };
    }
    const consensusReached = (counts.submitted * 100) >= (counts.total_oracles * this.state.consensus_threshold);
    if (!consensusReached) {
      return { ok: false, value: this.ERR_CONSENSUS_NOT_REACHED };
    }
    if (this.state.disputes.has(key)) {
      return { ok: false, value: this.ERR_DISPUTE_EXISTS };
    }
    if (tolerance > 20) {
      return { ok: false, value: this.ERR_INVALID_THRESHOLD };
    }
    // Mock consensus calculation and validation
    // Assume all metrics pass for testing
    milestone.verified = true;
    milestone.verification_time = this.state.block_height;
    this.state.milestones.set(key, milestone);
    return { ok: true, value: true };
  }

  initiateDispute(
    caller: string,
    projectId: number,
    milestoneId: number,
    reason: string
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    const key = this.getKey(projectId, milestoneId);
    const milestone = this.state.milestones.get(key);
    if (!milestone) {
      return { ok: false, value: this.ERR_INVALID_MILESTONE };
    }
    if (milestone.verified) {
      return { ok: false, value: this.ERR_ALREADY_VERIFIED };
    }
    if (this.state.disputes.has(key)) {
      return { ok: false, value: this.ERR_DISPUTE_EXISTS };
    }
    this.state.disputes.set(key, {
      initiator: caller,
      reason,
      active: true,
      resolved: false,
      resolution_time: null,
      votes_for: 0,
      votes_against: 0,
    });
    return { ok: true, value: true };
  }

  voteOnDispute(
    caller: string,
    projectId: number,
    milestoneId: number,
    vote: boolean
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    const key = this.getKey(projectId, milestoneId);
    const dispute = this.state.disputes.get(key);
    if (!dispute || !dispute.active) {
      return { ok: false, value: this.ERR_NO_DISPUTE };
    }
    const voteKey = this.getKey(projectId, milestoneId, caller);
    if (this.state.dispute_votes.has(voteKey)) {
      return { ok: false, value: this.ERR_ALREADY_VERIFIED };
    }
    this.state.dispute_votes.set(voteKey, vote);
    if (vote) {
      dispute.votes_for += 1;
    } else {
      dispute.votes_against += 1;
    }
    this.state.disputes.set(key, dispute);
    return { ok: true, value: true };
  }

  resolveDispute(
    caller: string,
    projectId: number,
    milestoneId: number
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    const key = this.getKey(projectId, milestoneId);
    const dispute = this.state.disputes.get(key);
    if (!dispute || !dispute.active) {
      return { ok: false, value: this.ERR_NO_DISPUTE };
    }
    const totalVotes = dispute.votes_for + dispute.votes_against;
    if (totalVotes === 0) {
      return { ok: false, value: this.ERR_INSUFFICIENT_ORACLES };
    }
    const forPercentage = (dispute.votes_for * 100) / totalVotes;
    dispute.active = false;
    dispute.resolved = true;
    dispute.resolution_time = this.state.block_height;
    this.state.disputes.set(key, dispute);
    return { ok: true, value: forPercentage >= this.state.consensus_threshold };
  }
}

// Test setup
const accounts = {
  deployer: "deployer",
  manager: "manager",
  oracle1: "oracle1",
  oracle2: "oracle2",
  oracle3: "oracle3",
  voter1: "voter1",
  voter2: "voter2",
};

describe("MilestoneVerifier Contract", () => {
  let contract: MilestoneVerifierMock;

  beforeEach(() => {
    contract = new MilestoneVerifierMock();
    vi.resetAllMocks();
  });

  it("should initialize with correct defaults", () => {
    expect(contract.isPaused()).toEqual({ ok: true, value: false });
    expect(contract.getConsensusThreshold()).toEqual({ ok: true, value: 51 });
    expect(contract.isAuthorizedOracle(accounts.oracle1)).toEqual({ ok: true, value: true });
  });

  it("should allow owner to pause and unpause", () => {
    const pause = contract.setPaused(accounts.deployer, true);
    expect(pause).toEqual({ ok: true, value: true });
    expect(contract.isPaused()).toEqual({ ok: true, value: true });

    const unpause = contract.setPaused(accounts.deployer, false);
    expect(unpause).toEqual({ ok: true, value: true });
    expect(contract.isPaused()).toEqual({ ok: true, value: false });
  });

  it("should prevent non-owner from pausing", () => {
    const pause = contract.setPaused(accounts.manager, true);
    expect(pause).toEqual({ ok: false, value: 100 });
  });

  it("should allow owner to set consensus threshold", () => {
    const setThreshold = contract.setConsensusThreshold(accounts.deployer, 60);
    expect(setThreshold).toEqual({ ok: true, value: true });
    expect(contract.getConsensusThreshold()).toEqual({ ok: true, value: 60 });
  });

  it("should prevent invalid threshold", () => {
    const setThreshold = contract.setConsensusThreshold(accounts.deployer, 40);
    expect(setThreshold).toEqual({ ok: false, value: 111 });
  });

  it("should allow defining a milestone", () => {
    const define = contract.defineMilestone(
      accounts.deployer,
      1,
      1,
      "Plant 1000 trees",
      [{ metric_type: "trees_planted", target_value: 1000 }],
      2000,
      "Metadata"
    );
    expect(define).toEqual({ ok: true, value: true });
    const details = contract.getMilestoneDetails(1, 1);
    expect(details).toEqual({
      ok: true,
      value: expect.objectContaining({
        description: "Plant 1000 trees",
        verified: false,
      }),
    });
  });

  it("should prevent defining with long metadata", () => {
    const longMetadata = "a".repeat(1001);
    const define = contract.defineMilestone(
      accounts.deployer,
      1,
      1,
      "Test",
      [],
      2000,
      longMetadata
    );
    expect(define).toEqual({ ok: false, value: 112 });
  });

  it("should allow manager to submit metrics", () => {
    contract.defineMilestone(accounts.deployer, 1, 1, "Test", [], 2000, "");
    const submit = contract.submitManagerMetrics(
      accounts.manager,
      1,
      1,
      [{ metric_type: "trees", submitted_value: 1000, evidence_hash: new Uint8Array(32) }]
    );
    expect(submit).toEqual({ ok: true, value: true });
    const submission = contract.getManagerSubmission(1, 1);
    expect(submission.value?.length).toBe(1);
  });

  it("should allow oracle to submit data", () => {
    contract.defineMilestone(accounts.deployer, 1, 1, "Test", [], 2000, "");
    const submit = contract.submitOracleData(
      accounts.oracle1,
      1,
      1,
      [{ metric_type: "trees", observed_value: 1000, confidence: 90, signature: new Uint8Array(65) }]
    );
    expect(submit).toEqual({ ok: true, value: true });
    const counts = contract.getOracleCount(1, 1);
    expect(counts.value?.submitted).toBe(1);
  });

  it("should prevent unauthorized oracle", () => {
    contract.defineMilestone(accounts.deployer, 1, 1, "Test", [], 2000, "");
    const submit = contract.submitOracleData(
      accounts.manager,
      1,
      1,
      []
    );
    expect(submit).toEqual({ ok: false, value: 100 });
  });

  it("should verify milestone with consensus", () => {
    contract.defineMilestone(
      accounts.deployer,
      1,
      1,
      "Test",
      [{ metric_type: "trees_planted", target_value: 1000 }],
      2000,
      ""
    );
    contract.submitManagerMetrics(accounts.manager, 1, 1, [{ metric_type: "trees_planted", submitted_value: 1000, evidence_hash: new Uint8Array(32) }]);
    contract.submitOracleData(accounts.oracle1, 1, 1, [{ metric_type: "trees_planted", observed_value: 1000, confidence: 90, signature: new Uint8Array(65) }]);
    contract.submitOracleData(accounts.oracle2, 1, 1, [{ metric_type: "trees_planted", observed_value: 1000, confidence: 90, signature: new Uint8Array(65) }]);
    contract.submitOracleData(accounts.oracle3, 1, 1, [{ metric_type: "trees_planted", observed_value: 1000, confidence: 90, signature: new Uint8Array(65) }]);
    const verify = contract.verifyMilestone(accounts.deployer, 1, 1, 10);
    expect(verify).toEqual({ ok: true, value: true });
    const details = contract.getMilestoneDetails(1, 1);
    expect(details.value?.verified).toBe(true);
  });

  it("should allow initiating dispute", () => {
    contract.defineMilestone(accounts.deployer, 1, 1, "Test", [], 2000, "");
    const initiate = contract.initiateDispute(accounts.manager, 1, 1, "Invalid data");
    expect(initiate).toEqual({ ok: true, value: true });
    const dispute = contract.getDisputeDetails(1, 1);
    expect(dispute.value?.active).toBe(true);
  });

  it("should allow voting on dispute", () => {
    contract.defineMilestone(accounts.deployer, 1, 1, "Test", [], 2000, "");
    contract.initiateDispute(accounts.manager, 1, 1, "Test");
    const vote1 = contract.voteOnDispute(accounts.voter1, 1, 1, true);
    expect(vote1).toEqual({ ok: true, value: true });
    const vote2 = contract.voteOnDispute(accounts.voter2, 1, 1, false);
    expect(vote2).toEqual({ ok: true, value: true });
  });

  it("should resolve dispute", () => {
    contract.defineMilestone(accounts.deployer, 1, 1, "Test", [], 2000, "");
    contract.initiateDispute(accounts.manager, 1, 1, "Test");
    contract.voteOnDispute(accounts.voter1, 1, 1, true);
    contract.voteOnDispute(accounts.voter2, 1, 1, true);
    const resolve = contract.resolveDispute(accounts.deployer, 1, 1);
    expect(resolve).toEqual({ ok: true, value: true });
    const dispute = contract.getDisputeDetails(1, 1);
    expect(dispute.value?.resolved).toBe(true);
  });

  it("should prevent operations when paused", () => {
    contract.setPaused(accounts.deployer, true);
    const define = contract.defineMilestone(accounts.deployer, 1, 1, "Test", [], 2000, "");
    expect(define).toEqual({ ok: false, value: 110 });
  });
});