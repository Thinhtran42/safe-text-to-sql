import { simpleRoute } from '../stage3-orchestrator/orchestrator.mjs';
const r = simpleRoute('Hôm nay tổng doanh thu bao nhiêu?');
if (r.mode !== 'simple_single_worker') throw new Error('Route check failed');
console.log('[PASS] M01 parallel session 2 test verified:', r.mode);
