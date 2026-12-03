// src/admin/admin.controller.ts
import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { AdminService } from './admin.service';
import { UpdateUserRolesDto } from './dto/update-user-roles.dto';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { AuthenticatedGuard } from 'src/auth/guards/authenticated.guard';
import { RoleEnum } from 'src/role/entities/role.enum';
import { TicketService } from 'src/ticket/ticket.service';

/** Admin routes under /api/admin. The whole controller is ADMIN-only. */
@UseGuards(AuthenticatedGuard, RolesGuard)
@Roles(RoleEnum.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(
    // Statistics and user management.
    private readonly adminService: AdminService,
    // Used for the SLA report.
    private readonly tickets: TicketService
  ) {}

  // === USERS + ROLES ===
  /** GET /admin/users: every user with roles and ticket count. */
  @Get('users')
  getUsers() {
    return this.adminService.getUsersWithTicketCounts();
  }

  /** PATCH /admin/users/:id/roles: replace the user's roles with `dto.roles`. */
  @Patch('users/:id/roles')
  updateUserRoles(
    @Param('id') id: string,
    @Body() dto: UpdateUserRolesDto,
  ) {
    return this.adminService.updateUserRoles(id, dto.roles);
  }

  // === STATS ===
  /** GET /admin/stats/year?year=: tickets created per month (defaults to the current year). */
  @Get('stats/year')
  getYearStats(@Query('year') yearQ?: string) {
    // Requested year, or the current one.
    const year = yearQ ? parseInt(yearQ, 10) : new Date().getFullYear();
    return this.adminService.getYearStats(year);
  }
  /** GET /admin/sla?year=&days=: response/resolve-time statistics for the year (default: this year, 3-day target). */
  @Get('sla')
  async getSla(
    @Query('year') yearStr?: string,
    @Query('days') daysStr?: string,
  ) {
    const now = new Date();
    // Requested year, or the current one.
    const year = yearStr ? Number(yearStr) : now.getFullYear();
    // Target number of days for "resolved on time".
    const days = daysStr ? Number(daysStr) : 3; // default 3 days

    return this.tickets.getSlaMetricsForYear(year, days);
  }
  /** GET /admin/stats/month?year=&month=: ticket counts by status for one month (default: current month). */
  @Get('stats/month')
  getMonthStats(
    @Query('year') yearQ?: string,
    @Query('month') monthQ?: string,
  ) {
    const now = new Date();
    // Requested year, or the current one.
    const year = yearQ ? parseInt(yearQ, 10) : now.getFullYear();
    // Requested month (1-12), or the current one.
    const month = monthQ ? parseInt(monthQ, 10) : now.getMonth() + 1;
    return this.adminService.getMonthStatusStats(year, month);
  }
  /** GET /admin/stats/agents-range?from=&to=: per-agent performance (dates as YYYY-MM-DD). */
  @Get('stats/agents-range')
  getAgentStatsRange(
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.adminService.getAgentStatusStatsForRange(from, to);
  }

  /** GET /admin/stats/ratings?from=&to=: rating distribution for the range. */
  @Get('stats/ratings')
  getRatingStats(
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.adminService.getRatingStatsForRange(from, to);
  }

  /** GET /admin/stats/status-range?from=&to=: OPEN / IN_PROGRESS / RESOLVED counts for the range. */
  @Get('stats/status-range')
  getStatusStatsForRange(
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.adminService.getStatusStatsForRange(from, to);
  }

  /** GET /admin/stats-range?from=&to=: overall summary (totals, averages, SLA %, ratings) for the range. */
   @Get('stats-range')
  @Roles(RoleEnum.ADMIN)
  getStatsForRange(
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    // optional: you can also accept targetDays from query
    return this.adminService.getStatsForRange(from, to, 3);
  }
}
