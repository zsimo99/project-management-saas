import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { DashboardService } from './dashboard.service.js';
import { ActivityQueryDto } from './dto/activity-query.dto.js';
import { SearchQueryDto } from './dto/search-query.dto.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@UseGuards(AuthGuard)
@Controller()
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  /**
   * GET /dashboard
   * Returns workspace summary, user's assigned tasks, and latest 10 activity records.
   */
  @Get('dashboard')
  getDashboard(@CurrentUser('id') userId: string) {
    return this.dashboardService.getDashboard(userId);
  }

  /**
   * GET /dashboard/activity?skip=0&take=10
   * Returns paginated recent activity entries across accessible projects.
   */
  @Get('dashboard/activity')
  getActivityPage(
    @CurrentUser('id') userId: string,
    @Query() query: ActivityQueryDto,
  ) {
    return this.dashboardService.getRecentActivityPage(
      userId,
      query.skip ?? 0,
      query.take ?? 10,
    );
  }

  /**
   * GET /search?q=...
   * Searches accessible projects and tasks (or returns recent items when query is empty).
   */
  @Get('search')
  search(
    @CurrentUser('id') userId: string,
    @Query() query: SearchQueryDto,
  ) {
    return this.dashboardService.search(userId, query.q);
  }
}

