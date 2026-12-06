import { Controller, Get, Query, Req } from '@nestjs/common';
import { type AuthenticatedRequest, Authenticated } from '../security/session.guard';
import { DashboardService } from './dashboard.service';
import { DashboardQueryDto } from './dto/dashboard-query.dto';

@Controller('api/v1/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @Authenticated()
  get(@Query() q: DashboardQueryDto, @Req() req: AuthenticatedRequest) {
    return this.dashboard.dashboard(req.auth, q);
  }
}
