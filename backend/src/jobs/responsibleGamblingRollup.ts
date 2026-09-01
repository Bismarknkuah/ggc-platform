import 'dotenv/config';
import { query, pool } from '../config/db';
import { evaluatePlayerBehavior } from '../modules/ai/responsibleGambling';

/**
 * Runs nightly, after nightlyRollup.ts. Builds player_daily_activity from
 * yesterday's raw transactions, then evaluates every player who was active
 * for responsible-gambling signals.
 *
 * Session detection: a simple gap-based heuristic — transactions from the
 * same player more than 30 minutes apart start a new "session"; the
 * longest run of transactions with no such gap is that day's longest
 * session. This runs in application code (not SQL window functions) for
 * readability; at very large scale, port the gap logic into a single SQL
 * window-function pass instead of looping per player.
 */
async function run() {
  console.log('Rolling up player daily activity...');

  const txnsRes = await query(
    `SELECT player_ref_hash, operator_id, txn_type, stake_pesewas, payout_pesewas, occurred_at
     FROM gaming_transactions
     WHERE occurred_at::date = current_date - 1 AND player_ref_hash IS NOT NULL
     ORDER BY player_ref_hash, occurred_at`
  );

  const byPlayer = new Map<string, typeof txnsRes.rows>();
  for (const row of txnsRes.rows) {
    if (!byPlayer.has(row.player_ref_hash)) byPlayer.set(row.player_ref_hash, []);
    byPlayer.get(row.player_ref_hash)!.push(row);
  }

  const activityDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  for (const [playerRefHash, txns] of byPlayer) {
    let totalStake = 0, totalPayout = 0, depositCount = 0, depositTotal = 0;
    const operatorsSeen = new Set<string>();

    let sessionCount = 0, longestSessionMinutes = 0;
    let sessionStart: Date | null = null, lastTxnTime: Date | null = null;

    for (const t of txns) {
      totalStake += Number(t.stake_pesewas || 0);
      totalPayout += Number(t.payout_pesewas || 0);
      operatorsSeen.add(t.operator_id);
      if (t.txn_type === 'deposit') {
        depositCount += 1;
        depositTotal += Number(t.stake_pesewas || 0);
      }

      const ts = new Date(t.occurred_at);
      if (!sessionStart) {
        sessionStart = ts;
        sessionCount = 1;
      } else if (lastTxnTime && (ts.getTime() - lastTxnTime.getTime()) / 60000 > 30) {
        // gap > 30 min → new session; close out the previous one
        const durMin = (lastTxnTime.getTime() - sessionStart.getTime()) / 60000;
        longestSessionMinutes = Math.max(longestSessionMinutes, durMin);
        sessionStart = ts;
        sessionCount += 1;
      }
      lastTxnTime = ts;
    }
    if (sessionStart && lastTxnTime) {
      const durMin = (lastTxnTime.getTime() - sessionStart.getTime()) / 60000;
      longestSessionMinutes = Math.max(longestSessionMinutes, durMin);
    }

    await query(
      `INSERT INTO player_daily_activity
        (player_ref_hash, activity_date, total_stake_pesewas, total_payout_pesewas, net_loss_pesewas,
         deposit_count, deposit_total_pesewas, session_count, longest_session_minutes, distinct_operators)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (player_ref_hash, activity_date) DO UPDATE SET
         total_stake_pesewas=$3, total_payout_pesewas=$4, net_loss_pesewas=$5,
         deposit_count=$6, deposit_total_pesewas=$7, session_count=$8,
         longest_session_minutes=$9, distinct_operators=$10`,
      [playerRefHash, activityDate, totalStake, totalPayout, totalStake - totalPayout,
       depositCount, depositTotal, sessionCount, Math.round(longestSessionMinutes), operatorsSeen.size]
    );

    await evaluatePlayerBehavior(playerRefHash, activityDate);
  }

  console.log(`Responsible gambling evaluation complete for ${byPlayer.size} active players.`);
  await pool.end();
}

run().catch((err) => {
  console.error('Responsible gambling rollup failed', err);
  process.exit(1);
});
