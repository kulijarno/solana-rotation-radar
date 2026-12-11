const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

async function call(method, params = []) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`solana rpc ${method} -> ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`solana rpc ${method}: ${body.error.message}`);
  return body.result;
}

export async function solanaOnchain() {
  const [epoch, supply, perf, votes] = await Promise.all([
    call('getEpochInfo'),
    call('getSupply', [{ excludeNonCirculatingAccountsList: true }]),
    call('getRecentPerformanceSamples', [30]),
    call('getVoteAccounts'),
  ]);
  const samples = perf.filter((s) => s.numTransactions > 0);
  const tps = samples.length
    ? samples.reduce((a, s) => a + s.numTransactions / s.samplePeriodSecs, 0) / samples.length
    : null;
  const voteTotal = votes.current.length + votes.delinquent.length;
  return {
    rpc: RPC,
    fetchedAt: new Date().toISOString(),
    epoch: epoch.epoch,
    slot: epoch.absoluteSlot,
    epochProgressPct: Number(((epoch.slotIndex / epoch.slotsInEpoch) * 100).toFixed(2)),
    slotsInEpoch: epoch.slotsInEpoch,
    blockHeight: epoch.blockHeight,
    transactionCount: epoch.transactionCount,
    totalSol: supply.value.total / 1e9,
    circulatingSol: supply.value.circulating / 1e9,
    nonCirculatingSol: supply.value.nonCirculating / 1e9,
    tps: tps ? Number(tps.toFixed(1)) : null,
    validatorsActive: votes.current.length,
    validatorsDelinquent: votes.delinquent.length,
    validatorsTotal: voteTotal,
    activeStakeSol: votes.current.reduce((a, v) => a + v.activatedStake, 0) / 1e9,
  };
}
