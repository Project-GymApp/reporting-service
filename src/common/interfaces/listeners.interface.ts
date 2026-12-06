import type { INestApplication } from '@nestjs/common';

/** The two listeners over one core. */
export interface Listeners {
  readonly application: INestApplication;
  readonly management: INestApplication;
}
