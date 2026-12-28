import { MessageEvent } from '@nestjs/common';
import { interval, map, Observable } from 'rxjs';

/**
 * Merge into every event stream: ngrok drops a connection after 5 minutes
 * without data. Clients only listen to unnamed events, so they ignore it.
 * Never empty: react-native-sse would give its type to the next event.
 */
export const keepAlive = (): Observable<MessageEvent> =>
  interval(120_000).pipe(map(() => ({ type: 'ping', data: 'ping' })));
