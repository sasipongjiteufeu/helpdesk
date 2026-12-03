// src/admin/admin.service.ts
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { User } from 'src/user/entities/user.entity';
import { Ticket, TicketStatus } from 'src/ticket/entities/ticket.entity';
import { Role } from 'src/role/entities/role.entity';
import { RoleEnum } from 'src/role/entities/role.enum';
import { AppCacheService } from 'src/cache/app-cache.service';
import { TicketRating } from 'src/ticket/entities/ticket-rating.entity';

/** Dashboard summary numbers for a date range. */
export interface AdminRangeStats {
  // The requested range as ISO date-times (start of first day to end of last day).
  range: { from: string; to: string };
  // Tickets created in the range.
  totalTickets: number;
  // Of those, how many are still OPEN.
  openTickets: number;
  // Of those, how many are IN_PROGRESS.
  inProgressTickets: number;
  // Tickets that were RESOLVED in the range (regardless of when created).
  resolvedTickets: number;
  // Average seconds from creation to first IN_PROGRESS (null if no data).
  avgTimeToFirstActionSeconds: number | null;
  // Average seconds from creation to resolution (null if no data).
  avgTimeToResolveSeconds: number | null;
  // Resolved tickets that met the target number of days.
  resolvedWithinTargetCount: number;
  // Same as a percentage with one decimal.
  resolvedWithinTargetPercent: number;
  // Ratings submitted in the range.
  ratedTickets: number;
  // Resolved tickets (in range) that have no rating yet.
  unratedResolvedTickets: number;
  // Average star rating of those ratings (null if none).
  avgRating: number | null;
}

/** Rating chart data. */
export interface AdminRatingDistributionStats {
  // Average stars (null if no ratings).
  averageRating: number | null;
  // Number of ratings counted.
  totalRated: number;
  // How many ratings each star value (1-5) received.
  distribution: Array<{ rating: number; count: number }>;
}

/** One agent's row in the performance table. */
export interface AdminAgentStatsRow {
  agentId: string;
  email: string;
  name: string | null;
  // Tickets currently IN_PROGRESS assigned to the agent.
  inProgress: number;
  // Tickets the agent resolved in the range.
  resolved: number;
  // Average seconds to resolve those tickets (null if none).
  avgResolveSeconds: number | null;
  // Average rating of those tickets (null if none rated).
  avgRating: number | null;
}

/** Response of the agent performance endpoint. */
export interface AdminAgentStatsResponse {
  agents: AdminAgentStatsRow[];
}

/**
 * Admin-only data: dashboard statistics (cached for 1-3 minutes) and user/role management.
 */
@Injectable()
export class AdminService {
  constructor(
    // User table.
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
    // Ticket table.
    @InjectRepository(Ticket) private readonly ticketsRepo: Repository<Ticket>,
    // Role table.
    @InjectRepository(Role) private readonly rolesRepo: Repository<Role>,
    // Rating table.
    @InjectRepository(TicketRating) private readonly ratingsRepo: Repository<TicketRating>,
    // In-memory cache for statistics.
    private readonly cache: AppCacheService,
  ) {}

  /**
   * Effective close time for reporting.
   * Older RESOLVED tickets may have null resolvedAt — fall back to updatedAt.
   */
  private effectiveResolvedAtExpr = 'COALESCE(t.resolvedAt, t.updatedAt)';

  /**
   * Validates two YYYY-MM-DD strings and turns them into a full-day range:
   * `fromStart` = 00:00:00.000 of the first day, `toEnd` = 23:59:59.999 of the last day.
   * Throws 400 if a date is missing/invalid or `from` is after `to`.
   */
  private parseDateRange(fromStr: string, toStr: string) {
    if (!fromStr || !toStr) {
      throw new BadRequestException('from and to are required (YYYY-MM-DD)');
    }

    // Parsed input dates.
    const from = new Date(fromStr);
    const to = new Date(toStr);

    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new BadRequestException('Invalid date format, use YYYY-MM-DD');
    }
    if (from > to) {
      throw new BadRequestException('"from" must be before "to"');
    }

    // Start of the first day.
    const fromStart = new Date(from);
    fromStart.setHours(0, 0, 0, 0);
    // End of the last day.
    const toEnd = new Date(to);
    toEnd.setHours(23, 59, 59, 999);

    return { fromStart, toEnd };
  }

  /** Zero-filled stats returned when there are no tickets in the range. */
  private emptyRangeStats(fromStart: Date, toEnd: Date): AdminRangeStats {
    return {
      range: { from: fromStart.toISOString(), to: toEnd.toISOString() },
      totalTickets: 0,
      openTickets: 0,
      inProgressTickets: 0,
      resolvedTickets: 0,
      avgTimeToFirstActionSeconds: null,
      avgTimeToResolveSeconds: null,
      resolvedWithinTargetCount: 0,
      resolvedWithinTargetPercent: 0,
      ratedTickets: 0,
      unratedResolvedTickets: 0,
      avgRating: null,
    };
  }

  /**
   * Range summary:
   * - total/open/in_progress: tickets created in range (current status)
   * - resolvedTickets & SLA: tickets closed in range (resolvedAt in range)
   */
  async getStatsForRange(fromStr: string, toStr: string, targetDays = 3): Promise<AdminRangeStats> {
    // `targetDays` = how many days count as "on time" for the SLA percentage (default 3).
    const { fromStart, toEnd } = this.parseDateRange(fromStr, toStr);
    // Cache entry name for this range/target (cached for 60 seconds).
    const cacheKey = `admin:stats:range:v2:${fromStr}:${toStr}:target=${targetDays}`;

    return this.cache.remember(cacheKey, 60, async () => {
      // Tickets created in the range.
      const createdInRange = await this.ticketsRepo.find({
        where: { createdAt: Between(fromStart, toEnd) },
        order: { createdAt: 'ASC' },
      });

      // Tickets resolved in the range (falls back to updatedAt when resolvedAt is missing).
      const resolvedInRange = await this.ticketsRepo
        .createQueryBuilder('t')
        .where('t.status = :resolved', { resolved: TicketStatus.RESOLVED })
        .andWhere(`${this.effectiveResolvedAtExpr} >= :from`, { from: fromStart })
        .andWhere(`${this.effectiveResolvedAtExpr} <= :to`, { to: toEnd })
        .getMany();

      if (!createdInRange.length && !resolvedInRange.length) {
        return this.emptyRangeStats(fromStart, toEnd);
      }

      // Counters for the created-in-range tickets.
      let openTickets = 0;
      let inProgressTickets = 0;

      for (const ticket of createdInRange) {
        if (ticket.status === TicketStatus.OPEN) openTickets++;
        if (ticket.status === TicketStatus.IN_PROGRESS) inProgressTickets++;
      }

      // Number of tickets resolved in the range.
      const resolvedTickets = resolvedInRange.length;

      // Running totals (in milliseconds) and counts used to compute the averages below.
      let sumFirstAction = 0;
      let countFirstAction = 0;
      let sumResolve = 0;
      let countResolve = 0;
      // How many resolved tickets finished within the target.
      let resolvedWithinTarget = 0;
      // Target duration in milliseconds.
      const targetMs = targetDays * 24 * 60 * 60 * 1000;

      for (const ticket of createdInRange) {
        if (ticket.firstInProgressAt && ticket.createdAt) {
          sumFirstAction += ticket.firstInProgressAt.getTime() - ticket.createdAt.getTime();
          countFirstAction++;
        }
      }

      for (const ticket of resolvedInRange) {
        const createdAt = ticket.createdAt;
        // Resolve time, falling back to the last update for old tickets.
        const resolvedAt = ticket.resolvedAt ?? ticket.updatedAt;

        if (createdAt && resolvedAt) {
          // Time taken to resolve, in milliseconds.
          const diff = resolvedAt.getTime() - createdAt.getTime();
          sumResolve += diff;
          countResolve++;
          if (diff <= targetMs) {
            resolvedWithinTarget++;
          }
        }
      }

      // Average seconds to first action (null if no data).
      const avgFirst =
        countFirstAction > 0 ? Math.round(sumFirstAction / 1000 / countFirstAction) : null;
      // Average seconds to resolve (null if no data).
      const avgResolve =
        countResolve > 0 ? Math.round(sumResolve / 1000 / countResolve) : null;

      // Percent resolved within the target, rounded to one decimal.
      const resolvedWithinTargetPercent =
        resolvedTickets > 0
          ? Math.round((resolvedWithinTarget / resolvedTickets) * 1000) / 10
          : 0;

      // Ratings submitted within the selected date range (rating.createdAt).
      // Count and average of ratings given inside the range.
      const ratingSummary = await this.ratingsRepo
        .createQueryBuilder('rating')
        .select('COUNT(*)', 'ratedTickets')
        .addSelect('AVG(rating.rating)', 'avgRating')
        .where('rating.createdAt >= :from AND rating.createdAt <= :to', {
          from: fromStart,
          to: toEnd,
        })
        .getRawOne<{ ratedTickets: string | null; avgRating: string | null }>();

      // Number of ratings in the range.
      const ratedTickets = ratingSummary?.ratedTickets
        ? Number(ratingSummary.ratedTickets)
        : 0;
      // Average star rating, rounded to one decimal.
      const avgRating = ratingSummary?.avgRating
        ? Math.round(Number(ratingSummary.avgRating) * 10) / 10
        : null;

      // Resolved in range but never rated (regardless of when rating would be given).
      // Starts as "all resolved" and is reduced by the ones that have ratings.
      let unratedResolvedTickets = resolvedTickets;
      if (resolvedTickets > 0) {
        // Ids of the resolved tickets.
        const resolvedTicketIds = resolvedInRange.map((t) => t.id);
        // How many of them have a rating.
        const ratedAmongResolved = await this.ratingsRepo
          .createQueryBuilder('rating')
          .innerJoin('rating.ticket', 'ticket')
          .where('ticket.id IN (:...ticketIds)', { ticketIds: resolvedTicketIds })
          .getCount();
        unratedResolvedTickets = Math.max(0, resolvedTickets - ratedAmongResolved);
      }

      return {
        range: { from: fromStart.toISOString(), to: toEnd.toISOString() },
        totalTickets: createdInRange.length,
        openTickets,
        inProgressTickets,
        resolvedTickets,
        avgTimeToFirstActionSeconds: avgFirst,
        avgTimeToResolveSeconds: avgResolve,
        resolvedWithinTargetCount: resolvedWithinTarget,
        resolvedWithinTargetPercent,
        ratedTickets,
        unratedResolvedTickets,
        avgRating,
      };
    });
  }

  /**
   * Rating distribution for dashboard.
   * Filters by rating.createdAt — counts ratings submitted in the selected range.
   */
  async getRatingStatsForRange(fromStr: string, toStr: string): Promise<AdminRatingDistributionStats> {
    const { fromStart, toEnd } = this.parseDateRange(fromStr, toStr);
    // Cache entry name (cached for 60 seconds).
    const cacheKey = `admin:stats:ratings:v2:${fromStr}:${toStr}`;

    return this.cache.remember(cacheKey, 60, async () => {
      // Five buckets (1-5 stars), all starting at zero.
      const distribution = Array.from({ length: 5 }, (_, index) => ({
        rating: index + 1,
        count: 0,
      }));

      // One row per star value that has ratings: { ratingValue, count }.
      const rows = await this.ratingsRepo
        .createQueryBuilder('rating')
        .select('rating.rating', 'ratingValue')
        .addSelect('COUNT(*)', 'count')
        .where('rating.createdAt >= :from AND rating.createdAt <= :to', {
          from: fromStart,
          to: toEnd,
        })
        .groupBy('rating.rating')
        .getRawMany<{ ratingValue: string; count: string }>();

      // Totals used for the average.
      let totalRated = 0;
      let sumRating = 0;

      for (const row of rows) {
        // Star value of this row.
        const value = Number(row.ratingValue);
        // How many ratings have that value.
        const count = Number(row.count) || 0;
        if (value >= 1 && value <= 5) {
          distribution[value - 1].count = count;
          totalRated += count;
          sumRating += value * count;
        }
      }

      return {
        averageRating: totalRated > 0 ? Math.round((sumRating / totalRated) * 10) / 10 : null,
        totalRated,
        distribution,
      };
    });
  }

  /** Lists every user with their roles and how many tickets they created (for the role-assignment page). */
  async getUsersWithTicketCounts() {
    // All users, and all tickets with their creators.
    const [users, tickets] = await Promise.all([
      this.usersRepo.find({ relations: ['roles'] }),
      this.ticketsRepo.find({ relations: ['createdBy'] }),
    ]);

    // userId -> number of tickets created.
    const counts = new Map<string, number>();
    for (const t of tickets) {
      if (!t.createdBy?.id) continue;
      counts.set(t.createdBy.id, (counts.get(t.createdBy.id) ?? 0) + 1);
    }

    return users.map((u) => ({
      id: u.id,
      email: u.email,
      roles: (u.roles ?? []).map((r) => r.name),
      ticketCount: counts.get(u.id) ?? 0,
    }));
  }

  /** REPLACES all of a user's roles with the given list and clears the stats cache. */
  async updateUserRoles(userId: string, roleNames: RoleEnum[]) {
    const user = await this.usersRepo.findOne({ where: { id: userId }, relations: ['roles'] });
    if (!user) throw new NotFoundException('User not found');

    // Role rows for the requested names.
    const roles = await this.rolesRepo.find({
      where: roleNames.map((name) => ({ name })),
    });

    user.roles = roles;
    await this.usersRepo.save(user);
    this.cache.delByPrefix('admin:stats:');

    return {
      id: user.id,
      email: user.email,
      roles: user.roles.map((r) => r.name),
    };
  }

  /** Number of tickets created in each month (1-12) of a year; cached for 3 minutes. */
  async getYearStats(year: number) {
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      throw new BadRequestException('Invalid year');
    }

    // Cache entry name.
    const cacheKey = `admin:stats:year:${year}`;

    return this.cache.remember(cacheKey, 180, async () => {
      // Range [1 Jan, 1 Jan of next year].
      const from = new Date(year, 0, 1);
      const to = new Date(year + 1, 0, 1);

      // Tickets created in that year.
      const tickets = await this.ticketsRepo.find({
        where: { createdAt: Between(from, to) },
      });

      // Twelve buckets, month 1-12, all starting at zero.
      const monthly = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0 }));

      for (const t of tickets) {
        monthly[t.createdAt.getMonth()].count++;
      }

      return { year, monthly };
    });
  }

  /**
   * Per-agent performance for a date range: tickets currently in progress (created in range), tickets
   * resolved in the range, average time to resolve and average rating. Sorted by name/e-mail. Cached 60 s.
   */
  async getAgentStatusStatsForRange(fromStr: string, toStr: string): Promise<AdminAgentStatsResponse> {
    const { fromStart, toEnd } = this.parseDateRange(fromStr, toStr);
    // Cache entry name.
    const cacheKey = `admin:stats:agents-range:${fromStr}:${toStr}`;

    return this.cache.remember(cacheKey, 60, async () => {
      // Assigned tickets that are IN_PROGRESS and were created in the range.
      const inProgressTickets = await this.ticketsRepo
        .createQueryBuilder('t')
        .leftJoinAndSelect('t.assignedTo', 'assignedTo')
        .where('t.status = :status', { status: TicketStatus.IN_PROGRESS })
        .andWhere('assignedTo.id IS NOT NULL')
        .andWhere('t.createdAt >= :from AND t.createdAt <= :to', { from: fromStart, to: toEnd })
        .getMany();

      // Assigned tickets resolved in the range, with their ratings.
      const resolvedTickets = await this.ticketsRepo
        .createQueryBuilder('t')
        .leftJoinAndSelect('t.assignedTo', 'assignedTo')
        .leftJoinAndSelect('t.ratings', 'ratings')
        .where('t.status = :status', { status: TicketStatus.RESOLVED })
        .andWhere('assignedTo.id IS NOT NULL')
        .andWhere(`${this.effectiveResolvedAtExpr} >= :from`, { from: fromStart })
        .andWhere(`${this.effectiveResolvedAtExpr} <= :to`, { to: toEnd })
        .getMany();

      // Running totals kept per agent while looping over the tickets.
      type AgentAccumulator = {
        agentId: string;
        email: string;
        name: string | null;
        inProgress: number;
        resolved: number;
        resolveSecondsSum: number;
        resolveCount: number;
        ratingSum: number;
        ratingCount: number;
      };

      // agentId -> that agent's running totals.
      const stats = new Map<string, AgentAccumulator>();

      // Returns the agent's totals, creating a zeroed entry on first use.
      const ensureAgent = (agent: User) => {
        const existing = stats.get(agent.id);
        if (existing) return existing;

        const next: AgentAccumulator = {
          agentId: agent.id,
          email: agent.email,
          name: agent.name ?? null,
          inProgress: 0,
          resolved: 0,
          resolveSecondsSum: 0,
          resolveCount: 0,
          ratingSum: 0,
          ratingCount: 0,
        };
        stats.set(agent.id, next);
        return next;
      };

      for (const ticket of inProgressTickets) {
        if (!ticket.assignedTo) continue;
        ensureAgent(ticket.assignedTo).inProgress++;
      }

      for (const ticket of resolvedTickets) {
        if (!ticket.assignedTo) continue;
        // This agent's totals.
        const row = ensureAgent(ticket.assignedTo);
        row.resolved++;

        if (ticket.resolvedAt && ticket.createdAt) {
          row.resolveSecondsSum +=
            (ticket.resolvedAt.getTime() - ticket.createdAt.getTime()) / 1000;
          row.resolveCount++;
        }

        // The ticket's rating, if any.
        const rating = ticket.ratings?.[0];
        if (rating?.rating) {
          row.ratingSum += rating.rating;
          row.ratingCount++;
        }
      }

      // Final rows with averages computed, sorted alphabetically.
      const agents = [...stats.values()]
        .map((row) => ({
          agentId: row.agentId,
          email: row.email,
          name: row.name,
          inProgress: row.inProgress,
          resolved: row.resolved,
          avgResolveSeconds:
            row.resolveCount > 0 ? Math.round(row.resolveSecondsSum / row.resolveCount) : null,
          avgRating:
            row.ratingCount > 0
              ? Math.round((row.ratingSum / row.ratingCount) * 10) / 10
              : null,
        }))
        .sort((a, b) => {
          const aKey = (a.name || a.email || '').toLowerCase();
          const bKey = (b.name || b.email || '').toLowerCase();
          return aKey.localeCompare(bKey);
        });

      return { agents };
    });
  }

  /** Number of tickets per status among those created in one month; cached for 3 minutes. */
  async getMonthStatusStats(year: number, month: number) {
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      throw new BadRequestException('Invalid year');
    }
    if (!Number.isFinite(month) || month < 1 || month > 12) {
      throw new BadRequestException('Invalid month');
    }

    // Cache entry name.
    const cacheKey = `admin:stats:month:${year}:${month}`;

    return this.cache.remember(cacheKey, 180, async () => {
      // Range [first day of month, first day of next month].
      const from = new Date(year, month - 1, 1);
      const to = new Date(year, month, 1);

      // Tickets created in that month.
      const tickets = await this.ticketsRepo.find({
        where: { createdAt: Between(from, to) },
      });

      // Counter per status.
      const stats = {
        OPEN: 0,
        IN_PROGRESS: 0,
        RESOLVED: 0,
      };

      for (const t of tickets) {
        if (stats[t.status] !== undefined) {
          stats[t.status]++;
        }
      }

      return stats;
    });
  }

  /** Status counts for a custom date range (used by dashboard pie chart). */
  async getStatusStatsForRange(fromStr: string, toStr: string) {
    const { fromStart, toEnd } = this.parseDateRange(fromStr, toStr);
    // Cache entry name (cached for 60 seconds).
    const cacheKey = `admin:stats:status-range:${fromStr}:${toStr}`;

    return this.cache.remember(cacheKey, 60, async () => {
      // Tickets created in the range.
      const tickets = await this.ticketsRepo.find({
        where: { createdAt: Between(fromStart, toEnd) },
      });

      return {
        OPEN: tickets.filter((t) => t.status === TicketStatus.OPEN).length,
        IN_PROGRESS: tickets.filter((t) => t.status === TicketStatus.IN_PROGRESS).length,
        RESOLVED: tickets.filter((t) => t.status === TicketStatus.RESOLVED).length,
      };
    });
  }
}
