import type { SimulationState } from '../../data/schema/data_contract';

// Mulberry32 确定性伪随机数（状态随 SimulationState 持久化，视图读取不消耗随机流）
export function random(state: Pick<SimulationState, 'rngState'>): number {
  let t = (state.rngState = (state.rngState + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function mulberry32(seed: number): () => number {
  const cursor = { rngState: seed >>> 0 };
  return () => random(cursor);
}

export const streamNames = ['economy','events','cadres','enemy','reports','international','obligations','consolidation'] as const;
export type StreamName = typeof streamNames[number];
export type RandomStreams = Record<StreamName,number>;
declare module '../../data/schema/data_contract' {
  interface SimulationState { randomStreams?: RandomStreams; causalHistory?: import('../../data/schema/data_contract').CausalRecord[] }
  interface PostGameDebrief { causalHistory?: import('../../data/schema/data_contract').CausalRecord[] }
}
export function createRandomStreams(seed:number):RandomStreams {
  return Object.fromEntries(streamNames.map((id,i) => {
    let x = (seed + Math.imul(i+1,0x9e3779b9)) >>> 0;
    x = Math.imul(x ^ x >>> 16,0x7feb352d); x = Math.imul(x ^ x >>> 15,0x846ca68b);
    return [id,(x ^ x >>> 16) >>> 0];
  })) as RandomStreams;
}
export function draw(s:SimulationState, channel:StreamName) {
  const streams = s.randomStreams ??= createRandomStreams(s.rngState);
  const cursor = {rngState:streams[channel]}, value = random(cursor);
  streams[channel] = cursor.rngState;
  return value;
}
