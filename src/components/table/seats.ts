import type { Seat } from '../../engine/types';

const RELATIVE_NAMES = ['あなた', '下家', '対面', '上家'] as const;

/** viewer から見た席の呼び名 */
export const seatName = (seat: Seat, viewer: Seat): string => RELATIVE_NAMES[(seat - viewer + 4) % 4];

/** viewer から反時計回りに offset だけ進んだ席 */
export const seatAt = (viewer: Seat, offset: number): Seat => ((viewer + offset) % 4) as Seat;
