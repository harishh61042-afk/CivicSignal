import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly db: DataSource, private readonly config: ConfigService) {}

  @Get()
  async health() {
    await this.db.query('SELECT 1');
    return { status: 'ok', service: 'civicsignal-api', database: 'connected', timestamp: new Date().toISOString() };
  }

  @Get('ai')
  async aiHealth() {
    const base = this.config.get<string>('AI_SERVICE_URL', 'http://localhost:8000');
    try {
      const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(3000) });
      const body = await response.json();
      if (!response.ok) throw new Error('AI health check failed');
      return { ...body, reachable: true };
    } catch {
      throw new ServiceUnavailableException({ status: 'unavailable', reachable: false, message: 'AI analysis is temporarily unavailable. Reports can still be submitted for manual review.' });
    }
  }
}
