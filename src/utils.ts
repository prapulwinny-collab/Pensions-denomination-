import { Functionary, DenominationStock, DistributionSummary, FunctionaryAllocation, PayoutAllocation } from './types';

function computeGcd(a: number, b: number): number {
  let x = Math.abs(Math.floor(a));
  let y = Math.abs(Math.floor(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function getPoolValue(pool: DenominationStock, denoms: number[]): number {
  let total = 0;
  for (let i = 0; i < denoms.length; i++) {
    const d = denoms[i];
    total += (pool[d] || 0) * d;
  }
  return total;
}

function cloneStock(src: DenominationStock, denoms: number[]): DenominationStock {
  const out: DenominationStock = {};
  for (let i = 0; i < denoms.length; i++) {
    const d = denoms[i];
    out[d] = src[d] || 0;
  }
  return out;
}

function cloneAllocMap(
  src: Record<string, PayoutAllocation>,
  ids: string[],
  denoms: number[]
): Record<string, PayoutAllocation> {
  const out: Record<string, PayoutAllocation> = {};
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    out[id] = cloneStock(src[id] || {}, denoms);
  }
  return out;
}

function addPools(a: DenominationStock, b: DenominationStock, denoms: number[]): DenominationStock {
  const out: DenominationStock = {};
  for (let i = 0; i < denoms.length; i++) {
    const d = denoms[i];
    out[d] = (a[d] || 0) + (b[d] || 0);
  }
  return out;
}

function subtractPools(a: DenominationStock, b: DenominationStock, denoms: number[]): DenominationStock {
  const out: DenominationStock = {};
  for (let i = 0; i < denoms.length; i++) {
    const d = denoms[i];
    out[d] = (a[d] || 0) - (b[d] || 0);
  }
  return out;
}

function emptyNotes(denoms: number[]): PayoutAllocation {
  const notes: PayoutAllocation = {};
  for (let i = 0; i < denoms.length; i++) {
    notes[denoms[i]] = 0;
  }
  return notes;
}

/**
 * Exact bounded subset-sum (0/1 knapsack with binary splitting) to find a subset
 * of notes in `pool` whose total value is maximized subject to `value <= target`.
 * Automatically scales by GCD and safely peels bulk highest-denomination notes
 * when `target` is very large so runtime and memory stay tiny.
 */
function findBoundedSubset(
  pool: DenominationStock,
  target: number,
  denomsDesc: number[],
  strictlyLessThan?: number
): { value: number; notes: PayoutAllocation } {
  const result = emptyNotes(denomsDesc);
  const cleanTarget = Math.floor(target);
  if (cleanTarget <= 0) return { value: 0, notes: result };

  const usable = denomsDesc.filter(
    d => d > 0 && (strictlyLessThan === undefined || d < strictlyLessThan) && (pool[d] || 0) > 0 && d <= cleanTarget
  );
  if (usable.length === 0) return { value: 0, notes: result };

  // Quick check: if entire usable pool fits within target, take all of it
  let totalUsableVal = 0;
  for (const d of usable) {
    totalUsableVal += (pool[d] || 0) * d;
  }
  if (totalUsableVal <= cleanTarget) {
    for (const d of usable) {
      result[d] = pool[d] || 0;
    }
    return { value: totalUsableVal, notes: result };
  }

  // Compute GCD of usable denominations to shrink DP table dramatically
  let gcd = usable[0];
  for (let i = 1; i < usable.length; i++) {
    gcd = computeGcd(gcd, usable[i]);
  }
  if (gcd <= 0) gcd = 1;

  // Target rounded down to nearest multiple of gcd (no subset can achieve between multiples)
  let remTarget = Math.floor(cleanTarget / gcd) * gcd;
  if (remTarget <= 0) return { value: 0, notes: result };

  // If scaled target exceeds DP budget, peel bulk of largest denomination while keeping a generous cushion
  const MAX_DP_STATES = 25000;
  const workingCounts: Record<number, number> = {};
  for (const d of usable) {
    workingCounts[d] = pool[d] || 0;
  }

  const peeled: Record<number, number> = {};
  let peeledValue = 0;

  if (Math.floor(remTarget / gcd) > MAX_DP_STATES) {
    const maxBudgetValue = MAX_DP_STATES * gcd;
    for (const d of usable) {
      if (Math.floor(remTarget / gcd) <= MAX_DP_STATES) break;
      const cushion = Math.min(maxBudgetValue, Math.max(d * 8, 5000));
      if (remTarget > cushion) {
        const canPeel = Math.min(
          workingCounts[d],
          Math.floor((remTarget - cushion) / d)
        );
        if (canPeel > 0) {
          peeled[d] = canPeel;
          workingCounts[d] -= canPeel;
          peeledValue += canPeel * d;
          remTarget -= canPeel * d;
        }
      }
    }
  }

  // Final guard: if still above budget (e.g. extreme astronomical input), greedy-fill remaining
  const scaledTarget = Math.floor(remTarget / gcd);
  if (scaledTarget > MAX_DP_STATES) {
    let val = peeledValue;
    for (const d of usable) {
      const take = Math.min(workingCounts[d], Math.floor(remTarget / d));
      if (take > 0) {
        result[d] = (peeled[d] || 0) + take;
        val += take * d;
        remTarget -= take * d;
      } else if (peeled[d]) {
        result[d] = peeled[d];
      }
    }
    return { value: val, notes: result };
  }

  // Binary-split bounded subset-sum DP
  const reachable = new Uint8Array(scaledTarget + 1);
  const prevState = new Int32Array(scaledTarget + 1);
  const usedDenom = new Int32Array(scaledTarget + 1);
  const usedCount = new Int32Array(scaledTarget + 1);
  reachable[0] = 1;
  prevState[0] = -1;

  let foundExact = false;

  // Prefer denominations in descending order so we naturally pick fewer/larger notes when reaching a sum
  for (const d of usable) {
    if (foundExact) break;
    let qty = Math.min(workingCounts[d], Math.floor(remTarget / d));
    if (qty <= 0) continue;

    const sd = Math.floor(d / gcd);
    let chunk = 1;
    while (qty > 0 && !foundExact) {
      const take = Math.min(chunk, qty);
      qty -= take;
      chunk <<= 1;
      const w = take * sd;
      if (w > scaledTarget) continue;

      for (let s = scaledTarget; s >= w; s--) {
        if (!reachable[s] && reachable[s - w]) {
          reachable[s] = 1;
          prevState[s] = s - w;
          usedDenom[s] = d;
          usedCount[s] = take;
          if (s === scaledTarget) {
            foundExact = true;
            break;
          }
        }
      }
    }
  }

  // Pick largest reachable sum <= scaledTarget
  let bestScaled = scaledTarget;
  while (bestScaled > 0 && !reachable[bestScaled]) {
    bestScaled--;
  }

  // Reconstruct notes
  for (const d of usable) {
    if (peeled[d]) {
      result[d] = peeled[d];
    }
  }
  let curr = bestScaled;
  while (curr > 0) {
    const d = usedDenom[curr];
    const c = usedCount[curr];
    if (d <= 0 || c <= 0) break;
    result[d] = (result[d] || 0) + c;
    curr = prevState[curr];
  }

  return { value: peeledValue + bestScaled * gcd, notes: result };
}

/**
 * Multi-stage repair engine: eliminates avoidable shortages whenever cash remains in the vault.
 * Preserves the initial allocation balance as closely as possible.
 */
function repairAllocation(
  autoNotes: Record<string, PayoutAllocation>,
  remainingPayouts: Record<string, number>,
  leftoverNotes: DenominationStock,
  activeFuncs: Functionary[],
  denomsDesc: number[],
  allowChainUpgrades: boolean = true
): void {
  const getTotalShortage = () => {
    let s = 0;
    for (let i = 0; i < activeFuncs.length; i++) {
      s += remainingPayouts[activeFuncs[i].id] || 0;
    }
    return s;
  };

  const applyDirectFills = (): boolean => {
    let changed = false;
    // Pass 1: exact matches first so we don't partially consume notes needed elsewhere
    const shortFuncs = activeFuncs
      .filter(f => (remainingPayouts[f.id] || 0) > 0)
      .sort((a, b) => remainingPayouts[b.id] - remainingPayouts[a.id]);

    for (const f of shortFuncs) {
      const rem = remainingPayouts[f.id];
      if (rem <= 0) continue;
      if (getPoolValue(leftoverNotes, denomsDesc) <= 0) return changed;

      const exact = findBoundedSubset(leftoverNotes, rem, denomsDesc);
      if (exact.value === rem && exact.value > 0) {
        for (const d of denomsDesc) {
          const c = exact.notes[d] || 0;
          if (c > 0) {
            autoNotes[f.id][d] = (autoNotes[f.id][d] || 0) + c;
            leftoverNotes[d] -= c;
          }
        }
        remainingPayouts[f.id] = 0;
        changed = true;
      }
    }

    // Pass 2: partial best fills
    for (const f of shortFuncs) {
      const rem = remainingPayouts[f.id];
      if (rem <= 0) continue;
      if (getPoolValue(leftoverNotes, denomsDesc) <= 0) return changed;

      const best = findBoundedSubset(leftoverNotes, rem, denomsDesc);
      if (best.value > 0) {
        for (const d of denomsDesc) {
          const c = best.notes[d] || 0;
          if (c > 0) {
            autoNotes[f.id][d] = (autoNotes[f.id][d] || 0) + c;
            leftoverNotes[d] -= c;
          }
        }
        remainingPayouts[f.id] -= best.value;
        changed = true;
      }
    }

    return changed;
  };

  const applySingleRepacks = (): boolean => {
    let changed = false;
    const shortFuncs = activeFuncs
      .filter(f => (remainingPayouts[f.id] || 0) > 0)
      .sort((a, b) => remainingPayouts[b.id] - remainingPayouts[a.id]);

    for (const f of shortFuncs) {
      const oldPaid = f.amount - remainingPayouts[f.id];
      const combined = addPools(autoNotes[f.id], leftoverNotes, denomsDesc);
      const best = findBoundedSubset(combined, f.amount, denomsDesc);
      if (best.value > oldPaid) {
        autoNotes[f.id] = best.notes;
        const newLeftover = subtractPools(combined, best.notes, denomsDesc);
        for (const d of denomsDesc) {
          leftoverNotes[d] = newLeftover[d];
        }
        remainingPayouts[f.id] = f.amount - best.value;
        changed = true;
      }
    }
    return changed;
  };

  const tryUpgradeSwap = (denomToBreak: number, allowNeutralChain: boolean): boolean => {
    if ((leftoverNotes[denomToBreak] || 0) <= 0) return false;

    // Sort candidates: prefer employees holding more small notes (< denomToBreak)
    const candidates = [...activeFuncs].sort((a, b) => {
      let aSmall = 0;
      let bSmall = 0;
      for (const d of denomsDesc) {
        if (d < denomToBreak) {
          aSmall += autoNotes[a.id][d] || 0;
          bSmall += autoNotes[b.id][d] || 0;
        }
      }
      return bSmall - aSmall;
    });

    for (const v of candidates) {
      const smallValue = denomsDesc
        .filter(d => d < denomToBreak)
        .reduce((sum, d) => sum + (autoNotes[v.id][d] || 0) * d, 0);
      if (smallValue < denomToBreak) continue;

      const sub = findBoundedSubset(autoNotes[v.id], denomToBreak, denomsDesc, denomToBreak);
      if (sub.value !== denomToBreak) continue;

      // Apply candidate upgrade swap: take small notes from v, give 1 x denomToBreak to v
      for (const d of denomsDesc) {
        const c = sub.notes[d] || 0;
        if (c > 0) {
          autoNotes[v.id][d] -= c;
          leftoverNotes[d] = (leftoverNotes[d] || 0) + c;
        }
      }
      autoNotes[v.id][denomToBreak] = (autoNotes[v.id][denomToBreak] || 0) + 1;
      leftoverNotes[denomToBreak] -= 1;

      if (allowNeutralChain) {
        return true;
      }

      // Check if this immediately allows reducing shortage without committing useless swaps
      const beforeShortage = getTotalShortage();
      const ids = activeFuncs.map(x => x.id);
      const snapNotes = cloneAllocMap(autoNotes, ids, denomsDesc);
      const snapRem = { ...remainingPayouts };
      const snapLeft = cloneStock(leftoverNotes, denomsDesc);

      applyDirectFills();
      applySingleRepacks();

      if (getTotalShortage() < beforeShortage) {
        return true;
      }

      // Restore inner fill attempt and swap itself
      for (const id of ids) {
        autoNotes[id] = snapNotes[id];
        remainingPayouts[id] = snapRem[id];
      }
      for (const d of denomsDesc) {
        leftoverNotes[d] = snapLeft[d];
      }

      // Revert the upgrade swap
      autoNotes[v.id][denomToBreak] -= 1;
      leftoverNotes[denomToBreak] += 1;
      for (const d of denomsDesc) {
        const c = sub.notes[d] || 0;
        if (c > 0) {
          autoNotes[v.id][d] += c;
          leftoverNotes[d] -= c;
        }
      }
    }

    return false;
  };

  const tryPairwiseRepack = (): boolean => {
    const shortFuncs = activeFuncs
      .filter(f => (remainingPayouts[f.id] || 0) > 0)
      .sort((a, b) => remainingPayouts[b.id] - remainingPayouts[a.id]);

    for (const u of shortFuncs) {
      if ((remainingPayouts[u.id] || 0) <= 0) continue;

      // Check other short employees first, then employees with small denominations
      const partners = activeFuncs
        .filter(v => v.id !== u.id)
        .sort((a, b) => {
          const aShort = remainingPayouts[a.id] > 0 ? 1 : 0;
          const bShort = remainingPayouts[b.id] > 0 ? 1 : 0;
          if (aShort !== bShort) return bShort - aShort;
          return (remainingPayouts[b.id] || 0) - (remainingPayouts[a.id] || 0);
        });

      const maxPartnerChecks = Math.min(partners.length, 60);
      for (let pi = 0; pi < maxPartnerChecks; pi++) {
        const v = partners[pi];
        const oldUPaid = u.amount - remainingPayouts[u.id];
        const oldVPaid = v.amount - remainingPayouts[v.id];
        const oldPairPaid = oldUPaid + oldVPaid;
        const maxPairTarget = u.amount + v.amount;

        const pairPool = addPools(addPools(autoNotes[u.id], autoNotes[v.id], denomsDesc), leftoverNotes, denomsDesc);
        if (getPoolValue(pairPool, denomsDesc) <= oldPairPaid) continue;

        let bestPairPaid = oldPairPaid;
        let bestUNotes: PayoutAllocation | null = null;
        let bestVNotes: PayoutAllocation | null = null;
        let bestUVal = oldUPaid;
        let bestVVal = oldVPaid;

        const evaluateOrder = (poolForOrder: DenominationStock, uFirst: boolean) => {
          if (uFirst) {
            const uPick = findBoundedSubset(poolForOrder, u.amount, denomsDesc);
            const fullRemPool = subtractPools(pairPool, uPick.notes, denomsDesc);
            const vPick = findBoundedSubset(fullRemPool, v.amount, denomsDesc);
            const total = uPick.value + vPick.value;
            const vNotWorsened = oldVPaid < v.amount || vPick.value === v.amount;
            if (total > bestPairPaid && vNotWorsened) {
              bestPairPaid = total;
              bestUNotes = uPick.notes;
              bestVNotes = vPick.notes;
              bestUVal = uPick.value;
              bestVVal = vPick.value;
            }
          } else {
            const vPick = findBoundedSubset(poolForOrder, v.amount, denomsDesc);
            const fullRemPool = subtractPools(pairPool, vPick.notes, denomsDesc);
            const uPick = findBoundedSubset(fullRemPool, u.amount, denomsDesc);
            const total = uPick.value + vPick.value;
            const vNotWorsened = oldVPaid < v.amount || vPick.value === v.amount;
            if (total > bestPairPaid && vNotWorsened) {
              bestPairPaid = total;
              bestUNotes = uPick.notes;
              bestVNotes = vPick.notes;
              bestUVal = uPick.value;
              bestVVal = vPick.value;
            }
          }
        };

        evaluateOrder(pairPool, true);
        if (bestPairPaid < maxPairTarget) evaluateOrder(pairPool, false);

        // Try excluding 1 note of each available denomination in the first pick (solves tricky 500/200 conflicts)
        if (bestPairPaid < maxPairTarget) {
          for (const d of denomsDesc) {
            if ((pairPool[d] || 0) <= 0) continue;
            const reduced = cloneStock(pairPool, denomsDesc);
            reduced[d] -= 1;
            evaluateOrder(reduced, true);
            if (bestPairPaid === maxPairTarget) break;
            evaluateOrder(reduced, false);
            if (bestPairPaid === maxPairTarget) break;
          }
        }

        // Also try excluding all notes of the highest denom in the first pick (forces small notes to u or v)
        if (bestPairPaid < maxPairTarget) {
          for (const d of denomsDesc) {
            if ((pairPool[d] || 0) <= 0) continue;
            const reduced = cloneStock(pairPool, denomsDesc);
            reduced[d] = 0;
            evaluateOrder(reduced, true);
            if (bestPairPaid === maxPairTarget) break;
            evaluateOrder(reduced, false);
            if (bestPairPaid === maxPairTarget) break;
          }
        }

        if (bestUNotes && bestVNotes && bestPairPaid > oldPairPaid) {
          autoNotes[u.id] = bestUNotes;
          autoNotes[v.id] = bestVNotes;
          const used = addPools(bestUNotes, bestVNotes, denomsDesc);
          const newLeft = subtractPools(pairPool, used, denomsDesc);
          for (const d of denomsDesc) {
            leftoverNotes[d] = newLeft[d];
          }
          remainingPayouts[u.id] = u.amount - bestUVal;
          remainingPayouts[v.id] = v.amount - bestVVal;
          return true;
        }
      }
    }

    return false;
  };

  // Main repair loop
  const MAX_ITERS = 150;
  for (let iter = 0; iter < MAX_ITERS; iter++) {
    if (getTotalShortage() <= 0 || getPoolValue(leftoverNotes, denomsDesc) <= 0) break;

    if (applyDirectFills()) continue;
    if (applySingleRepacks()) continue;

    // Try 1-step upgrade swap that immediately reduces shortage
    let swapped = false;
    for (const d of denomsDesc) {
      if ((leftoverNotes[d] || 0) > 0 && tryUpgradeSwap(d, false)) {
        swapped = true;
        break;
      }
    }
    if (swapped) continue;

    // Try pairwise exact re-packing
    if (tryPairwiseRepack()) continue;

    break;
  }

  // Multi-step chain upgrade (e.g., 500 -> 200+100 -> 50 -> 20 -> 10 -> 5) with rollback protection
  if (allowChainUpgrades && getTotalShortage() > 0 && getPoolValue(leftoverNotes, denomsDesc) > 0) {
    const ids = activeFuncs.map(f => f.id);
    const bestSnapshot = {
      shortage: getTotalShortage(),
      notes: cloneAllocMap(autoNotes, ids, denomsDesc),
      rem: { ...remainingPayouts },
      left: cloneStock(leftoverNotes, denomsDesc),
    };

    const MAX_CHAIN_STEPS = 40;
    let chainImproved = false;

    for (let step = 0; step < MAX_CHAIN_STEPS; step++) {
      if (getTotalShortage() <= 0 || getPoolValue(leftoverNotes, denomsDesc) <= 0) break;

      // Upgrade the largest denomination still sitting in the vault
      let didUpgrade = false;
      for (const d of denomsDesc) {
        if ((leftoverNotes[d] || 0) > 0 && tryUpgradeSwap(d, true)) {
          didUpgrade = true;
          break;
        }
      }
      if (!didUpgrade) break;

      // After breaking down a large note, see if shortages can now be reduced
      for (let inner = 0; inner < 40; inner++) {
        if (getTotalShortage() <= 0 || getPoolValue(leftoverNotes, denomsDesc) <= 0) break;
        if (applyDirectFills()) continue;
        if (applySingleRepacks()) continue;
        if (tryPairwiseRepack()) continue;
        break;
      }

      const currShortage = getTotalShortage();
      if (currShortage < bestSnapshot.shortage) {
        bestSnapshot.shortage = currShortage;
        bestSnapshot.notes = cloneAllocMap(autoNotes, ids, denomsDesc);
        bestSnapshot.rem = { ...remainingPayouts };
        bestSnapshot.left = cloneStock(leftoverNotes, denomsDesc);
        chainImproved = true;
      }
    }

    // Restore best state seen during chain exploration (rolls back fruitless breaks!)
    if (chainImproved || getTotalShortage() > bestSnapshot.shortage) {
      for (const id of ids) {
        autoNotes[id] = bestSnapshot.notes[id];
        remainingPayouts[id] = bestSnapshot.rem[id];
      }
      for (const d of denomsDesc) {
        leftoverNotes[d] = bestSnapshot.left[d];
      }
    }
  }
}

/**
 * Bounded exact backtracking solver for tough multi-employee denomination puzzles.
 * Attempts to assign exact payouts to every active employee from `initialPool`.
 */
function solveExactBacktrack(
  activeFuncs: Functionary[],
  initialPool: DenominationStock,
  denomsDesc: number[],
  maxNodes: number = 12000
): Record<string, PayoutAllocation> | null {
  if (activeFuncs.length === 0) return {};

  // Order employees to maximize constraint propagation: non-multiples of highest denom first, then larger targets
  const highestAvail = denomsDesc.find(d => (initialPool[d] || 0) > 0) || denomsDesc[0] || 1;
  const ordered = [...activeFuncs].sort((a, b) => {
    const aMod = a.amount % highestAvail === 0 ? 1 : 0;
    const bMod = b.amount % highestAvail === 0 ? 1 : 0;
    if (aMod !== bMod) return aMod - bMod;
    return a.amount - b.amount;
  });

  const pool = cloneStock(initialPool, denomsDesc);
  const assignment: Record<string, PayoutAllocation> = {};
  let nodes = 0;

  const generateCandidates = (target: number): PayoutAllocation[] => {
    const cands: PayoutAllocation[] = [];
    const seen = new Set<string>();

    const addCand = (notes: PayoutAllocation) => {
      const key = denomsDesc.map(d => notes[d] || 0).join(',');
      if (!seen.has(key)) {
        seen.add(key);
        cands.push(notes);
      }
    };

    const full = findBoundedSubset(pool, target, denomsDesc);
    if (full.value !== target) return [];
    addCand(full.notes);

    // Alternative candidates by excluding 1 or all of each denomination
    for (const d of denomsDesc) {
      if ((pool[d] || 0) <= 0 || d > target) continue;
      if (cands.length >= 6) break;
      const reduced1 = cloneStock(pool, denomsDesc);
      reduced1[d] -= 1;
      const alt1 = findBoundedSubset(reduced1, target, denomsDesc);
      if (alt1.value === target) addCand(alt1.notes);

      if (cands.length >= 6) break;
      const reduced0 = cloneStock(pool, denomsDesc);
      reduced0[d] = 0;
      const alt0 = findBoundedSubset(reduced0, target, denomsDesc);
      if (alt0.value === target) addCand(alt0.notes);
    }

    return cands;
  };

  const dfs = (idx: number): boolean => {
    if (idx === ordered.length) return true;
    nodes++;
    if (nodes > maxNodes) return false;

    const f = ordered[idx];
    const cands = generateCandidates(f.amount);
    for (const cand of cands) {
      for (const d of denomsDesc) {
        pool[d] -= cand[d] || 0;
      }
      assignment[f.id] = cand;

      if (dfs(idx + 1)) return true;

      for (const d of denomsDesc) {
        pool[d] += cand[d] || 0;
      }
      delete assignment[f.id];
      if (nodes > maxNodes) return false;
    }

    return false;
  };

  return dfs(0) ? assignment : null;
}

/**
 * Perform Cash Distribution calculation
 * Supports two modes:
 * 1. Unlimited (Withdrawal Planner)
 * 2. Limited (Drawer Distribution)
 */
export function calculateDistribution(
  functionaries: Functionary[],
  denominations: number[],
  stock: DenominationStock,
  isUnlimited: boolean,
  manualOverrides: Record<string, PayoutAllocation | null> = {},
  isEquivalentMode: boolean = false,
  ensureAllDenominations: boolean = true
): DistributionSummary {
  const totalTargetPayout = functionaries.reduce((sum, f) => sum + f.amount, 0);
  
  // Initialize remaining stock
  const leftoverNotes: DenominationStock = {};
  denominations.forEach(denom => {
    leftoverNotes[denom] = isUnlimited ? Infinity : Math.max(0, Math.floor(stock[denom] || 0));
  });

  const allocations: { [id: string]: FunctionaryAllocation } = {};

  // 1. Process manual overrides first to reserve those notes
  const overriddenIds = new Set<string>();
  
  functionaries.forEach(f => {
    const override = manualOverrides[f.id];
    if (override) {
      overriddenIds.add(f.id);
      const notes: PayoutAllocation = {};
      let allocatedAmount = 0;

      denominations.forEach(denom => {
        const count = Math.max(0, Math.floor(override[denom] || 0));
        if (count > 0) {
          // If limited, check if we have enough notes in stock
          const allowedCount = isUnlimited ? count : Math.min(count, leftoverNotes[denom] || 0);
          notes[denom] = allowedCount;
          allocatedAmount += allowedCount * denom;
          if (!isUnlimited) {
            leftoverNotes[denom] -= allowedCount;
          }
        } else {
          notes[denom] = 0;
        }
      });

      let status: FunctionaryAllocation['status'] = 'unpaid';
      if (allocatedAmount === f.amount) {
        status = 'fully_paid';
      } else if (allocatedAmount > f.amount) {
        status = 'overpaid';
      } else if (allocatedAmount > 0) {
        status = 'partially_paid';
      }

      allocations[f.id] = {
        functionaryId: f.id,
        allocatedAmount,
        notes,
        status,
      };
    }
  });

  // 2. Process automatic distributions for the remaining functionaries
  const autoFunctionaries = functionaries.filter(f => !overriddenIds.has(f.id));
  
  // Sort auto functionaries descending by target amount to prioritize larger payouts
  const sortedAutoFunctionaries = [...autoFunctionaries].sort((a, b) => b.amount - a.amount);

  const remainingPayouts: Record<string, number> = {};
  const autoNotes: Record<string, PayoutAllocation> = {};

  sortedAutoFunctionaries.forEach(f => {
    remainingPayouts[f.id] = f.amount;
    autoNotes[f.id] = emptyNotes(denominations);

    if (f.amount <= 0) {
      allocations[f.id] = {
        functionaryId: f.id,
        allocatedAmount: 0,
        notes: autoNotes[f.id],
        status: 'unpaid',
      };
    }
  });

  const activeAutoFunctionaries = sortedAutoFunctionaries.filter(f => f.amount > 0);
  const sortedDenoms = [...denominations].filter(d => d > 0).sort((a, b) => b - a);

  // Save snapshot of initial stock available to auto functionaries (for fallback solvers if needed)
  const initialAutoStock = isUnlimited ? {} : cloneStock(leftoverNotes, sortedDenoms);

  /**
   * Run the base allocation strategy (Equivalent Balanced Mix or Greedy Top-Down)
   */
  const runBaseStrategy = (
    targetNotes: Record<string, PayoutAllocation>,
    targetRem: Record<string, number>,
    targetLeftover: DenominationStock,
    useEquivalent: boolean,
    useVariety: boolean
  ) => {
    const distributeDenomWaterFilling = (
      denom: number,
      maxPerPerson?: number,
      targetFunctionaries: typeof activeAutoFunctionaries = activeAutoFunctionaries
    ) => {
      let avail = isUnlimited ? Infinity : (targetLeftover[denom] || 0);
      if (avail <= 0) return;

      let active = targetFunctionaries
        .filter(f => targetRem[f.id] >= denom)
        .map(f => {
          const alreadyAllocated = targetNotes[f.id][denom] || 0;
          let cap = Math.floor(targetRem[f.id] / denom);
          if (maxPerPerson !== undefined) {
            cap = Math.min(cap, Math.max(0, maxPerPerson - alreadyAllocated));
          }
          return {
            id: f.id,
            amount: f.amount,
            cap,
          };
        })
        .filter(f => f.cap > 0);

      if (active.length === 0) return;

      while (active.length > 0 && avail > 0) {
        if (isUnlimited) {
          active.forEach(p => {
            const alloc = p.cap;
            targetNotes[p.id][denom] = (targetNotes[p.id][denom] || 0) + alloc;
            targetRem[p.id] -= alloc * denom;
            p.cap = 0;
          });
          break;
        }

        const m = active.length;
        const target = Math.floor(avail / m);

        if (target === 0) {
          active.sort((a, b) => b.cap - a.cap || b.amount - a.amount);
          const giveCount = Math.min(avail, active.length);
          for (let i = 0; i < giveCount; i++) {
            const p = active[i];
            targetNotes[p.id][denom] = (targetNotes[p.id][denom] || 0) + 1;
            targetRem[p.id] -= denom;
            targetLeftover[denom] -= 1;
            avail -= 1;
            p.cap -= 1;
          }
          break;
        }

        const constrained = active.filter(p => p.cap < target);

        if (constrained.length > 0) {
          constrained.forEach(p => {
            const alloc = p.cap;
            targetNotes[p.id][denom] = (targetNotes[p.id][denom] || 0) + alloc;
            targetRem[p.id] -= alloc * denom;
            targetLeftover[denom] -= alloc;
            avail -= alloc;
            p.cap = 0;
          });
          active = active.filter(p => p.cap > 0);
        } else {
          active.forEach(p => {
            const alloc = target;
            targetNotes[p.id][denom] = (targetNotes[p.id][denom] || 0) + alloc;
            targetRem[p.id] -= alloc * denom;
            targetLeftover[denom] -= alloc;
            avail -= alloc;
            p.cap -= target;
          });

          if (avail > 0 && avail < active.length) {
            const eligibleForRemainder = active.filter(p => p.cap > 0);
            eligibleForRemainder.sort((a, b) => b.cap - a.cap || b.amount - a.amount);
            const giveCount = Math.min(avail, eligibleForRemainder.length);
            for (let i = 0; i < giveCount; i++) {
              const p = eligibleForRemainder[i];
              targetNotes[p.id][denom] = (targetNotes[p.id][denom] || 0) + 1;
              targetRem[p.id] -= denom;
              targetLeftover[denom] -= 1;
              avail -= 1;
              p.cap -= 1;
            }
          }
          break;
        }
      }
    };

    const availableDenomsWithStock = sortedDenoms.filter(
      d => (targetLeftover[d] || 0) > 0 || isUnlimited
    );
    const availableSortedDesc = [...availableDenomsWithStock].sort((a, b) => b - a);

    if (availableSortedDesc.length > 0 && useEquivalent) {
      const highestDenom = availableSortedDesc[0];
      const lowerDenomsAsc = availableSortedDesc
        .filter(d => d < highestDenom)
        .sort((a, b) => a - b);

      // Step A: Variety Mode (if enabled) - pre-allocate 1 note of each available denomination
      if (useVariety) {
        const availableAsc = [...availableSortedDesc].sort((a, b) => a - b);
        availableAsc.forEach(denom => {
          distributeDenomWaterFilling(denom, 1);
        });
      }

      // Step B: Lower Denominations Equitable Balancing
      lowerDenomsAsc.forEach(denom => {
        const avail = isUnlimited ? Infinity : (targetLeftover[denom] || 0);
        if (avail <= 0) return;

        const eligible = activeAutoFunctionaries.filter(f => targetRem[f.id] >= denom);
        if (eligible.length === 0) return;

        if (isUnlimited) {
          distributeDenomWaterFilling(denom, 5, eligible);
        } else {
          const m = eligible.length;
          const equalQuota = Math.floor(avail / m);
          if (equalQuota > 0) {
            distributeDenomWaterFilling(denom, equalQuota, eligible);
          } else {
            distributeDenomWaterFilling(denom, 1, eligible);
          }
        }
      });

      // Step C: Highest Denomination Allocation
      distributeDenomWaterFilling(highestDenom);

      // Step D: Residual Sweep of Leftover Stock
      sortedDenoms.forEach(denom => {
        distributeDenomWaterFilling(denom);
      });
    } else {
      // Greedy Mode: allocate denominations top-down (optional variety pre-pass)
      if (useVariety) {
        const availableAsc = [...availableSortedDesc].sort((a, b) => a - b);
        availableAsc.forEach(denom => {
          distributeDenomWaterFilling(denom, 1);
        });
      }
      sortedDenoms.forEach(denom => {
        distributeDenomWaterFilling(denom);
      });
    }
  };

  // Run the user's preferred strategy first
  runBaseStrategy(autoNotes, remainingPayouts, leftoverNotes, isEquivalentMode, ensureAllDenominations);

  // In limited mode, if ANY employee has a shortage while cash still sits in the vault,
  // run multi-stage repair & fallback solvers to guarantee zero avoidable shortages!
  if (!isUnlimited && activeAutoFunctionaries.length > 0) {
    const getAutoShortage = (remMap: Record<string, number>) => {
      let s = 0;
      for (const f of activeAutoFunctionaries) s += remMap[f.id] || 0;
      return s;
    };

    const initialAutoCash = getPoolValue(initialAutoStock, sortedDenoms);
    const totalAutoTarget = activeAutoFunctionaries.reduce((sum, f) => sum + f.amount, 0);

    if (getAutoShortage(remainingPayouts) > 0 && getPoolValue(leftoverNotes, sortedDenoms) > 0) {
      // Stage 1: Repair the preferred allocation in-place (preserves balanced mix & variety as much as possible)
      repairAllocation(autoNotes, remainingPayouts, leftoverNotes, activeAutoFunctionaries, sortedDenoms, true);
    }

    // Stage 2: If STILL short while vault has cash, try alternative solver strategies and pick the best one
    if (getAutoShortage(remainingPayouts) > 0 && getPoolValue(leftoverNotes, sortedDenoms) > 0) {
      const ids = activeAutoFunctionaries.map(f => f.id);
      let bestShortage = getAutoShortage(remainingPayouts);
      let bestNotes = cloneAllocMap(autoNotes, ids, sortedDenoms);
      let bestRem = { ...remainingPayouts };
      let bestLeft = cloneStock(leftoverNotes, sortedDenoms);

      const evaluateCandidate = (
        candNotes: Record<string, PayoutAllocation>,
        candRem: Record<string, number>,
        candLeft: DenominationStock
      ) => {
        if (getAutoShortage(candRem) > 0 && getPoolValue(candLeft, sortedDenoms) > 0) {
          repairAllocation(candNotes, candRem, candLeft, activeAutoFunctionaries, sortedDenoms, true);
        }
        const candShortage = getAutoShortage(candRem);
        if (candShortage < bestShortage) {
          bestShortage = candShortage;
          bestNotes = candNotes;
          bestRem = candRem;
          bestLeft = candLeft;
        }
      };

      // Helper to build a fresh blank state from initialAutoStock
      const createFreshState = () => {
        const notes: Record<string, PayoutAllocation> = {};
        const rem: Record<string, number> = {};
        activeAutoFunctionaries.forEach(f => {
          notes[f.id] = emptyNotes(sortedDenoms);
          rem[f.id] = f.amount;
        });
        const left = cloneStock(initialAutoStock, sortedDenoms);
        return { notes, rem, left };
      };

      // Candidate A: Greedy Top-Down (no variety pre-pass)
      if (bestShortage > 0) {
        const s = createFreshState();
        runBaseStrategy(s.notes, s.rem, s.left, false, false);
        evaluateCandidate(s.notes, s.rem, s.left);
      }

      // Candidate B: Equivalent Mode (no variety pre-pass)
      if (bestShortage > 0 && ensureAllDenominations) {
        const s = createFreshState();
        runBaseStrategy(s.notes, s.rem, s.left, true, false);
        evaluateCandidate(s.notes, s.rem, s.left);
      }

      // Candidate C: Exact Subset-Sum, largest target first
      if (bestShortage > 0) {
        const s = createFreshState();
        for (const f of activeAutoFunctionaries) {
          const pick = findBoundedSubset(s.left, f.amount, sortedDenoms);
          for (const d of sortedDenoms) {
            const c = pick.notes[d] || 0;
            if (c > 0) {
              s.notes[f.id][d] = c;
              s.left[d] -= c;
            }
          }
          s.rem[f.id] = f.amount - pick.value;
        }
        evaluateCandidate(s.notes, s.rem, s.left);
      }

      // Candidate D: Exact Subset-Sum, smallest target first
      if (bestShortage > 0) {
        const s = createFreshState();
        const ascFuncs = [...activeAutoFunctionaries].sort((a, b) => a.amount - b.amount);
        for (const f of ascFuncs) {
          const pick = findBoundedSubset(s.left, f.amount, sortedDenoms);
          for (const d of sortedDenoms) {
            const c = pick.notes[d] || 0;
            if (c > 0) {
              s.notes[f.id][d] = c;
              s.left[d] -= c;
            }
          }
          s.rem[f.id] = f.amount - pick.value;
        }
        evaluateCandidate(s.notes, s.rem, s.left);
      }

      // Candidate E: Exact Subset-Sum, non-multiples of highest available denomination first
      if (bestShortage > 0) {
        const s = createFreshState();
        const topDenom = sortedDenoms.find(d => (s.left[d] || 0) > 0) || sortedDenoms[0] || 1;
        const modOrder = [...activeAutoFunctionaries].sort((a, b) => {
          const am = a.amount % topDenom === 0 ? 1 : 0;
          const bm = b.amount % topDenom === 0 ? 1 : 0;
          if (am !== bm) return am - bm;
          return a.amount - b.amount;
        });
        for (const f of modOrder) {
          const pick = findBoundedSubset(s.left, f.amount, sortedDenoms);
          for (const d of sortedDenoms) {
            const c = pick.notes[d] || 0;
            if (c > 0) {
              s.notes[f.id][d] = c;
              s.left[d] -= c;
            }
          }
          s.rem[f.id] = f.amount - pick.value;
        }
        evaluateCandidate(s.notes, s.rem, s.left);
      }

      // Candidate F: Bounded Backtracking Exact Solver (only when vault has enough total cash)
      if (bestShortage > 0 && initialAutoCash >= totalAutoTarget) {
        const solved = solveExactBacktrack(activeAutoFunctionaries, initialAutoStock, sortedDenoms);
        if (solved) {
          const left = cloneStock(initialAutoStock, sortedDenoms);
          const rem: Record<string, number> = {};
          for (const f of activeAutoFunctionaries) {
            const notes = solved[f.id] || emptyNotes(sortedDenoms);
            for (const d of sortedDenoms) {
              left[d] -= notes[d] || 0;
            }
            rem[f.id] = 0;
          }
          bestShortage = 0;
          bestNotes = solved;
          bestRem = rem;
          bestLeft = left;
        }
      }

      // Commit the winning allocation
      if (bestShortage < getAutoShortage(remainingPayouts)) {
        for (const f of activeAutoFunctionaries) {
          autoNotes[f.id] = bestNotes[f.id];
          remainingPayouts[f.id] = bestRem[f.id];
        }
        for (const d of sortedDenoms) {
          leftoverNotes[d] = bestLeft[d];
        }
      }
    }
  }

  // Finalize allocations
  activeAutoFunctionaries.forEach(f => {
    const allocatedAmount = f.amount - remainingPayouts[f.id];
    let status: FunctionaryAllocation['status'] = 'unpaid';
    if (allocatedAmount === f.amount) {
      status = 'fully_paid';
    } else if (allocatedAmount > 0) {
      status = 'partially_paid';
    }

    allocations[f.id] = {
      functionaryId: f.id,
      allocatedAmount,
      notes: autoNotes[f.id],
      status,
    };
  });

  // 3. Compute Totals
  const totalCashAvailable = isUnlimited
    ? totalTargetPayout
    : denominations.reduce((sum, denom) => sum + (stock[denom] || 0) * denom, 0);

  const totalAllocated = functionaries.reduce(
    (sum, f) => sum + (allocations[f.id]?.allocatedAmount || 0),
    0
  );

  const unallocatedCash = isUnlimited
    ? 0
    : denominations.reduce((sum, denom) => sum + (leftoverNotes[denom] || 0) * denom, 0);

  const unpaidPayout = functionaries.reduce((sum, f) => {
    const allocated = allocations[f.id]?.allocatedAmount || 0;
    return sum + Math.max(0, f.amount - allocated);
  }, 0);

  // 4. Calculate Notes Needed For Perfect Payout (only relevant for Withdrawal Planning)
  const notesNeededForPerfectPayout: DenominationStock = {};
  denominations.forEach(denom => {
    notesNeededForPerfectPayout[denom] = 0;
  });

  if (isUnlimited) {
    functionaries.forEach(f => {
      const alloc = allocations[f.id];
      if (alloc) {
        denominations.forEach(denom => {
          notesNeededForPerfectPayout[denom] += alloc.notes[denom] || 0;
        });
      }
    });
  }

  return {
    totalTargetPayout,
    totalCashAvailable,
    totalAllocated,
    unallocatedCash,
    unpaidPayout,
    allocations,
    leftoverNotes: isUnlimited ? {} : leftoverNotes,
    notesNeededForPerfectPayout,
  };
}

/**
 * Format currency amount cleanly
 */
export function formatCurrency(amount: number, symbol: string): string {
  return `${symbol}${amount.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

/**
 * Generate a WhatsApp / Text shareable summary of the distribution
 */
export function generateShareableSummary(
  summary: DistributionSummary,
  functionaries: Functionary[],
  denominations: number[],
  currencySymbol: string,
  isUnlimited: boolean,
  isEquivalentMode: boolean = false,
  ensureAllDenominations: boolean = true
): string {
  const dateStr = formatDateDDMMYYYY();
  let text = `💵 *Cash Distribution Summary - ${dateStr}*\n`;
  text += `-------------------------------------------\n`;
  text += `🎯 Total Payouts: ${formatCurrency(summary.totalTargetPayout, currencySymbol)}\n`;
  text += `⚙️ Strategy: ${isEquivalentMode ? 'Equivalent (Balanced Mix)' : 'Greedy (Fewer Notes)'}${ensureAllDenominations ? ' [Ensure Variety Active]' : ''}\n`;
  
  if (isUnlimited) {
    text += `📈 Mode: Withdrawal Planner (Unlimited Drawer)\n\n`;
    text += `*🏦 Notes to Withdraw from Bank:*\n`;
    denominations.forEach(denom => {
      const count = summary.notesNeededForPerfectPayout[denom] || 0;
      if (count > 0) {
        text += `• ${currencySymbol}${denom} notes: ${count} (Value: ${formatCurrency(count * denom, currencySymbol)})\n`;
      }
    });
  } else {
    text += `💼 Mode: Cash Drawer Distribution (Limited Cash)\n`;
    text += `💰 Total Cash in Drawer: ${formatCurrency(summary.totalCashAvailable, currencySymbol)}\n`;
    text += `✅ Total Cash Distributed: ${formatCurrency(summary.totalAllocated, currencySymbol)}\n`;
    if (summary.unallocatedCash > 0) {
      const leftoverParts = denominations
        .filter(d => (summary.leftoverNotes[d] || 0) > 0)
        .map(d => `${currencySymbol}${d}×${summary.leftoverNotes[d]}`);
      text += `📥 Leftover in Drawer: ${formatCurrency(summary.unallocatedCash, currencySymbol)}${leftoverParts.length > 0 ? ` (Notes left: ${leftoverParts.join(', ')})` : ''}\n`;
    }
    if (summary.unpaidPayout > 0) {
      text += `⚠️ Unpaid/Shortfall Amount: ${formatCurrency(summary.unpaidPayout, currencySymbol)}\n`;
    }
  }

  text += `\n*👤 Functionary Breakdowns:*\n`;
  functionaries.forEach((f, idx) => {
    const alloc = summary.allocations[f.id];
    if (!alloc || f.amount <= 0) return;

    const statusIcon = alloc.status === 'fully_paid' ? '✅' : alloc.status === 'partially_paid' ? '⚠️' : '❌';
    text += `\n${idx + 1}. *${f.name}*\n`;
    text += `   • Pensions: ${f.pensions || 1}\n`;
    text += `   • Target: ${formatCurrency(f.amount, currencySymbol)}\n`;
    text += `   • Paid: ${formatCurrency(alloc.allocatedAmount, currencySymbol)} ${statusIcon}\n`;
    
    const noteParts: string[] = [];
    denominations.forEach(denom => {
      const count = alloc.notes[denom] || 0;
      if (count > 0) {
        noteParts.push(`${count} x ${currencySymbol}${denom}`);
      }
    });
    
    if (noteParts.length > 0) {
      text += `   • Notes: ${noteParts.join(', ')}\n`;
    } else {
      text += `   • Notes: None\n`;
    }
    if (f.notes) {
      text += `   • Remarks: ${f.notes}\n`;
    }
  });

  return text;
}

/**
 * Get sample data for quick start
 */
export function getSampleFunctionaries(): Functionary[] {
  return [
    { id: '1', name: 'Arjun Sharma', amount: 12500, pensions: 1, notes: 'Prefers 500s' },
    { id: '2', name: 'Priya Patel', amount: 8400, pensions: 2, notes: 'Requires clean bills for temple' },
    { id: '3', name: 'Rajesh Kumar', amount: 15000, pensions: 1, notes: 'Needs small change (10s, 20s)' },
    { id: '4', name: 'Ananya Rao', amount: 6200, pensions: 3 },
    { id: '5', name: 'Vikram Singh', amount: 11000, pensions: 1, notes: 'Include at least one 100' },
    { id: '6', name: 'Sneha Reddy', amount: 9500, pensions: 1 },
    { id: '7', name: 'Amit Verma', amount: 14300, pensions: 2 },
    { id: '8', name: 'Kiran Nair', amount: 5500, pensions: 1 },
    { id: '9', name: 'Deepa Joshi', amount: 10800, pensions: 1, notes: 'Collects on Monday' },
    { id: '10', name: 'Sanjay Gupta', amount: 13200, pensions: 2 },
    { id: '11', name: 'Neha Das', amount: 7800, pensions: 1 },
    { id: '12', name: 'Rohan Mehta', amount: 11500, pensions: 1 },
    { id: '13', name: 'Kavitha Swamy', amount: 9000, pensions: 1 },
    { id: '14', name: 'Manoj Pillai', amount: 12000, pensions: 2, notes: 'Split 50/50 in two envelopes' },
    { id: '15', name: 'Sunita Sen', amount: 6800, pensions: 1 },
  ];
}

export function getSampleStock(code: string): DenominationStock {
  if (code === 'INR') {
    return {
      500: 200,
      200: 100,
      100: 150,
      50: 100,
      20: 200,
      10: 300,
      5: 500,
    };
  }
  if (code === 'USD') {
    return {
      100: 10,
      50: 20,
      20: 50,
      10: 100,
      5: 100,
    };
  }
  return {
    500: 5,
    200: 10,
    100: 20,
    50: 40,
    20: 50,
    10: 100,
    5: 200,
  };
}

export function formatDateDDMMYYYY(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

