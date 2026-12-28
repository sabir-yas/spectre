/** Simulated wall clock. Matches api/sim/engine.py: 2 s per tick from 08:57. */
export const simTime = (tick: number) => new Date(Date.UTC(2000, 0, 1, 8, 57, tick * 2)).toISOString().slice(11, 19);
