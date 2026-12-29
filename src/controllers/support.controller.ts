import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { CredentialThrottle } from '@/common/throttle.config';
import { SupportContactDto } from '@/dtos/support-contact.dto';
import { SupportService } from '@/services/support.service';

@ApiTags('Support')
@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post('contact')
  @Public()
  @CredentialThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Submit a support inquiry email to StayHub support inbox',
  })
  @ApiResponse({
    status: 200,
    description: 'Support inquiry sent successfully',
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  @ApiResponse({ status: 500, description: 'Failed to send email' })
  async submitContact(
    @Body() payload: SupportContactDto,
  ): Promise<{ success: true; message: string }> {
    return await this.supportService.submitContact(payload);
  }
}
