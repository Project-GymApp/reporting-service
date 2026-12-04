import { randomUUID } from 'node:crypto';
import type { RunningService } from './service';
import { ALL_PERMS } from './tokens';

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const daysAhead = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

/**
 * A gym in the stand-ins, with an owner's session (every permission this
 * service checks) and a known world, all of it this month:
 *
 * - branches Norte and Sur; clients Ana and Beto (Norte), Caro (Sur) active, Dani (Sur) inactive
 * - memberships: Ana ends in 3 days, Caro in 5 (both enrollments), Beto in 20 (a renewal),
 *   Dani's expired a minute ago
 * - payments: Ana 170000 Efectivo (Norte), Beto 120000 Nequi (Norte), Caro 200000 Efectivo (Sur)
 * - enrollments: Ana (Norte), Caro (Sur); three activity entries
 */
export class Gym {
  readonly tenantId = randomUUID();
  readonly staffId = randomUUID();
  token = '';
  norte = '';
  sur = '';
  ids: Record<'ana' | 'beto' | 'caro' | 'dani', string> = { ana: '', beto: '', caro: '', dani: '' };

  private constructor(readonly service: RunningService) {}

  static async open(service: RunningService, perms: string[] = ALL_PERMS): Promise<Gym> {
    const gym = new Gym(service);
    gym.token = await service.issuer.session(gym.tenantId, perms, gym.staffId);
    const s = service.sources;
    s.staff.set(gym.staffId, { tenantId: gym.tenantId, displayName: 'Laura Recepción' });
    gym.norte = s.branch(gym.tenantId, 'Sede Norte');
    gym.sur = s.branch(gym.tenantId, 'Sede Sur');
    gym.ids = {
      ana: s.client(gym.tenantId, 'Ana Ruiz', gym.norte),
      beto: s.client(gym.tenantId, 'Beto Gil', gym.norte),
      caro: s.client(gym.tenantId, 'Caro Paz', gym.sur),
      dani: s.client(gym.tenantId, 'Dani Sol', gym.sur, 'INACTIVE'),
    };
    const t = gym.tenantId;
    const m = (clientId: string, planName: string, origin: 'ENROLLMENT' | 'RENEWAL', endsAt: string, status: 'ACTIVE' | 'EXPIRED', branch: string) =>
      s.memberships.push({ tenantId: t, membershipId: randomUUID(), clientId, planName, origin, startsAt: minutesAgo(2), endsAt, status, soldAtBranchId: branch });
    m(gym.ids.ana, 'Mensual Full', 'ENROLLMENT', daysAhead(3), 'ACTIVE', gym.norte);
    m(gym.ids.caro, 'Trimestral', 'ENROLLMENT', daysAhead(5), 'ACTIVE', gym.sur);
    m(gym.ids.beto, 'Mensual Full', 'RENEWAL', daysAhead(20), 'ACTIVE', gym.norte);
    m(gym.ids.dani, 'Mensual Full', 'RENEWAL', minutesAgo(1), 'EXPIRED', gym.sur);
    const p = (clientId: string, amount: number, method: string, branch: string, n: number) =>
      s.payments.push({ tenantId: t, paymentId: randomUUID(), clientId, amount, currency: 'COP', paidAt: minutesAgo(10 - n), paymentMethodName: method, branchId: branch, receivedByStaffId: gym.staffId, receiptNumber: n });
    p(gym.ids.ana, 170000, 'Efectivo', gym.norte, 1);
    p(gym.ids.beto, 120000, 'Nequi', gym.norte, 2);
    p(gym.ids.caro, 200000, 'Efectivo', gym.sur, 3);
    s.enrollments.push({ tenantId: t, enrollmentId: randomUUID(), clientId: gym.ids.ana, branchId: gym.norte, enrolledAt: minutesAgo(3) });
    s.enrollments.push({ tenantId: t, enrollmentId: randomUUID(), clientId: gym.ids.caro, branchId: gym.sur, enrolledAt: minutesAgo(3) });
    s.activity.set(t, [1, 2, 3].map((n) => ({ id: randomUUID(), action: 'billing.payment.registered', actorType: 'STAFF' as const, staffId: gym.staffId,
      description: `Pago registrado (${n})`, occurredAt: minutesAgo(n) })));
    return gym;
  }

  async as(perms: string[]): Promise<Gym> {
    const other = Object.create(this) as Gym;
    other.token = await this.service.issuer.session(this.tenantId, perms, this.staffId);
    return other;
  }

  call(method: string, path: string, body?: unknown) {
    return this.service.call(method, path, this.token, body);
  }
}
