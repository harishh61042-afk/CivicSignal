import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard, CurrentUser, Roles, RolesGuard, SessionUser } from '../common';
import { AdminService } from './admin.service';
import { CreateDepartmentDto, CreateWorkerDto, UpdateCategoryDto, UpdateWorkerDto } from './admin.dto';

@ApiTags('administration')
@Controller('admin')
@UseGuards(AccessTokenGuard,RolesGuard)
@Roles('administrator')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('workers') workers() { return this.admin.workers(); }
  @Post('workers') createWorker(@CurrentUser() user: SessionUser,@Body() dto: CreateWorkerDto) { return this.admin.createWorker(user,dto); }
  @Patch('workers/:id') updateWorker(@CurrentUser() user: SessionUser,@Param('id',ParseUUIDPipe) id: string,@Body() dto: UpdateWorkerDto) { return this.admin.updateWorker(user,id,dto); }

  @Get('departments') departments() { return this.admin.departments(); }
  @Post('departments') createDepartment(@CurrentUser() user: SessionUser,@Body() dto: CreateDepartmentDto) { return this.admin.createDepartment(user,dto); }
  @Get('categories') categories() { return this.admin.categories(); }
  @Patch('categories/:key') updateCategory(@CurrentUser() user: SessionUser,@Param('key') key: string,@Body() dto: UpdateCategoryDto) { return this.admin.updateCategory(user,key,dto); }

  @Get('duplicates') duplicates(@Query('decision') decision?: string) { return this.admin.duplicateQueue(decision); }
  @Get('audit-logs') audit(@Query('page') page?: string,@Query('limit') limit?: string) { return this.admin.auditLogs(Number(page ?? 1),Number(limit ?? 50)); }
}
