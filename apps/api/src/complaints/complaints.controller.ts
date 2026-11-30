import { Body, Controller, Get, Headers, MessageEvent, Param, ParseUUIDPipe, Patch, Post, Query, Res, Sse, UploadedFile, UploadedFiles, UseGuards, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Observable } from 'rxjs';
import { createReadStream } from 'node:fs';
import { AccessTokenGuard, CurrentUser, Roles, RolesGuard, SessionUser } from '../common';
import { AssignmentDto, CategoryCorrectionDto, ClassifyDto, CreateComplaintDto, EvidenceReviewDto, FeedbackDto, FollowDto, ListComplaintsDto, NearbyComplaintsDto, ProgressDto, PriorityOverrideDto, StatusUpdateDto, VoiceTranscriptionDto } from './complaints.dto';
import { ComplaintsService } from './complaints.service';

@ApiTags('complaints')
@Controller('complaints')
export class ComplaintsController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Get('categories')
  categories() { return this.complaints.categories(); }

  @Get('transcription-status')
  @UseGuards(AccessTokenGuard,RolesGuard)
  @Roles('citizen')
  transcriptionStatus() { return this.complaints.transcriptionStatus(); }

  @Post('transcribe')
  @UseGuards(AccessTokenGuard,RolesGuard)
  @Roles('citizen')
  @UseInterceptors(FileInterceptor('audio',{limits:{fileSize:10*1024*1024}}))
  @Throttle({default:{limit:5,ttl:60_000}})
  transcribe(@Body() dto: VoiceTranscriptionDto,@UploadedFile() file: Express.Multer.File) {
    if(!file)throw new BadRequestException('Record a voice note before requesting transcription.');
    return this.complaints.transcribeVoice(file,dto.language);
  }

  @Post('classify')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('citizen')
  @ApiOperation({ summary: 'Get a semantic category suggestion for a report draft' })
  classify(@Body() dto: ClassifyDto) { return this.complaints.classify(dto.title, dto.description); }

  @Post()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('citizen')
  @UseInterceptors(FilesInterceptor('images', 5, { limits: { fileSize: 10 * 1024 * 1024, files: 5 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Submit a public issue report with photos and coordinates' })
  create(@CurrentUser() user: SessionUser, @Body() dto: CreateComplaintDto, @UploadedFiles() files: Express.Multer.File[], @Headers('idempotency-key') idempotencyKey?: string) {
    if (!files) throw new BadRequestException('Add at least one issue photograph.');
    if (idempotencyKey && (idempotencyKey.length < 16 || idempotencyKey.length > 256)) throw new BadRequestException('Provide an idempotency key between 16 and 256 characters.');
    return this.complaints.create(user, dto, files, idempotencyKey);
  }

  @Get()
  @UseGuards(AccessTokenGuard)
  list(@CurrentUser() user: SessionUser, @Query() query: ListComplaintsDto) { return this.complaints.list(user, query); }

  @Get('summary')
  @UseGuards(AccessTokenGuard)
  summary(@CurrentUser() user: SessionUser) { return this.complaints.summary(user); }

  @Get('nearby')
  @UseGuards(AccessTokenGuard,RolesGuard)
  @Roles('citizen')
  nearby(@CurrentUser() user: SessionUser,@Query() query: NearbyComplaintsDto) { return this.complaints.nearby(user,query); }

  @Get(':id/images/:imageId')
  @UseGuards(AccessTokenGuard)
  async image(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string, @Res() response: Response) {
    const file = await this.complaints.image(user,id,imageId);
    response.type(file.contentType);
    response.setHeader('Cache-Control','private, no-store');
    createReadStream(file.path).on('error', () => response.status(404).end()).pipe(response);
  }

  @Get(':id')
  @UseGuards(AccessTokenGuard)
  get(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) { return this.complaints.get(user,id); }

  @Sse(':id/events')
  @UseGuards(AccessTokenGuard)
  events(@CurrentUser() user: SessionUser,@Param('id',ParseUUIDPipe) id: string):Observable<MessageEvent>{
    return new Observable<MessageEvent>(subscriber=>{
      let previous='';
      const poll=async()=>{
        try{
          const state=await this.complaints.eventSnapshot(user,id);
          const current=JSON.stringify(state);
          if(current!==previous){previous=current;subscriber.next({data:{type:'complaint.changed',...state},id:new Date(state.activityAt).toISOString()});}
        }catch(error){subscriber.error(error);}
      };
      const timer=setInterval(()=>void poll(),5000);
      void poll();
      return()=>clearInterval(timer);
    });
  }

  @Post(':id/status')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('administrator')
  updateStatus(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusUpdateDto) { return this.complaints.updateStatus(user,id,dto); }

  @Post(':id/progress')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('field_worker')
  @UseInterceptors(FilesInterceptor('images', 5, { limits: { fileSize: 10 * 1024 * 1024, files: 5 } }))
  @ApiConsumes('multipart/form-data')
  progress(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProgressDto, @UploadedFiles() files: Express.Multer.File[]) { return this.complaints.updateProgress(user,id,dto,files ?? []); }

  @Post(':id/evidence/:imageId/review')
  @UseGuards(AccessTokenGuard,RolesGuard)
  @Roles('administrator')
  reviewEvidence(@CurrentUser() user: SessionUser,@Param('id',ParseUUIDPipe) id: string,@Param('imageId',ParseUUIDPipe) imageId: string,@Body() dto: EvidenceReviewDto) {
    return this.complaints.reviewEvidence(user,id,imageId,dto.decision,dto.reason);
  }

  @Post(':id/assign')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('administrator')
  assign(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignmentDto) { return this.complaints.assign(user,id,dto); }

  @Post(':id/accept')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('field_worker')
  acceptAssignment(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) { return this.complaints.acceptAssignment(user,id); }

  @Get(':id/assignment-recommendations')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('administrator')
  recommendations(@Param('id', ParseUUIDPipe) id: string) { return this.complaints.workerRecommendations(id); }

  @Patch(':id/priority')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('administrator')
  priority(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PriorityOverrideDto) { return this.complaints.overridePriority(user,id,dto); }

  @Patch(':id/category')
  @UseGuards(AccessTokenGuard,RolesGuard)
  @Roles('administrator')
  category(@CurrentUser() user: SessionUser,@Param('id',ParseUUIDPipe) id: string,@Body() dto: CategoryCorrectionDto) { return this.complaints.correctCategory(user,id,dto.category,dto.reason); }

  @Post(':id/duplicates/:candidateId/review')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('administrator')
  reviewDuplicate(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Param('candidateId', ParseUUIDPipe) candidateId: string, @Body() body: { decision: 'link'|'reject'|'reopen'; reason: string }) {
    if (!['link','reject','reopen'].includes(body.decision) || typeof body.reason !== 'string') throw new BadRequestException('Provide a valid duplicate decision and review reason.');
    return this.complaints.reviewDuplicate(user,id,candidateId,body.decision,body.reason);
  }

  @Post(':id/follow')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('citizen')
  follow(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FollowDto) { return this.complaints.follow(user,id,dto.follow); }

  @Post(':id/feedback')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('citizen')
  feedback(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FeedbackDto) { return this.complaints.feedback(user,id,dto); }

  @Post(':id/reopen')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('citizen')
  reopen(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: { reason: string }) {
    if (typeof body.reason !== 'string' || body.reason.trim().length < 5) throw new BadRequestException('Add a reason of at least five characters.');
    return this.complaints.reopenByCitizen(user,id,body.reason);
  }

  @Post(':id/retry-ai')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('administrator')
  retryAi(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) { return this.complaints.retryAi(user,id); }
}
