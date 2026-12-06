import type { FIGURES } from '../permissions';

/** A figure a screen or a file shows, each needing its permissions. */
export type Figure = keyof typeof FIGURES;
