import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard, CurrentUser, Roles, RolesGuard, SessionUser } from '../common';
import { DeletionRequestDto, DeletionReviewDto } from './privacy.dto';
import { PrivacyService } from './privacy.service';

@ApiTags('privacy')
@Controller('privacy')
@UseGuards(AccessTokenGuard)
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Post('deletion-requests') @Roles('citizen') @UseGuards(RolesGuard)
  request(@CurrentUser() user: SessionUser,@Body() dto: DeletionRequestDto) { return this.privacy.request(user,dto.reason); }

  @Get('deletion-requests') @Roles('citizen') @UseGuards(RolesGuard)
  status(@CurrentUser() user: SessionUser) { return this.privacy.requestStatus(user); }

  @Get('admin/deletion-requests') @Roles('administrator') @UseGuards(RolesGuard)
  requests() { return this.privacy.requests(); }

  @Patch('admin/deletion-requests/:id') @Roles('administrator') @UseGuards(RolesGuard)
  review(@CurrentUser() user: SessionUser,@Param('id',ParseUUIDPipe) id: string,@Body() dto: DeletionReviewDto) {
    if (!dto || !['approve','reject'].includes(dto.decision) || typeof dto.reason !== 'string') throw new BadRequestException('A valid decision and a review reason are required.');
    return this.privacy.review(user,id,dto.decision,dto.reason);
  }
}
