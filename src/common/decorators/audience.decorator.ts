import { SetMetadata } from '@nestjs/common';

export type TokenAudience = 'client' | 'cms';

export const AUDIENCE_KEY = 'audience';
export const Audience = (...audiences: TokenAudience[]) =>
  SetMetadata(AUDIENCE_KEY, audiences);
