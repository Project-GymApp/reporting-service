import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { type AuthenticatedRequest } from '../common/interfaces/session.interface';
import { Authenticated } from '../common/decorators/authenticated.decorator';
import { ExportListDto } from './dto/export-list.dto';
import { ExportRequestDto } from './dto/export-request.dto';
import { ExportsService } from './exports.service';

const TYPES = { XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', PDF: 'application/pdf' } as const;

/** The staff's exports: request, list, status and download. */
@Controller('api/v1/exports')
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Post()
  @HttpCode(202)
  @Authenticated()
  request(@Body() dto: ExportRequestDto, @Req() req: AuthenticatedRequest) {
    return this.exportsService.request(req.auth, dto);
  }

  @Get()
  @Authenticated()
  list(@Query() q: ExportListDto, @Req() req: AuthenticatedRequest) {
    return this.exportsService.list(req.auth, q);
  }

  @Get(':id')
  @Authenticated()
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.exportsService.get(req.auth, id);
  }

  @Get(':id/file')
  @Authenticated()
  async file(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Res() res: Response) {
    const f = await this.exportsService.file(req.auth, id);
    res
      .status(200)
      .set({ 'Content-Type': TYPES[f.format], 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store' })
      .send(f.file);
  }
}
